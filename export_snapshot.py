"""
Snapshot exporter: data.db -> static JSON for the browser app.
===============================================================
The web app (web/) has no server. Everything it knows comes from the files
this script writes into web/public/data/:

    players.json            every player row the engine scores, in table order
    shots-<league_key>.json shot-level data for the shot map, one file per league
    meta.json               season, fetch date, sources, counts, known caveats

A database that carries a `snapshot_info` table (build_bzzoiro_season.py,
2026/27) says its own season, sources and caveats, and is published with ONE
SHOT FILE PER PLAYER (shots/<key>.json, loaded when that player is opened)
instead of one per league: Bzzoiro's licence (section 4) forbids passing the
raw data on as a standalone dataset, and a file of every shot in a league is
closer to that than a display file for one player (plan section 9.11).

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
    python export_snapshot.py --db data/bzzoiro/bzzoiro.db --out web/public/data/2026
"""

from __future__ import annotations

import argparse
import json
import math
import os
import shutil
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
SHOT_ROUND = {"x": 4, "y": 4, "xG": 4, "xGOT": 4, "gmy": 4, "gmz": 4}
# the per-player layout's folder (a self-describing season, see the docstring)
SHOTS_DIR = "shots"
# Understat x runs 0 (own goal line) .. 1 (opponent's). An own goal sits near 0.
OWN_GOAL_MAX_X = 0.25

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
    "Own goals are not shots. Fetches before 2026-11-23 stored them in the "
    "scorer's shot list as misses; the export removes them only where that "
    "makes the shot count equal the season total (counts.ownGoalsDropped).",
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
    # A database that carries a `licence` table (StatsBomb) holds data whose
    # terms forbid giving it to third parties, and this export is public.
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='licence'").fetchone():
        text = con.execute("SELECT text FROM licence").fetchone()
        con.close()
        raise SystemExit("refusing to export licensed data: " + (text[0] if text else "see its licence table"))
    have = [r[1] for r in con.execute("PRAGMA table_info(players)")]
    # a season that describes itself (2026/27, Bzzoiro); None = the Understat season
    info = None
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='snapshot_info'").fetchone():
        info = json.loads(con.execute("SELECT info FROM snapshot_info").fetchone()[0])
    shot_cols = SHOT_COLS + (info.get("shotExtra", []) if info else [])
    # what merge_sources.py used, if it ran (no table = Understat only)
    merge = None
    if con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='merge_info'").fetchone():
        merge = json.loads(con.execute("SELECT info FROM merge_info").fetchone()[0])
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

    # a self-describing season names its own leagues (the European competitions do)
    league_names = (info or {}).get("leagueNames") or LEAGUE_NAMES
    unknown = sorted(set(league_key_of_row) - set(league_names))
    if unknown:
        raise SystemExit(f"unknown league keys: {unknown}")

    # Which players each league file must carry (a mid-season mover is in two).
    id_idx = PLAYER_COLS.index("_us_id")
    ids_by_league: dict[str, set] = {k: set() for k in league_names}
    for row, lk in zip(rows, league_key_of_row):
        ids_by_league[lk].add(row[id_idx])

    shots_by_id: dict[str, list] = {}
    sql = ("SELECT player_id, " + ", ".join(f'"{c}"' for c in shot_cols) +
           " FROM player_shots ORDER BY player_id, date, minute, shot_id")
    for rec in con.execute(sql):
        pid, vals = rec[0], list(rec[1:])
        for i, c in enumerate(shot_cols):
            if c in SHOT_ROUND and vals[i] is not None:
                vals[i] = round(vals[i], SHOT_ROUND[c])
            vals[i] = _clean(vals[i])
        shots_by_id.setdefault(pid, []).append(vals)
    con.close()

    # ── Own goals, recorded as shots by older fetches ───────────────────────
    # data_fetcher used to store Understat's "OwnGoal" results in the scorer's
    # shot list as a "miss" (fixed in the fetcher 2026-11-23, but a data.db
    # fetched before that still carries them). An own goal has a signature:
    # xG exactly 0, at the player's OWN end. A shot is dropped ONLY when that
    # makes the player's shot count equal the season rows' total, so a real
    # attempt can never be removed on the signature alone. Measured on the
    # 2026-03-15 snapshot: 84 players reconciled this way, and no player who
    # already reconciled carried a signature shot (0 false drops).
    sh_idx = PLAYER_COLS.index("Sh")
    expected: dict[str, int] = {}
    for row in rows:
        expected[row[id_idx]] = expected.get(row[id_idx], 0) + (row[sh_idx] or 0)
    ix, ixg = SHOT_COLS.index("x"), SHOT_COLS.index("xG")
    own_goals_dropped = 0
    for pid, lst in shots_by_id.items():
        want = expected.get(pid)
        if want is None or len(lst) <= want:
            continue
        kept = [s for s in lst if not (s[ixg] == 0 and s[ix] is not None and s[ix] < OWN_GOAL_MAX_X)]
        if len(kept) == want:
            own_goals_dropped += len(lst) - len(kept)
            shots_by_id[pid] = kept
    n_shots = sum(len(v) for pid, v in shots_by_id.items() if pid in expected)

    os.makedirs(out_dir, exist_ok=True)
    sizes = {}
    sizes["players.json"] = _write(os.path.join(out_dir, "players.json"), {
        "schema": SCHEMA, "cols": PLAYER_COLS, "rows": rows,
    })

    leagues_meta = []
    orphan_ids = set(shots_by_id)
    per_player = info is not None
    shots_dir = os.path.join(out_dir, SHOTS_DIR)
    if per_player:
        # a re-export must not leave a departed player's file behind
        shutil.rmtree(shots_dir, ignore_errors=True)
        os.makedirs(shots_dir)
        shot_bytes = 0
    for lk, name in league_names.items():
        by_player = {pid: shots_by_id[pid]
                     for pid in sorted(ids_by_league[lk]) if pid in shots_by_id}
        orphan_ids -= set(by_player)
        if per_player:
            for pid, lst in by_player.items():
                shot_bytes += _write(os.path.join(shots_dir, f"{pid}.json"),
                                     {"schema": SCHEMA, "cols": shot_cols, "shots": lst})
            fname = None
        else:
            fname = f"shots-{lk}.json"
            sizes[fname] = _write(os.path.join(out_dir, fname), {
                "schema": SCHEMA, "league": name, "cols": shot_cols,
                "byPlayer": by_player,
            })
        leagues_meta.append({
            "key": lk, "name": name,
            "players": sum(1 for x in league_key_of_row if x == lk),
            "shotsFile": fname,
        })
    if per_player:
        n_files = len(shots_by_id) - len(orphan_ids)
        sizes[f"{SHOTS_DIR}/ ({n_files} files)"] = shot_bytes

    season = info["season"] if info else _season_of(fetched_at)
    sources = (info["sources"] if info else ["Understat"])
    meta = {
        "schema": SCHEMA,
        "season": season,
        "seasonLabel": f"{season}/{str(season + 1)[-2:]}",
        "fetchedAt": fetched_at,
        # data.db has no apif_* columns, so this snapshot was Understat-only.
        "sources": sources
        + (["FBref (manual CSV export)"] if merge else [])
        + (["API-Football"] if "apif_Gls" in have else []),
        **({"merge": merge} if merge else {}),
        "counts": {
            "players": len(rows),
            "shots": n_shots,
            "playersWithShots": len(shots_by_id) - len(orphan_ids),
            "shotOwnersWithoutPlayerRow": len(orphan_ids),
            "ownGoalsDropped": own_goals_dropped,
        },
        "leagues": leagues_meta,
        **({"shotsDir": SHOTS_DIR} if per_player else {}),
        "bigChanceXg": BIG_CHANCE_XG_THRESHOLD,
        "engine": ENGINE,
        "caveats": info["caveats"] if info else CAVEATS,
    }
    if info:
        # derived facts a reader of the numbers needs (plan section 9.11)
        for k in ("competition", "xgMeasured", "goalFrame"):
            if info.get(k) is not None:
                meta[k] = info[k]
        meta["cleaning"] = info.get("build", {}).get("cleaning", {})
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
