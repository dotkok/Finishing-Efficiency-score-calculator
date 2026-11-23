"""
Merge per-source season rows into the canonical `players` table.
================================================================
    python merge_sources.py                 # merge, report, write players
    python merge_sources.py --dry-run       # report only
    python merge_sources.py --db x.db --fbref data/fbref

Tables in data.db:
  src_understat_players   Understat, exactly as fetched (data_fetcher writes it;
                          the first run here copies it from `players`)
  players                 what the app and the export read: merged, with
                          `_prov` (which source each field came from) and
                          `_match` (how the FBref row was matched)
  merge_info              one row: what the last merge used (export reads it)

Field sources, first available wins:
  Games, Time, Gls, Sh, SoT, npg (= Gls - PK)   FBref (manual CSV export) > Understat
  xG, npxG, xA                                  Understat (FBref has no xG since Jan 2026)
  BC, BC_Goals, BCM                             Understat shot lists
  Pos                                           Understat (FES filters on its codes)
API-Football is the next fallback for the counts once its key is rotated (S4).

WINDOW RULE. FBref and Understat are merged only when they describe the same
season and their dates are within WINDOW_DAYS of each other. Otherwise one row
would hold counts from one date and xG from another, and nothing would look
wrong. When no FBref export fits, `players` is NOT rewritten at all.

A multi-squad Understat row ("Bournemouth,Manchester City": a move inside one
league) is matched to one FBref row per squad and their counts are summed.
FBref counts are used only when EVERY squad of the row matched; a partial
match keeps Understat's counts and is reported.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from datetime import date, datetime

import pandas as pd

from sources.derive import add_derived
from sources.fbref_csv import load_export
from sources.names import canonical_squad, norm, similarity

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "data.db")
FBREF_ROOT = os.path.join(BASE_DIR, "data", "fbref")
WINDOW_DAYS = 3
NAME_MIN = 0.85
COUNT_FIELDS = {"Games": "games", "Time": "minutes", "Gls": "gls", "Sh": "sh", "SoT": "sot"}


def _season_of(d: date) -> int:
    return d.year if d.month >= 8 else d.year - 1


def ensure_source_table(con: sqlite3.Connection) -> bool:
    """Creates src_understat_players from `players` once. True if it was created."""
    have = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "src_understat_players" in have:
        return False
    df = pd.read_sql_query("SELECT * FROM players ORDER BY rowid", con)
    df = df[[c for c in df.columns if c not in ("_prov", "_match")]]
    df.to_sql("src_understat_players", con, if_exists="replace", index=False)
    return True


def find_export(root: str, season: int, fetched: date) -> tuple[str | None, list[str]]:
    """The FBref export folder that fits the Understat window, and why others don't."""
    notes, best, best_gap = [], None, None
    if not os.path.isdir(root):
        return None, [f"no FBref folder at {root}"]
    for label in sorted(os.listdir(root)):
        folder = os.path.join(root, label)
        mf = os.path.join(folder, "manifest.json")
        if not os.path.isfile(mf):
            continue
        with open(mf, encoding="utf-8") as fh:
            m = json.load(fh)
        gap = abs((date.fromisoformat(m["asOf"]) - fetched).days)
        if m.get("season") != season:
            notes.append(f"{label}: season {m.get('season')} is not {season}")
        elif gap > WINDOW_DAYS:
            notes.append(f"{label}: exported {m['asOf']}, {gap} days from the xG fetch "
                         f"({fetched}); the window is {WINDOW_DAYS}")
        elif best_gap is None or gap < best_gap:
            best, best_gap = folder, gap
    if best is None and not notes:
        notes.append(f"no FBref export with a manifest under {root}")
    return best, notes


def match_rows(us: pd.DataFrame, fb_rows: list[dict]) -> tuple[list[dict | None], dict]:
    """For each Understat row: the summed FBref counts, or None, plus a report."""
    squads_by_league: dict[str, set] = {}
    for _, r in us.iterrows():
        squads_by_league.setdefault(r["League"], set()).update(r["Squad"].split(","))

    index: dict[tuple, list[int]] = {}
    unmapped_squads = set()
    for i, f in enumerate(fb_rows):
        sq = canonical_squad(f["squad"], squads_by_league.get(f["league"], set()))
        f["_squad"] = sq
        if sq is None:
            unmapped_squads.add(f"{f['squad']} ({f['league']})")
            continue
        index.setdefault((f["league"], sq), []).append(i)

    used: set[int] = set()
    out: list[dict | None] = []
    kinds = {"exact": 0, "fuzzy": 0, "partial": 0, "none": 0}
    for _, r in us.iterrows():
        parts, kind = [], "exact"
        for sq in r["Squad"].split(","):
            cands = [i for i in index.get((r["League"], sq), []) if i not in used]
            exact = [i for i in cands if norm(fb_rows[i]["player"]) == norm(r["Player"])]
            if len(exact) == 1:
                parts.append(exact[0])
                continue
            scored = sorted(((similarity(fb_rows[i]["player"], r["Player"]), i) for i in cands), reverse=True)
            if scored and scored[0][0] >= NAME_MIN and (len(scored) == 1 or scored[1][0] < scored[0][0]):
                parts.append(scored[0][1])
                kind = "fuzzy"
            else:
                parts.append(None)
        if all(p is None for p in parts):
            out.append(None)
            kinds["none"] += 1
            continue
        if any(p is None for p in parts):
            out.append({"_match": "partial"})
            kinds["partial"] += 1
            continue
        used.update(parts)
        summed: dict = {"_match": kind, "_rows": len(parts)}
        for field in ("games", "minutes", "gls", "sh", "sot", "pk", "pkatt"):
            vals = [fb_rows[p].get(field) for p in parts]
            summed[field] = None if any(v is None for v in vals) else sum(vals)
        out.append(summed)
        kinds[kind] += 1

    report = {
        "matched": {k: v for k, v in kinds.items()},
        "fbrefRowsUnused": len(fb_rows) - len(used) - sum(1 for f in fb_rows if f["_squad"] is None),
        "fbrefSquadsUnmapped": sorted(unmapped_squads),
        "fbrefUnusedExamples": [f"{f['player']} ({f['squad']}, {f['league']})"
                                for i, f in enumerate(fb_rows)
                                if i not in used and f["_squad"] is not None][:20],
    }
    return out, report


