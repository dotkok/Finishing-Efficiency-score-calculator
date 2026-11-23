"""
Parity test: the TypeScript engine (web/src/engine/fes.ts) against the
Python engine (fes_engine.py) on the same data.
=========================================================================
Run either way:
    python tests/test_parity.py        # prints a report, exits 1 on failure
    pytest tests/test_parity.py

Needs Node >= 22.6 (runs the TypeScript directly with --experimental-strip-types)
and the Python requirements (fes_engine imports pandas and dash).

What it checks, in order:
  1. SNAPSHOT  web/public/data/players.json holds exactly what data.db holds
               (every exported column, NULL <-> null, floats bit-for-bit), and
               re-exporting data.db reproduces the snapshot byte-for-byte, so a
               stale snapshot fails here instead of as a mysterious score gap.
  2. BOARD     For each filter combination, both engines select the same
               players and give them the same components, score and rank.
               Ranks are compared exactly for players whose score is unique;
               for exact ties, pandas' sort is not stable, so the test checks
               that each tie group occupies the same set of ranks.
  3. CALC      Hold-one-out: every player in the calculator's population,
               taken out and re-entered through the calculator path
               (inputFromRow -> scoreCandidate), gets back their board score.
               (The board scores themselves are proven equal to Python in 2.)
  4. CONTROLS  Two checks that MUST fail, proving 2 and 3 can fail:
               a) the TS engine with WGP weight 0.36 instead of 0.35;
               b) the calculator without big-chance inputs (the old form).
               If either "passes", the test is not testing anything and the
               whole run fails.
"""

from __future__ import annotations

import filecmp
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import warnings
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

DATA_DIR = os.path.join(ROOT, "web", "public", "data")
CLI = os.path.join(ROOT, "web", "scripts", "parity-cli.ts")

TOL_SCORE = 1e-3   # Round 1 exit (a): max |delta score| < 0.001
TOL_COMPONENT = 1e-9
TOL_CALC = 1e-2    # Round 1 exit (b): calculator within 0.01 of the board

# (name, query_players kwargs). Six views a visitor can reach, plus the n=1
# degenerate case (span = 0 branches, percentile = 100).
COMBOS = [
    ("default board: forwards, all leagues",
     dict(positions=["F"])),
    ("forwards, more than 20 shots",
     dict(positions=["F"], min_shots=20)),
    ("calculator population: F+M+D, all leagues",
     dict(positions=["F", "M", "D"])),
    ("Premier League forwards, more than 20 shots",
     dict(positions=["F"], leagues=["Premier League"], min_shots=20)),
    ("La Liga + Serie A midfielders, 900+ minutes",
     dict(positions=["M"], leagues=["La Liga", "Serie A"], min_minutes=900)),
    ("club 'bayern' (lower case), forwards + midfielders",
     dict(positions=["F", "M"], club="bayern")),
    ("n = 1: club 'Angers,Rennes', forwards",
     dict(positions=["F"], club="Angers,Rennes")),
]
CALC_POPULATION = dict(positions=["F", "M", "D"])  # what the old /calculator used

PERTURBED = {"WGP": 0.36, "SSQ": 0.25, "CE": 0.25, "BCC": 0.15}


def _to_ts_filter(kw: dict) -> dict:
    return {
        "positions": kw.get("positions"),
        "leagues": kw.get("leagues"),
        "club": kw.get("club"),
        "minShots": kw.get("min_shots", 0),
        "minMinutes": kw.get("min_minutes", 0),
    }


def _nan(v) -> float:
    return float("nan") if v is None else float(v)


def _same(a: float, b: float, tol: float) -> bool:
    if math.isnan(a) or math.isnan(b):
        return math.isnan(a) and math.isnan(b)
    return abs(a - b) <= tol


def run_ts(request: dict) -> dict:
    node = shutil.which("node")
    if not node:
        raise RuntimeError("node not found on PATH (need >= 22.6)")
    proc = subprocess.run(
        [node, "--experimental-strip-types", "--no-warnings", CLI],
        input=json.dumps(request).encode("utf-8"),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=ROOT, timeout=600,
    )
    if proc.returncode != 0:
        raise RuntimeError("parity-cli failed:\n" + proc.stderr.decode("utf-8", "replace"))
    return json.loads(proc.stdout.decode("utf-8"))


# ── 1. Snapshot ─────────────────────────────────────────────────────────────

