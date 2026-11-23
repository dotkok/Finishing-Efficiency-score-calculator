"""
FBref (manual CSV) + Understat merge.
=====================================
    python tests/test_fbref_merge.py      # or: pytest tests/test_fbref_merge.py

No real FBref export exists yet (FBref refuses automated access; a human
exports the tables), so this builds FBref-FORMAT files from a COPY of
data.db and merges them back. Never touches the real data.db.

What it proves:
  1. the parser reads FBref's export layout (fixture: group row, repeated
     header, thousands separators, a second Gls under Per 90, a non-Big-5 row);
  2. a merge of counts that equal Understat's leaves every score input
     unchanged and marks the matched fields as FBref's;
  3. FBref's squad names map onto Understat's (aliases + accents), a move
     inside one league is summed across its FBref rows, a token-reordered
     name still matches, a missing player falls back to Understat, and a
     disagreeing count is used AND reported;
  4. the window rule: an export 10 days away from the xG fetch is refused
     and `players` is left byte-identical; no export at all is a no-op.
"""

from __future__ import annotations

import csv
import hashlib
import json
import math
import os
import shutil
import sqlite3
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import pandas as pd  # noqa: E402

import merge_sources  # noqa: E402
from sources.fbref_csv import read_table  # noqa: E402
from sources.names import SQUAD_ALIASES  # noqa: E402

FIXTURE = os.path.join(ROOT, "tests", "fixtures", "fbref_standard_sample.csv")
COMP = {"Premier League": "eng Premier League", "La Liga": "es La Liga", "Bundesliga": "de Bundesliga",
        "Serie A": "it Serie A", "Ligue 1": "fr Ligue 1"}
REVERSE = {}
for fb, us in SQUAD_ALIASES.items():
    REVERSE.setdefault(us, fb)  # first FBref spelling per Understat squad


def _table_hash(db: str, table: str) -> str:
    con = sqlite3.connect(db)
    try:
        rows = con.execute(f"SELECT * FROM {table} ORDER BY rowid").fetchall()
    finally:
        con.close()
    return hashlib.sha256(repr(rows).encode()).hexdigest()