def run(db_path: str = DB_PATH, fbref_root: str = FBREF_ROOT, dry_run: bool = False) -> dict:
    con = sqlite3.connect(db_path)
    try:
        if _has(con, "src_understat_players"):
            us = pd.read_sql_query("SELECT * FROM src_understat_players ORDER BY rowid", con)
        else:
            cols = [r[1] for r in con.execute("PRAGMA table_info(players)")]
            if "_prov" in cols:
                raise RuntimeError("players was merged before but src_understat_players is "
                                   "missing: refusing to treat merged rows as Understat's")
            us = pd.read_sql_query("SELECT * FROM players ORDER BY rowid", con)
        created = False
        stamps = us["_updated_at"].dropna().unique()
        fetched = datetime.fromisoformat(sorted(stamps)[0]).date()
        season = _season_of(fetched)

        folder, notes = find_export(fbref_root, season, fetched)
        rep: dict = {"understat": {"season": season, "fetched": str(fetched), "rows": len(us)},
                     "sourceTableCreated": created, "notes": notes}
        if folder is None:
            rep["applied"] = False
            rep["reason"] = "no FBref export fits the Understat window; players left untouched"
            return rep

        manifest, fb_rows = load_export(folder)
        matches, mrep = match_rows(us, fb_rows)
        rep.update({"applied": not dry_run, "fbref": {"folder": os.path.basename(folder),
                    "asOf": manifest["asOf"], "rows": len(fb_rows),
                    "credit": manifest.get("credit", "Sports Reference / FBref.com"),
                    "tableConflicts": manifest["_conflicts"][:20]}, "match": mrep})

        merged = us.copy()
        prov, match_col = [], []
        disagree = {"Gls": 0, "Sh": 0, "SoT": 0}
        examples = []
        for i, m in enumerate(matches):
            p = {f: "understat" for f in ("Games", "Time", "Gls", "Sh", "SoT", "npg",
                                          "xG", "npxG", "xA")}
            p.update({"BC": "understat-shots", "BC_Goals": "understat-shots", "BCM": "understat-shots"})
            if m and m.get("_match") in ("exact", "fuzzy"):
                for col, field in COUNT_FIELDS.items():
                    v = m.get(field)
                    if v is None:
                        continue
                    old = merged.at[i, col]
                    if col in disagree and pd.notna(old) and int(old) != v:
                        disagree[col] += 1
                        if len(examples) < 20:
                            examples.append(f"{us.at[i, 'Player']} ({us.at[i, 'Squad']}): {col} "
                                            f"Understat {int(old)} vs FBref {v}")
                    merged.at[i, col] = v
                    p[col] = "fbref"
                if m.get("gls") is not None and m.get("pk") is not None:
                    merged.at[i, "npg"] = m["gls"] - m["pk"]
                    p["npg"] = "fbref"
            prov.append(json.dumps(p, sort_keys=True, separators=(",", ":")))
            match_col.append(m["_match"] if m else "none")
        rep["disagreements"] = {"counts": disagree, "examples": examples}

        merged = add_derived(merged)
        merged["_prov"] = prov
        merged["_match"] = match_col
        info = {k: rep[k] for k in ("understat", "fbref")}
        info["fieldSources"] = {"Games/Time/Gls/Sh/SoT/npg": "FBref (manual CSV export), else Understat",
                                "xG/npxG/xA": "Understat",
                                "BC/BC_Goals/BCM": "Understat shot lists"}
        info["matched"] = mrep["matched"]
        if not dry_run:
            # the raw Understat rows are kept BEFORE players is overwritten
            created = ensure_source_table(con)
            rep["sourceTableCreated"] = created
            merged.to_sql("players", con, if_exists="replace", index=False)
            pd.DataFrame([{"info": json.dumps(info, sort_keys=True)}]).to_sql(
                "merge_info", con, if_exists="replace", index=False)
            for sql in ("CREATE INDEX IF NOT EXISTS idx_pos ON players(Pos)",
                        "CREATE INDEX IF NOT EXISTS idx_league ON players(League)",
                        "CREATE INDEX IF NOT EXISTS idx_squad ON players(Squad)"):
                con.execute(sql)
            con.commit()
            with open(os.path.join(folder, "merge-report.json"), "w", encoding="utf-8") as fh:
                json.dump(rep, fh, ensure_ascii=False, indent=2)
        return rep
    finally:
        con.close()


def _has(con: sqlite3.Connection, table: str) -> bool:
    return con.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
                       (table,)).fetchone() is not None


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Merge FBref counts with Understat xG.")
    p.add_argument("--db", default=DB_PATH)
    p.add_argument("--fbref", default=FBREF_ROOT)
    p.add_argument("--dry-run", action="store_true")
    args = p.parse_args(argv)
    rep = run(args.db, args.fbref, args.dry_run)
    print(json.dumps(rep, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