def check_snapshot(report: list) -> bool:
    import sqlite3
    import export_snapshot

    with open(os.path.join(DATA_DIR, "players.json"), encoding="utf-8") as fh:
        snap = json.load(fh)
    cols = snap["cols"]
    con = sqlite3.connect(export_snapshot.DB_PATH)
    q = ", ".join(f'"{c}"' for c in cols)
    db_rows = con.execute(f"SELECT {q} FROM players ORDER BY rowid").fetchall()
    con.close()

    ok = len(db_rows) == len(snap["rows"])
    diffs = 0
    for dbr, sr in zip(db_rows, snap["rows"]):
        for a, b in zip(dbr, sr):
            if a is None or (isinstance(a, float) and math.isnan(a)):
                diffs += b is not None
            elif a != b:
                diffs += 1
    ok = ok and diffs == 0
    report.append(f"  players.json vs data.db: {len(snap['rows'])} rows x {len(cols)} cols, "
                  f"{diffs} differing values  [{'ok' if ok else 'FAIL'}]")

    tmp = tempfile.mkdtemp(prefix="fes-snap-")
    try:
        export_snapshot.export(out_dir=tmp)
        names = sorted(os.listdir(tmp))
        _, mismatch, errors = filecmp.cmpfiles(tmp, DATA_DIR, names, shallow=False)
        fresh = not mismatch and not errors
        report.append(f"  re-export is byte-identical: {len(names) - len(mismatch) - len(errors)}"
                      f"/{len(names)} files  [{'ok' if fresh else 'FAIL: run export_snapshot.py'}]")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return ok and fresh


# ── 2. Board parity ─────────────────────────────────────────────────────────

def python_board(kw: dict) -> list:
    from fes_engine import store, calculate_efficiency, add_rank_and_percentile
    df = store.query_players(**kw)
    ce = calculate_efficiency(df)
    ranked = add_rank_and_percentile(ce)
    out = []
    for (_, c), (_, r) in zip(ce.iterrows(), ranked.iterrows()):
        out.append([c["Player"], c["Squad"], c["League"],
                    float(c["WGP"]), float(c["SSQ"]), float(c["CE"]), float(c["BCC"]),
                    float(c["Finishing Efficiency"]), float(r["Finishing Efficiency"]),
                    int(r["Rank"]), float(r["Percentile"])])
    return out


def compare_board(py: list, ts: list) -> dict:
    """Returns counts; `ok` when every criterion holds."""
    key = lambda row: (row[0], row[1], row[2])  # noqa: E731
    P = {key(r): r for r in py}
    T = {key(r): [r[0], r[1], r[2]] + [_nan(v) for v in r[3:9]] + [r[9], float(r[10])] for r in ts}
    res = {"n_py": len(P), "n_ts": len(T), "same_players": set(P) == set(T),
           "max_comp": 0.0, "max_fes3": 0.0, "max_fes": 0.0,
           "score_bad": 0, "rank_bad": 0, "pct_bad": 0, "tie_groups": 0, "tied_rows": 0}
    if not res["same_players"]:
        res["ok"] = False
        return res

    for k, p in P.items():
        t = T[k]
        for i in range(3, 7):
            if not _same(p[i], t[i], TOL_COMPONENT):
                res["score_bad"] += 1
            if not (math.isnan(p[i]) or math.isnan(t[i])):
                res["max_comp"] = max(res["max_comp"], abs(p[i] - t[i]))
        for i, name in ((7, "max_fes3"), (8, "max_fes")):
            if not _same(p[i], t[i], TOL_SCORE):
                res["score_bad"] += 1
            if not (math.isnan(p[i]) or math.isnan(t[i])):
                res[name] = max(res[name], abs(p[i] - t[i]))

    # Ranks: exact where the (Python) 3-dp score is unique; set-equal in ties.
    groups = defaultdict(list)
    for k, p in P.items():
        groups["nan" if math.isnan(p[7]) else p[7]].append(k)
    for members in groups.values():
        if len(members) == 1:
            k = members[0]
            res["rank_bad"] += P[k][9] != T[k][9]
            res["pct_bad"] += P[k][10] != T[k][10]
        else:
            res["tie_groups"] += 1
            res["tied_rows"] += len(members)
            res["rank_bad"] += sorted(P[k][9] for k in members) != sorted(T[k][9] for k in members)
            res["pct_bad"] += sorted(P[k][10] for k in members) != sorted(T[k][10] for k in members)

    res["ok"] = res["score_bad"] == 0 and res["rank_bad"] == 0 and res["pct_bad"] == 0
    return res


# ── 3. Calculator hold-one-out ──────────────────────────────────────────────

