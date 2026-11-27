"""
StatsBomb 2015/16 season tables: build, reconciliation, licence guard, parity.
==============================================================================
    python tests/test_statsbomb_season.py    # or: pytest

Part 1 runs anywhere, on a SYNTHETIC two-team season (no real data in the repo).
Part 2 runs only where the git-ignored database exists. It checks the real
season against public record (the top scorers) and proves the TypeScript
engine scores it exactly as Python does, through a temporary folder.
"""

from __future__ import annotations

import copy
import json
import math
import os
import shutil
import sqlite3
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for p in (ROOT, os.path.join(ROOT, "tests")):
    if p not in sys.path:
        sys.path.insert(0, p)

import build_statsbomb_season as season  # noqa: E402
import export_snapshot  # noqa: E402
import import_statsbomb as imp  # noqa: E402
import test_parity  # noqa: E402
import test_statsbomb_import as syn  # noqa: E402

# Public record, 2015/16 league goals (not read from the data under test).
TOP_SCORERS = {
    "Premier League": {"Kane": 25, "Vardy": 24, "Agüero": 24},
    "La Liga": {"Suárez": 40, "Ronaldo": 35, "Messi": 26},
    "Serie A": {"Higuaín": 36, "Dybala": 19},
    # Ibrahimovic (38) is left out on purpose: PSG's match at Saint-Etienne is one
    # of the 3 Ligue 1 matches missing from the release, so this data credits Ibrahimovic with 36.
    "Ligue 1": {"Lacazette": 21, "Batshuayi": 17, "Ben Arfa": 17},
}
# Public record, league goals per season, own goals included. Ligue 1 is 960
# over 380 matches; the release has 377, so it is checked against its own scores.
LEAGUE_GOALS = {"Premier League": 1026, "La Liga": 1043, "Serie A": 979}
SB_COMBOS = [
    ("forwards, all leagues", dict(positions=["F"])),
    ("forwards, more than 20 shots", dict(positions=["F"], min_shots=20)),
    ("F+M+D, all leagues", dict(positions=["F", "M", "D"])),
    ("Premier League forwards, more than 20 shots",
     dict(positions=["F"], leagues=["Premier League"], min_shots=20)),
    ("La Liga + Serie A midfielders, 900+ minutes",
     dict(positions=["M"], leagues=["La Liga", "Serie A"], min_minutes=900)),
]


def _synthetic_db(path: str) -> None:
    """Two teams, home and away in the PL; one lone Bundesliga match."""
    con = imp.connect(path)
    for mid, lg, h, a, hs, as_ in ((7, "Premier League", 1, 2, 2, 1), (8, "Premier League", 2, 1, 1, 2),
                                   (9, "Bundesliga", 1, 2, 2, 1)):
        con.execute("INSERT INTO matches (match_id, league, date, home_id, home, away_id, away, home_score,"
                    " away_score) VALUES (?,?,?,?,?,?,?,?,?)",
                    (mid, lg, "2015-08-%02d" % mid, h, "T%d" % h, a, "T%d" % a, hs, as_))
        ev = copy.deepcopy(syn._events())
        for e in ev:
            e["id"] = "m%d-%s" % (mid, e["id"])
            if e.get("shot", {}).get("key_pass_id"):
                e["shot"]["key_pass_id"] = "m%d-%s" % (mid, e["shot"]["key_pass_id"])
        res = imp.store_match(con, {"match_id": mid, "date": "2015-08-%02d" % mid, "home_id": h,
                                    "away_id": a, "home_score": hs, "away_score": as_},
                              json.dumps(ev).encode())
        assert res == "ok", res
    con.execute("INSERT INTO sb_names VALUES (110, 'P110', 'Known Name')")
    con.commit()
    con.close()


def _ready() -> bool:
    if not os.path.exists(imp.DB_PATH):
        return False
    con = sqlite3.connect("file:%s?mode=ro" % imp.DB_PATH.replace("\\", "/"), uri=True)
    try:
        return (not con.execute("SELECT 1 FROM matches WHERE status='pending'").fetchone()
                and bool(con.execute("SELECT 1 FROM sqlite_master WHERE name='players'").fetchone()))
    finally:
        con.close()


def _ts_dir(con, out: str) -> None:
    """players.json for the TS engine, in a temp folder only."""
    cols = export_snapshot.PLAYER_COLS
    rows = con.execute("SELECT " + ", ".join('"%s"' % c for c in cols)
                       + " FROM players ORDER BY rowid").fetchall()
    export_snapshot._write(os.path.join(out, "players.json"), {
        "schema": export_snapshot.SCHEMA, "cols": cols,
        "rows": [[export_snapshot._clean(v) for v in r] for r in rows]})