def _split(total, n):
    """Split a count into n non-negative parts that sum to it."""
    if total is None or (isinstance(total, float) and math.isnan(total)):
        return [None] * n
    total = int(total)
    base = [total // n] * n
    base[0] += total - sum(base)
    return base


def _write_fbref(us: pd.DataFrame, folder: str, as_of: str, season: int,
                 drop: set, rename: dict, bump_gls: set) -> None:
    std_rows, sht_rows = [], []
    for i, r in us.iterrows():
        if i in drop:
            continue
        squads = r["Squad"].split(",")
        n = len(squads)
        parts = {k: _split(r[k], n) for k in ("Games", "Time", "Gls", "Sh", "SoT")}
        pk_total = None if pd.isna(r["npg"]) else int(r["Gls"]) - int(r["npg"])
        pk = _split(pk_total, n)
        name = rename.get(i, r["Player"])
        for j, sq in enumerate(squads):
            gls = parts["Gls"][j] + (1 if (i in bump_gls and j == 0) else 0)
            ident = [name, "xx XXX", "FW", REVERSE.get(sq, sq), COMP[r["League"]], "25-000", "2000"]
            std_rows.append(ident + [parts["Games"][j], 0, f"{parts['Time'][j]:,}", 0.0, gls, 0, 0,
                                     0, pk[j], pk[j], 9.99, 0.0, "Matches"])
            sot = "" if parts["SoT"][j] is None else parts["SoT"][j]
            sht_rows.append(ident + [0.0, gls, parts["Sh"][j], sot, "", "", "", "", "", "", "",
                                     pk[j], pk[j], "Matches"])
    os.makedirs(folder, exist_ok=True)
    std_head = ["Rk", "Player", "Nation", "Pos", "Squad", "Comp", "Age", "Born", "MP", "Starts", "Min",
                "90s", "Gls", "Ast", "G+A", "G-PK", "PK", "PKatt", "Gls", "Ast", "Matches"]
    sht_head = ["Rk", "Player", "Nation", "Pos", "Squad", "Comp", "Age", "Born", "90s", "Gls", "Sh",
                "SoT", "SoT%", "Sh/90", "SoT/90", "G/Sh", "G/SoT", "Dist", "FK", "PK", "PKatt", "Matches"]
    for fname, head, rows in (("standard.csv", std_head, std_rows), ("shooting.csv", sht_head, sht_rows)):
        with open(os.path.join(folder, fname), "w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow([""] * len(head))  # group row (content irrelevant to the parser)
            w.writerow(head)
            for k, row in enumerate(rows, start=1):
                if k % 25 == 0:
                    w.writerow(head)  # FBref repeats its header inside long tables
                w.writerow([k] + row)
    with open(os.path.join(folder, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump({"season": season, "asOf": as_of, "credit": "Sports Reference / FBref.com",
                   "files": [{"file": "standard.csv", "table": "standard"},
                             {"file": "shooting.csv", "table": "shooting"}]}, fh)


def run() -> list[str]:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + str(detail)) if detail else ''}")

    # 1. parser on the layout fixture
    rows = read_table(FIXTURE)
    by = {r["player"]: r for r in rows}
    check("fixture: two Big-5 rows read, Eredivisie and blank rows skipped", len(rows) == 2, len(rows))
    check("fixture: thousands separator and first-Gls rule",
          by["Test Striker"]["minutes"] == 1993 and by["Test Striker"]["gls"] == 30)
    check("fixture: league from Comp", by["Accentéd Wingér"]["league"] == "Ligue 1")

    tmp = tempfile.mkdtemp(prefix="fes-merge-")
    try:
        db = os.path.join(tmp, "data.db")
        shutil.copyfile(os.path.join(ROOT, "data.db"), db)
        con = sqlite3.connect(db)
        us = pd.read_sql_query("SELECT * FROM players ORDER BY rowid", con)
        con.close()
        fetched = us["_updated_at"].iloc[0][:10]
        season = merge_sources._season_of(pd.Timestamp(fetched).date())

        # 4a. no export -> untouched
        before = _table_hash(db, "players")
        rep = merge_sources.run(db, os.path.join(tmp, "fbref-none"))
        check("no FBref export: not applied, players byte-identical",
              not rep["applied"] and _table_hash(db, "players") == before)

        # 4b. outside the window -> refused, untouched
        far = (pd.Timestamp(fetched) + pd.Timedelta(days=10)).date().isoformat()
        _write_fbref(us, os.path.join(tmp, "fb-far", "x"), far, season, set(), {}, set())
        rep = merge_sources.run(db, os.path.join(tmp, "fb-far"))
        check("export 10 days from the xG fetch: refused, players byte-identical",
              not rep["applied"] and _table_hash(db, "players") == before, rep.get("notes"))

        # 2+3. in-window export, with one missing, one renamed, one disagreeing player
        movers_in_league = [i for i, s in enumerate(us["Squad"]) if "," in s]
        accented = next(i for i, p in enumerate(us["Player"]) if p != p.encode("ascii", "ignore").decode())
        two_word = next(i for i, p in enumerate(us["Player"])
                        if len(p.split()) == 2 and i != accented and "," not in us.at[i, "Squad"])
        missing = next(i for i in range(len(us)) if i not in (accented, two_word)
                       and "," not in us.at[i, "Squad"] and us.at[i, "Sh"] > 0)
        bump = next(i for i in range(len(us)) if i not in (accented, two_word, missing)
                    and "," not in us.at[i, "Squad"] and us.at[i, "Sh"] > 3)
        rename = {accented: us.at[accented, "Player"].encode("ascii", "ignore").decode() or "x",
                  two_word: " ".join(reversed(us.at[two_word, "Player"].split()))}
        _write_fbref(us, os.path.join(tmp, "fb", "export"), fetched, season, {missing}, rename, {bump})
        rep = merge_sources.run(db, os.path.join(tmp, "fb"))
        check("in-window export applied", rep["applied"], rep.get("notes"))
        m = rep["match"]["matched"]
        check("every row but the missing one matched", m["none"] == 1 and m["partial"] == 0, m)
        check("no FBref squad left unmapped", rep["match"]["fbrefSquadsUnmapped"] == [],
              rep["match"]["fbrefSquadsUnmapped"][:5])

        con = sqlite3.connect(db)
        merged = pd.read_sql_query("SELECT * FROM players ORDER BY rowid", con)
        src_ok = con.execute("SELECT count(*) FROM src_understat_players").fetchone()[0] == len(us)
        con.close()
        check("raw Understat rows kept in src_understat_players", src_ok)
        prov = merged["_prov"].map(json.loads)
        same = all(
            (pd.isna(us.at[i, col]) and pd.isna(merged.at[i, col])) or us.at[i, col] == merged.at[i, col]
            for col in ("Games", "Time", "Sh", "SoT", "npg", "xG", "npxG", "np:G-xG")
            for i in range(len(us)) if i != bump)
        check("score inputs unchanged wherever the counts agree (every row but the bumped one)", same)
        check("the bumped player's npg moved with his goals (+1), as FBref's PK implies",
              merged.at[bump, "npg"] == us.at[bump, "npg"] + 1)
        gls_diff = [i for i in range(len(us)) if us.at[i, "Gls"] != merged.at[i, "Gls"]]
        check("the disagreeing goal count: FBref's value used and reported",
              gls_diff == [bump] and rep["disagreements"]["counts"]["Gls"] == 1, gls_diff)
        check("a move inside one league: summed across its FBref rows",
              all(prov[i]["Gls"] == "fbref" for i in movers_in_league), f"{len(movers_in_league)} rows")
        check("accent-stripped and token-reordered names still matched",
              prov[accented]["Gls"] == "fbref" and merged.at[two_word, "_match"] == "fuzzy")
        check("the missing player falls back to Understat",
              prov[missing]["Gls"] == "understat" and merged.at[missing, "_match"] == "none")
        check("xG always Understat's", all(p["xG"] == "understat" for p in prov))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    out.append("PASS" if ok else "FAIL")
    return out


def main() -> int:
    import logging
    import warnings
    logging.disable(logging.CRITICAL)
    warnings.filterwarnings("ignore")
    lines = run()
    print("FBref + Understat merge")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_fbref_merge():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