def compare_hold(rows: list) -> dict:
    """A different rank is only acceptable inside an exact tie: the candidate
    is appended last, so the stable sort places it after its tied peers. Any
    rank outside its tie group's span on the board is a real failure."""
    diffs = [abs(_nan(r[4]) - _nan(r[3])) for r in rows]
    within = sum(1 for d in diffs if d <= TOL_CALC)
    exact = sum(1 for d in diffs if d == 0)
    rank_same = sum(1 for r in rows if r[5] == r[6])
    span = {}
    for r in rows:
        k = "nan" if r[9] is None else r[9]
        lo, hi = span.get(k, (r[5], r[5]))
        span[k] = (min(lo, r[5]), max(hi, r[5]))
    unexplained = 0
    for r in rows:
        if r[5] != r[6]:
            lo, hi = span["nan" if r[9] is None else r[9]]
            unexplained += not (lo < hi and lo <= r[6] <= hi)
    return {"n": len(rows), "within": within, "exact": exact, "rank_same": rank_same,
            "rank_unexplained": unexplained,
            "max": max(diffs) if diffs else 0.0,
            "median": sorted(diffs)[len(diffs) // 2] if diffs else 0.0,
            "ok": within == len(rows) and unexplained == 0}


# ── Driver ──────────────────────────────────────────────────────────────────

def main() -> int:
    warnings.filterwarnings("ignore")
    import logging
    logging.disable(logging.CRITICAL)

    report = ["FES parity: web/src/engine/fes.ts vs fes_engine.py", ""]
    all_ok = True

    report.append("1. Snapshot")
    all_ok &= check_snapshot(report)

    req = {"dataDir": DATA_DIR,
           "combos": [{"name": n, "filter": _to_ts_filter(kw)} for n, kw in COMBOS],
           "holdOneOut": {"filter": _to_ts_filter(CALC_POPULATION), "fieldSet": "full"}}
    ts = run_ts(req)

    report.append("")
    report.append("2. Board parity (same snapshot, same filters)")
    for name, kw in COMBOS:
        r = compare_board(python_board(kw), ts["combos"][name])
        all_ok &= r["ok"]
        report.append(
            f"  {name}\n"
            f"      n={r['n_py']} (ts {r['n_ts']}), same players: {r['same_players']}; "
            f"max |d| components {r['max_comp']:.1e}, score(3dp) {r['max_fes3']:.1e}, "
            f"shown(2dp) {r['max_fes']:.1e}; rank mismatches {r['rank_bad']} "
            f"({r['tie_groups']} tie groups, {r['tied_rows']} tied rows)  [{'ok' if r['ok'] else 'FAIL'}]")

    report.append("")
    report.append("3. Calculator hold-one-out (population: F+M+D, all leagues, Sh > 0)")
    h = compare_hold(ts["holdOneOut"])
    all_ok &= h["ok"]
    report.append(f"  within 0.01 of the board score: {h['within']}/{h['n']} "
                  f"(exact: {h['exact']}); same rank {h['rank_same']}, other "
                  f"{h['n'] - h['rank_same'] - h['rank_unexplained']} inside an exact tie, "
                  f"{h['rank_unexplained']} unexplained; "
                  f"max |d| {h['max']:.1e}; {ts['holdOneOutMs']} ms for {h['n']} re-rankings  "
                  f"[{'ok' if h['ok'] else 'FAIL'}]")

    report.append("")
    report.append("4. Negative controls (each must FAIL for the run to pass)")
    bad_w = run_ts({"dataDir": DATA_DIR, "weights": PERTURBED,
                    "combos": [{"name": COMBOS[1][0], "filter": _to_ts_filter(COMBOS[1][1])}]})
    rw = compare_board(python_board(COMBOS[1][1]), bad_w["combos"][COMBOS[1][0]])
    caught_w = not rw["ok"]
    all_ok &= caught_w
    report.append(f"  a) TS weights WGP 0.36 vs Python 0.35 ({COMBOS[1][0]}): "
                  f"{rw['score_bad']} score mismatches, {rw['rank_bad']} rank mismatches, "
                  f"max shown-score |d| {rw['max_fes']:.2f}  "
                  f"[{'caught' if caught_w else 'NOT CAUGHT: the board check cannot fail'}]")

    bad_c = run_ts({"dataDir": DATA_DIR, "combos": [],
                    "holdOneOut": {"filter": _to_ts_filter(CALC_POPULATION),
                                   "fieldSet": "no-big-chances"}})
    hc = compare_hold(bad_c["holdOneOut"])
    caught_c = not hc["ok"]
    all_ok &= caught_c
    report.append(f"  b) calculator without big-chance inputs (the old form): "
                  f"{hc['within']}/{hc['n']} within 0.01, median |d| {hc['median']:.2f}, "
                  f"max {hc['max']:.2f}  "
                  f"[{'caught' if caught_c else 'NOT CAUGHT: the calculator check cannot fail'}]")

    report.append("")
    report.append("PASS" if all_ok else "FAIL")
    print("\n".join(report))
    return 0 if all_ok else 1


def test_parity():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