def run() -> list[str]:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + str(detail)) if detail != '' else ''}")

    tmp = tempfile.mkdtemp(prefix="fes-sbs-")
    try:
        out.append("1. Synthetic season")
        db = os.path.join(tmp, "a", "sb.db")
        _synthetic_db(db)
        con = sqlite3.connect(db)
        r = season.build(con)
        P = r["players"].set_index("_us_id")
        a = P.loc["sb110-premier_league"]
        check("scorer row: 4 goals, 2 non-penalty, 4 shots, 4 on target, 2 starts, 180 minutes",
              [a.Gls, a.npg, a.Sh, a.SoT, a.Games, a.Time] == [4, 2, 4, 4, 2, 180])
        check("xG and npxG split by the penalty", abs(a.xG - 2.36) < 1e-9 and abs(a.npxG - 0.8) < 1e-9)
        check("big chances: 4, all scored", [a.BC, a.BC_Goals, a.BCM] == [4, 4, 0])
        check("known name used where the line-up gives one", a.Player == "Known Name")
        check("xA goes to the key passer", abs(P.loc["sb109-premier_league"].xA - 0.8) < 1e-9)
        check("positions: 433 wing F, substitute S, keeper GK",
              [P.loc["sb108-premier_league"].Pos, P.loc["sb150-premier_league"].Pos,
               P.loc["sb100-premier_league"].Pos] == ["F", "S", "GK"])
        check("no-shot rows carry no shot-derived counts", math.isnan(P.loc["sb101-premier_league"].SoT))
        check("incomplete league left out, and said so",
              r["leagues"] == ["Premier League"] and any("Bundesliga" in n for n in r["notes"])
              and not any("bundesliga" in i for i in P.index), r["notes"])
        try:
            export_snapshot.export(db_path=db, out_dir=os.path.join(tmp, "pub"))
            refused = False
        except SystemExit as e:
            refused = "1.2.1" in str(e)
        check("export_snapshot refuses a licensed database and writes nothing",
              refused and not os.path.exists(os.path.join(tmp, "pub")))

        before = con.execute("SELECT count(*), sum(Gls) FROM players").fetchone()
        con.execute("DELETE FROM sb_shots WHERE shot_id = (SELECT min(shot_id) FROM sb_shots "
                    "WHERE outcome='goal' AND match_id=7)")
        con.commit()
        try:
            season.build(con)
            caught = ""
        except season.SeasonError as e:
            caught = str(e)
        check("a lost goal is caught against the final scores, tables untouched",
              "final scores" in caught
              and con.execute("SELECT count(*), sum(Gls) FROM players").fetchone() == before, caught)
        con.close()

        out.append("2. The real season")
        if not _ready():
            out.append("  [skip] no finished import on this machine (import_statsbomb.py, then "
                       "build_statsbomb_season.py)")
        else:
            con = sqlite3.connect("file:%s?mode=ro" % imp.DB_PATH.replace("\\", "/"), uri=True)
            n = dict(con.execute("SELECT status, count(*) FROM matches GROUP BY 1").fetchall())
            check("all 1,551 matches imported and reconciled", n == {"ok": 1551}, n)
            for lg, want in TOP_SCORERS.items():
                got = {}
                for who in want:
                    row = con.execute("SELECT max(Gls) FROM players WHERE League=? AND Player LIKE ?",
                                      (lg, f"%{who}%")).fetchone()
                    got[who] = row[0]
                check(f"{lg}: goals match public record", got == want, got)
            for lg, want in LEAGUE_GOALS.items():
                got = con.execute("SELECT (SELECT sum(Gls) FROM players WHERE League=?) + (SELECT count(*) "
                                  "FROM sb_own_goals JOIN matches USING (match_id) WHERE league=?)",
                                  (lg, lg)).fetchone()[0]
                check(f"{lg}: {want} goals in the season, as on record", got == want, got)
            leak = con.execute("SELECT count(*) FROM players WHERE _us_id NOT LIKE 'sb%'").fetchone()[0]
            check("every row is keyed to this source", leak == 0)
            over = con.execute("SELECT count(*) FROM players WHERE SoT > Sh OR BC > Sh").fetchone()[0]
            check("no row has more on target or big chances than shots (D11 cannot occur)", over == 0)

            from fes_engine import DataStore, add_rank_and_percentile, calculate_efficiency
            import fes_engine
            keep, fes_engine.PERSISTENT_DB = fes_engine.PERSISTENT_DB, imp.DB_PATH
            try:
                store = DataStore()
            finally:
                fes_engine.PERSISTENT_DB = keep
            ts_dir = os.path.join(tmp, "ts")
            os.makedirs(ts_dir)
            _ts_dir(con, ts_dir)
            con.close()

            def py_board(kw):
                ce = calculate_efficiency(store.query_players(**kw))
                rk = add_rank_and_percentile(ce)
                return [[c["Player"], c["Squad"], c["League"], float(c["WGP"]), float(c["SSQ"]),
                         float(c["CE"]), float(c["BCC"]), float(c["Finishing Efficiency"]),
                         float(k["Finishing Efficiency"]), int(k["Rank"]), float(k["Percentile"])]
                        for (_, c), (_, k) in zip(ce.iterrows(), rk.iterrows())]

            req = {"dataDir": ts_dir, "combos": [{"name": nm, "filter": test_parity._to_ts_filter(kw)}
                                                 for nm, kw in SB_COMBOS],
                   "holdOneOut": {"filter": test_parity._to_ts_filter(SB_COMBOS[2][1]), "fieldSet": "full"}}
            ts = test_parity.run_ts(req)
            for nm, kw in SB_COMBOS:
                b = test_parity.compare_board(py_board(kw), ts["combos"][nm])
                check(f"parity, {nm}: n={b['n_py']}", b["ok"],
                      f"max |d| {max(b['max_comp'], b['max_fes3'], b['max_fes']):.1e}, "
                      f"rank mismatches {b['rank_bad']}")
            h = test_parity.compare_hold(ts["holdOneOut"])
            check(f"calculator gives every player their board score back ({h['n']})", h["ok"],
                  f"exact {h['exact']}, max |d| {h['max']:.1e}")
            bad = test_parity.run_ts({"dataDir": ts_dir, "weights": test_parity.PERTURBED,
                                      "combos": [req["combos"][1]]})
            check("negative control: a wrong weight is caught",
                  not test_parity.compare_board(py_board(SB_COMBOS[1][1]),
                                                bad["combos"][SB_COMBOS[1][0]])["ok"])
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
    print("StatsBomb 2015/16 season")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_statsbomb_season():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
