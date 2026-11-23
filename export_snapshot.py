"""
Snapshot exporter: data.db -> static JSON for the browser app.
===============================================================
The web app (web/) has no server. Everything it knows comes from the files
this script writes into web/public/data/:

    players.json            every player row the engine scores, in table order
    shots-<league_key>.json shot-level data for the shot map, one file per league
    meta.json               season, fetch date, sources, counts, known caveats

Player numbers are written at FULL precision (Python repr round-trips to the
same IEEE double in JavaScript), so the TypeScript engine scores exactly the
values the Python engine scores. tests/test_parity.py checks that.

Shot coordinates and shot xG are rounded to 4 dp: they are drawn, never scored.

The output is deterministic (no timestamps of its own), so re-running it on an
unchanged data.db produces identical bytes. The parity test relies on that to
tell a stale snapshot from a current one.

Usage:
    python export_snapshot.py                  # writes web/public/data/
    python export_snapshot.py --out some/dir   # writes elsewhere
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sqlite3
import sys
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "data.db")
DEFAULT_OUT = os.path.join(BASE_DIR, "web", "public", "data")

SCHEMA = 1

# The columns the browser needs. Scoring uses Gls, xG, Sh, Games, SoT, BC,
# BC_Goals, BCM, np:G-xG and League; filtering uses Pos, League, Squad, Sh,
# Time; the rest are display. Derived columns stored in data.db (90s, G/Sh,
# SoT%, ...) are not exported: the app derives them from these.
PLAYER_COLS = [
    "Player", "Squad", "League", "Pos",
    "Gls", "xG", "Sh", "npxG", "npg", "Games", "Time", "xA",
    "SoT", "BC", "BC_Goals", "BCM", "np:G-xG",
    "_us_id",
]

SHOT_COLS = ["x", "y", "xG", "outcome", "on_target", "minute",
             "situation", "shot_type", "match_id", "date"]
SHOT_ROUND = {"x": 4, "y": 4, "xG": 4}

LEAGUE_NAMES = {
    "premier_league": "Premier League",
    "la_liga":        "La Liga",
    "bundesliga":     "Bundesliga",
    "serie_a":        "Serie A",
    "ligue_1":        "Ligue 1",
}

# Mirrors data_fetcher.BIG_CHANCE_XG_THRESHOLD; meta.json states it so the UI
# never has to restate it by hand (the case study once said 0.45).
BIG_CHANCE_XG_THRESHOLD = 0.35

ENGINE = {
    "name": "fes",
    "version": 1,
    "reference": "fes_engine.calculate_efficiency + add_rank_and_percentile",
    "weights": {"WGP": 0.35, "SSQ": 0.25, "CE": 0.25, "BCC": 0.15},
}

# Facts about this data that a reader of the numbers needs. Measured
# 2026-11-23; re-check whenever data_fetcher.py changes.
CAVEATS = [
    "SoT, BC, BC_Goals and BCM are counted from a player's whole-season shot "
    "list, which Understat keys by player, not by league. A player who moved "
    "between leagues mid-season has two rows, and both carry the season-wide "
    "counts (so SoT can exceed Sh on one of them).",
    "Shots on target = Understat results Goal + SavedShot.",
    "A big chance is a shot with xG >= %.2f." % BIG_CHANCE_XG_THRESHOLD,
]


def _clean(v):
    """SQLite value -> JSON value. NaN/None -> null; floats keep full repr."""
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    return v


def _season_of(iso_ts: str) -> int:
    """Same rule as data_fetcher.current_season(), applied to the fetch time."""
    d = datetime.fromisoformat(iso_ts)
    return d.year if d.month >= 8 else d.year - 1


def _write(path: str, obj) -> int:
    data = json.dumps(obj, ensure_ascii=False, separators=(",", ":"),
                      allow_nan=False).encode("utf-8")
    with open(path, "wb") as fh:
        fh.write(data)
    return len(data)


def export(db_path: str = DB_PATH, out_dir: str = DEFAULT_OUT) -> dict:
    if not os.path.exists(db_path):
        raise SystemExit(f"no database at {db_path}; run data_fetcher.py first")

    con = sqlite3.connect(db_path)
    have = [r[1] for r in con.execute("PRAGMA table_info(players)")]
    missing = [c for c in PLAYER_COLS + ["_league_key", "_updated_at"] if c not in have]
    if missing:
        raise SystemExit(f"players table is missing columns: {missing}")

    # rowid order = the order DataStore loads and query_players returns.
    q_cols = ", ".join(f'"{c}"' for c in PLAYER_COLS + ["_league_key", "_updated_at"])
    raw = con.execute(f"SELECT {q_cols} FROM players ORDER BY rowid").fetchall()
    if not raw:
        raise SystemExit("players table is empty; refusing to write an empty snapshot")

    n_cols = len(PLAYER_COLS)
    rows = [[_clean(v) for v in r[:n_cols]] for r in raw]
    league_key_of_row = [r[n_cols] for r in raw]
    fetched = sorted({r[n_cols + 1] for r in raw if r[n_cols + 1]})
    if len(fetched) != 1:
        raise SystemExit(f"expected one _updated_at value, found {fetched}")
    fetched_at = fetched[0]

    unknown = sorted(set(league_key_of_row) - set(LEAGUE_NAMES))
    if unknown:
        raise SystemExit(f"unknown league keys: {unknown}")

    # Which players each league file must carry (a mid-season mover is in two).
    id_idx = PLAYER_COLS.index("_us_id")
    ids_by_league: dict[str, set] = {k: set() for k in LEAGUE_NAMES}
    for row, lk in zip(rows, league_key_of_row):
        ids_by_league[lk].add(row[id_idx])

    shots_by_id: dict[str, list] = {}
    sql = ("SELECT player_id, " + ", ".join(SHOT_COLS) +
           " FROM player_shots ORDER BY player_id, date, minute, shot_id")
    n_shots = 0
    for rec in con.execute(sql):
        pid, vals = rec[0], list(rec[1:])
        for i, c in enumerate(SHOT_COLS):
            if c in SHOT_ROUND and vals[i] is not None:
                vals[i] = round(vals[i], SHOT_ROUND[c])
            vals[i] = _clean(vals[i])
        shots_by_id.setdefault(pid, []).append(vals)
        n_shots += 1
    con.close()

    os.makedirs(out_dir, exist_ok=True)
    sizes = {}
    sizes["players.json"] = _write(os.path.join(out_dir, "players.json"), {
        "schema": SCHEMA, "cols": PLAYER_COLS, "rows": rows,
    })

    leagues_meta = []
    orphan_ids = set(shots_by_id)
    for lk, name in LEAGUE_NAMES.items():
        by_player = {pid: shots_by_id[pid]
                     for pid in sorted(ids_by_league[lk]) if pid in shots_by_id}
        orphan_ids -= set(by_player)
        fname = f"shots-{lk}.json"
        sizes[fname] = _write(os.path.join(out_dir, fname), {
            "schema": SCHEMA, "league": name, "cols": SHOT_COLS,
            "byPlayer": by_player,
        })
        leagues_meta.append({
            "key": lk, "name": name,
            "players": sum(1 for x in league_key_of_row if x == lk),
            "shotsFile": fname,
        })

    season = _season_of(fetched_at)
    meta = {
        "schema": SCHEMA,
        "season": season,
        "seasonLabel": f"{season}/{str(season + 1)[-2:]}",
        "fetchedAt": fetched_at,
        # data.db has no apif_* columns, so this snapshot was Understat-only.
        "sources": ["Understat"] + (["API-Football"] if "apif_Gls" in have else []),
        "counts": {
            "players": len(rows),
            "shots": n_shots,
            "playersWithShots": len(shots_by_id) - len(orphan_ids),
            "shotOwnersWithoutPlayerRow": len(orphan_ids),
        },
        "leagues": leagues_meta,
        "bigChanceXg": BIG_CHANCE_XG_THRESHOLD,
        "engine": ENGINE,
        "caveats": CAVEATS,
    }
    sizes["meta.json"] = _write(os.path.join(out_dir, "meta.json"), meta)
    return {"out_dir": out_dir, "sizes": sizes, "meta": meta}


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    p.add_argument("--db", default=DB_PATH)
    p.add_argument("--out", default=DEFAULT_OUT)
    args = p.parse_args(argv)
    res = export(args.db, args.out)
    m = res["meta"]
    print(f"{m['seasonLabel']} snapshot, fetched {m['fetchedAt']} "
          f"({', '.join(m['sources'])})")
    print(f"{m['counts']['players']} players, {m['counts']['shots']} shots -> {res['out_dir']}")
    for name, n in res["sizes"].items():
        print(f"  {name:28} {n / 1024:8.1f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
