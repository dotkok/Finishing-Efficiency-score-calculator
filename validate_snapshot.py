"""
Snapshot validator: refuses to publish data that cannot be true.
=================================================================
Reads only the published files (web/public/data/*.json), so it checks a
snapshot the same way whichever source or fetcher produced it.

    python validate_snapshot.py                      # the live snapshot
    python validate_snapshot.py some/dir --previous web/public/data
    python validate_snapshot.py --json report.json   # machine-readable too

Exit 0 when there are no FAIL findings (WARN and INFO are allowed), 1 otherwise.
publish_snapshot.py uses this as its gate: a candidate that fails is never
copied over the live snapshot, so the site keeps its last good data.

Severity:
  FAIL  impossible or inconsistent data that is NOT explained by a known
        defect. Blocks publishing.
  WARN  wrong-looking data with a known, documented cause (the mid-season
        mover defect, shots from a competition outside the five leagues).
        Allowed, but listed, so a fix can be measured by the count falling.
  INFO  expected by design (goalkeepers have no shot lists).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from collections import defaultdict
from datetime import datetime

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
LIVE_DIR = os.path.join(BASE_DIR, "web", "public", "data")
BASELINE = os.path.join(BASE_DIR, "snapshot-known-issues.json")

LEAGUES = {"Premier League", "La Liga", "Bundesliga", "Serie A", "Ligue 1"}
EUROPE = {"Champions League", "Europa League", "Conference League"}    # meta.competition "europe"
REQUIRED_COLS = ["Player", "Squad", "League", "Pos", "Gls", "xG", "Sh", "npxG", "npg",
                 "Games", "Time", "xA", "SoT", "BC", "BC_Goals", "BCM", "np:G-xG", "_us_id"]
COUNT_COLS = ["Gls", "Sh", "npg", "Games", "Time", "SoT", "BC", "BC_Goals", "BCM"]
REAL_COLS = ["xG", "npxG", "xA"]
MIN_LEAGUE_ROWS = 200          # a full league season has 400-600 player rows
MAX_MINUTES_PER_GAME = 130     # 90 + stoppage, generous
MAX_PLAYER_DROP = 0.10         # vs the previous snapshot
MAX_LEAGUE_DROP = 0.15
SAMPLE = 5
# The penalty spot is 11 m out: x near 0.89 whichever source (Understat puts
# every penalty at 0.885). A median outside this band means an axis is
# reversed or scaled wrongly, and every shot map would be drawn wrong.
PENALTY_X = (0.85, 0.93)
# Share of a league's shots whose xG is the measured feed's, not an estimate
# (Bzzoiro, meta.xgMeasured): below FAIL a score would rest mostly on a
# second xG model; below WARN, say so (plan section 9.11).
MEASURED_FAIL = 0.80
MEASURED_WARN = 0.95


class Report:
    """Findings, grouped by (severity, code).

    `baseline` is the reviewed known-issues list (snapshot-known-issues.json):
    a FAIL whose code matches an entry and whose example starts with that
    entry's `who` is downgraded to WARN `accepted:<code>`, with the entry's
    reason. A NEW failure still blocks. An entry that matches nothing is
    reported, so a fixed issue gets deleted from the list rather than
    lingering as a pre-approved hole.
    """

    def __init__(self, baseline: list[dict] | None = None):
        self.findings: dict[tuple, dict] = {}
        self.baseline = baseline or []
        self.used: set[int] = set()

    def add(self, severity: str, code: str, message: str, example: str | None = None):
        if severity == "FAIL" and example:
            for i, b in enumerate(self.baseline):
                if b.get("code") == code and example.startswith(b.get("who", "\0")):
                    self.used.add(i)
                    severity, code = "WARN", f"accepted:{code}"
                    message = f"{message} (reviewed and accepted in the known-issues file)"
                    # the reason rides on THIS row: findings are grouped by
                    # code, so a reason in the message would show the first
                    # entry's reason for every row in the group
                    example = f"{example}  [accepted: {b.get('reason', 'no reason given')}]"
                    break
        f = self.findings.setdefault((severity, code), {"severity": severity, "code": code,
                                                         "message": message, "count": 0,
                                                         "examples": []})
        f["count"] += 1
        if example and len(f["examples"]) < SAMPLE:
            f["examples"].append(example)

    def count(self, severity: str) -> int:
        return sum(f["count"] for (s, _), f in self.findings.items() if s == severity)

    def text(self) -> str:
        order = {"FAIL": 0, "WARN": 1, "INFO": 2}
        lines = []
        for (sev, code), f in sorted(self.findings.items(), key=lambda kv: (order[kv[0][0]], kv[0][1])):
            lines.append(f"  {sev:4} {code:22} x{f['count']:<5} {f['message']}")
            for e in f["examples"]:
                lines.append(f"       - {e}")
        return "\n".join(lines) if lines else "  (no findings)"


def _load(path: str):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _num(v) -> float:
    return float("nan") if v is None else float(v)


def load_baseline(path: str | None) -> list[dict]:
    if not path or not os.path.exists(path):
        return []
    return _load(path).get("accepted", [])


def validate(data_dir: str, previous_dir: str | None = None,
             baseline: list[dict] | None = None) -> Report:
    rep = Report(baseline)
    try:
        _validate(rep, data_dir, previous_dir)
    finally:
        for i, b in enumerate(rep.baseline):
            if i not in rep.used:
                rep.add("WARN", "baseline-stale",
                        "a known-issues entry matched nothing: delete it if the issue is fixed",
                        f"{b.get('code')} {b.get('who')}")
    return rep


def _validate(rep: Report, data_dir: str, previous_dir: str | None) -> None:

    # ── Structure ──────────────────────────────────────────────────────────
    try:
        meta = _load(os.path.join(data_dir, "meta.json"))
        snap = _load(os.path.join(data_dir, "players.json"))
    except (OSError, ValueError) as exc:
        rep.add("FAIL", "S1-files", f"snapshot unreadable: {exc}")
        return
    if snap.get("schema") != 1 or meta.get("schema") != 1:
        rep.add("FAIL", "S1-schema", "unsupported schema version")
        return
    missing = [c for c in REQUIRED_COLS if c not in snap["cols"]]
    if missing:
        rep.add("FAIL", "S1-columns", f"players.json lacks columns {missing}")
        return
    I = {c: i for i, c in enumerate(snap["cols"])}
    rows = snap["rows"]
    if meta.get("counts", {}).get("players") != len(rows):
        rep.add("FAIL", "S1-counts", "meta.counts.players disagrees with players.json")
    try:
        fetched = datetime.fromisoformat(meta["fetchedAt"])
    except (KeyError, ValueError):
        rep.add("FAIL", "S1-fetchedAt", "meta.fetchedAt missing or not ISO")
        fetched = None

    shots: dict[str, list] = {}
    shot_cols = None
    if meta.get("shotsDir"):
        # one file per player (a self-describing season, 2026/27 onwards)
        sdir = os.path.join(data_dir, meta["shotsDir"])
        for pid in sorted({r[I["_us_id"]] for r in rows if (r[I["Sh"]] or 0) > 0}):
            path = os.path.join(sdir, f"{pid}.json")
            if not os.path.exists(path):
                continue    # reported below as a shot-count mismatch
            try:
                sf = _load(path)
            except (OSError, ValueError) as exc:
                rep.add("FAIL", "S1-shots-file", f"shots file unreadable: {exc}", pid)
                continue
            shot_cols = {c: i for i, c in enumerate(sf["cols"])}
            shots[pid] = sf["shots"]
    for lg in meta.get("leagues", []):
        if meta.get("shotsDir"):
            break
        try:
            sf = _load(os.path.join(data_dir, lg["shotsFile"]))
        except (OSError, ValueError, KeyError, TypeError) as exc:
            rep.add("FAIL", "S1-shots-file", f"shots file unreadable: {exc}")
            continue
        shot_cols = {c: i for i, c in enumerate(sf["cols"])}
        for pid, lst in sf["byPlayer"].items():
            shots.setdefault(pid, lst)  # a mover appears in two files, same list

    # ── Coverage ───────────────────────────────────────────────────────────
    per_league = defaultdict(int)
    for r in rows:
        per_league[r[I["League"]]] += 1
    if set(per_league) != (EUROPE if meta.get("competition") == "europe" else LEAGUES):
        rep.add("FAIL", "S2-leagues", f"leagues present: {sorted(per_league)}")
    for lg, n in per_league.items():
        if n < MIN_LEAGUE_ROWS:
            rep.add("FAIL", "S2-thin-league", f"a league has fewer than {MIN_LEAGUE_ROWS} rows",
                    f"{lg}: {n}")

    # ── Identity: which ids are movers, which are explained ────────────────
    rows_by_id = defaultdict(list)
    for r in rows:
        rows_by_id[r[I["_us_id"]]].append(r)
    movers = {pid for pid, rs in rows_by_id.items() if len(rs) > 1}

    def who(r):
        return f"{r[I['Player']]} ({r[I['Squad']]}, {r[I['League']]})"

    # ── Shot reconciliation, per Understat id (sums over a mover's rows) ───
    other_comp: set[str] = set()
    if shot_cols is not None:
        sx, sxg, so = shot_cols["x"], shot_cols["xG"], shot_cols["outcome"]
        for pid, rs in rows_by_id.items():
            if any("GK" in (r[I["Pos"]] or "") for r in rs):
                if any((r[I["Sh"]] or 0) > 0 for r in rs):
                    rep.add("INFO", "K0-goalkeeper", "goalkeepers have no shot lists (by design)")
                continue
            want_sh = sum(r[I["Sh"]] or 0 for r in rs)
            lst = shots.get(pid, [])
            if want_sh == 0:
                continue
            got_g = sum(1 for s in lst if s[so] == "goal")
            want_g = sum(r[I["Gls"]] or 0 for r in rs)
            if len(lst) != want_sh or got_g != want_g:
                own_goal_shape = [s for s in lst if s[sxg] == 0 and s[sx] is not None and s[sx] < 0.25]
                if len(lst) - len(own_goal_shape) == want_sh and got_g == want_g:
                    # checked FIRST: an own goal also makes the list longer
                    # with the same goals, which would otherwise read as
                    # "another competition"
                    rep.add("FAIL", "K1-own-goals-as-shots",
                            "own goals stored as the player's shots (fixed in the fetcher and "
                            "the export 2026-11-23; re-export)", f"{who(rs[0])}: "
                            f"{len(own_goal_shape)} own goal(s)")
                elif len(lst) > want_sh and got_g >= want_g:
                    other_comp.add(pid)
                    rep.add("WARN", "K1-other-competition",
                            "shot list longer than the season rows: shots from a competition "
                            "outside the five leagues", f"{who(rs[0])}: {want_sh} shots in rows, "
                            f"{len(lst)} in list")
                else:
                    rep.add("FAIL", "K1-shot-count",
                            "shot list does not reconcile with the season rows",
                            f"{who(rs[0])}: rows {want_sh} shots/{want_g} goals, "
                            f"list {len(lst)}/{got_g}")
                continue
            xg_rows = sum(_num(r[I["xG"]]) for r in rs)
            xg_list = sum(s[sxg] for s in lst)
            if abs(xg_rows - xg_list) > len(lst) * 0.5e-4 + 1e-9:
                rep.add("FAIL", "K2-shot-xg", "shot xG does not sum to the season xG",
                        f"{who(rs[0])}: rows {xg_rows:.4f}, list {xg_list:.4f}")
            # SoT/BC are season-wide per id, so compare the list with one row
            r0 = rs[0]
            on = sum(1 for s in lst if s[so] in ("goal", "saved"))
            # shot xG is published rounded to 4 dp, so a 0.34996 chance reads
            # 0.35: count the ones that sit on the line as either (measured:
            # Rutter's row 0 vs list 1 was exactly this, not a data fault)
            thr, eps = meta.get("bigChanceXg", 0.35), 0.5e-4 + 1e-12
            bc_sure = sum(1 for s in lst if s[sxg] >= thr + eps)
            bc_edge = sum(1 for s in lst if thr - eps <= s[sxg] < thr + eps)
            if r0[I["SoT"]] is not None and on != r0[I["SoT"]]:
                rep.add("FAIL", "K3-shot-sot", "shots on target do not match the shot list",
                        f"{who(r0)}: row {r0[I['SoT']]}, list {on}")
            if r0[I["BC"]] is not None and not (bc_sure <= r0[I["BC"]] <= bc_sure + bc_edge):
                rep.add("FAIL", "K3-shot-bc", "big chances do not match the shot list",
                        f"{who(r0)}: row {r0[I['BC']]}, list {bc_sure}+{bc_edge} on the line")
            if any(s[sxg] == 0 and s[sx] is not None and s[sx] < 0.25 for s in lst):
                rep.add("WARN", "K4-own-goal-shape",
                        "a 0-xG shot at the player's own end survived the export",
                        who(r0))

    # ── Axes and xG model ──────────────────────────────────────────────────
    if shot_cols is not None and "situation" in shot_cols:
        sx, ss = shot_cols["x"], shot_cols["situation"]
        pens = sorted(s[sx] for lst in shots.values() for s in lst
                      if s[ss] == "Penalty" and s[sx] is not None)
        if len(pens) >= 5:
            mid = pens[len(pens) // 2]
            if not (PENALTY_X[0] <= mid <= PENALTY_X[1]):
                rep.add("FAIL", "X1-penalty-x", "penalties are not 11 m from goal: an axis is reversed "
                        "or mis-scaled, so every shot map would be drawn wrong",
                        f"median penalty x {mid:.3f} over {len(pens)}, want {PENALTY_X[0]}-{PENALTY_X[1]}")
    for lg, share in (meta.get("xgMeasured") or {}).items():
        if share < MEASURED_FAIL:
            rep.add("FAIL", "X2-xg-estimated", "most of a league's xG is the source's estimate, not the "
                    "measured feed: its scores would mix two xG models", f"{lg}: {share:.1%} measured")
        elif share < MEASURED_WARN:
            rep.add("WARN", "X2-xg-estimated", "part of a league's xG is the source's estimate",
                    f"{lg}: {share:.1%} measured")

    # ── Row values ─────────────────────────────────────────────────────────
    for r in rows:
        for c in COUNT_COLS:
            v = r[I[c]]
            if v is None:
                continue
            if v < 0 or float(v) != math.floor(float(v)):
                rep.add("FAIL", "R1-count-value", f"a count is negative or fractional", f"{who(r)}: {c}={v}")
        for c in REAL_COLS:
            v = r[I[c]]
            if v is not None and (not math.isfinite(v) or v < 0):
                rep.add("FAIL", "R1-real-value", "an expected-goals value is negative or not finite",
                        f"{who(r)}: {c}={v}")
        g, sh, xg = r[I["Gls"]] or 0, r[I["Sh"]] or 0, _num(r[I["xG"]])
        if g > sh:
            rep.add("FAIL", "R2-goals>shots", "more goals than shots", f"{who(r)}: {g}>{sh}")
        if (r[I["npg"]] or 0) > g:
            rep.add("FAIL", "R2-npg>goals", "more non-penalty goals than goals", who(r))
        if xg > sh + 1e-9:
            rep.add("FAIL", "R2-xg>shots", "xG above one per shot", f"{who(r)}: {xg:.2f} from {sh}")
        if _num(r[I["npxG"]]) > xg + 1e-6:
            rep.add("FAIL", "R2-npxg>xg", "non-penalty xG above xG", who(r))
        games, mins = r[I["Games"]] or 0, r[I["Time"]] or 0
        if mins > games * MAX_MINUTES_PER_GAME:
            rep.add("FAIL", "R2-minutes", "more minutes than games allow", f"{who(r)}: {mins} in {games}")

        # shot-derived columns: impossible on a per-league row only when the
        # season-wide counts are the cause (movers, other competitions)
        sot, bc, bcg, bcm = r[I["SoT"]], r[I["BC"]], r[I["BC_Goals"]], r[I["BCM"]]
        if bc is not None and bcg is not None and bcm is not None and bcm != bc - bcg:
            rep.add("FAIL", "R3-bcm", "BCM is not BC - BC_Goals", who(r))
        bad = []
        if sot is not None and sot > sh:
            bad.append(f"SoT {sot:g} > Sh {sh}")
        if sot is not None and g > sot:
            bad.append(f"Gls {g} > SoT {sot:g}")
        if bc is not None and bc > sh:
            bad.append(f"BC {bc:g} > Sh {sh}")
        if bcg is not None and bcg > g:
            bad.append(f"BC_Goals {bcg:g} > Gls {g}")
        if bad:
            pid = r[I["_us_id"]]
            if pid in movers:
                rep.add("WARN", "D11-mover-row",
                        "season-wide shot counts on one league's row (mid-season mover, D11)",
                        f"{who(r)}: {'; '.join(bad)}")
            elif pid in other_comp:
                rep.add("WARN", "D11-other-competition",
                        "season-wide shot counts include a competition outside the five",
                        f"{who(r)}: {'; '.join(bad)}")
            else:
                rep.add("FAIL", "R3-shot-columns", "shot-derived columns contradict the row",
                        f"{who(r)}: {'; '.join(bad)}")

    # ── Against the previous snapshot ──────────────────────────────────────
    if previous_dir and os.path.abspath(previous_dir) != os.path.abspath(data_dir):
        try:
            pm = _load(os.path.join(previous_dir, "meta.json"))
            pp = _load(os.path.join(previous_dir, "players.json"))
        except (OSError, ValueError):
            rep.add("INFO", "P0-no-previous", "no readable previous snapshot to compare with")
        else:
            pI = {c: i for i, c in enumerate(pp["cols"])}
            prev_league = defaultdict(int)
            for r in pp["rows"]:
                prev_league[r[pI["League"]]] += 1
            if len(rows) < len(pp["rows"]) * (1 - MAX_PLAYER_DROP):
                rep.add("FAIL", "P1-players-dropped",
                        f"player rows fell more than {MAX_PLAYER_DROP:.0%} since the last snapshot",
                        f"{len(pp['rows'])} -> {len(rows)}")
            for lg, n in prev_league.items():
                if per_league.get(lg, 0) < n * (1 - MAX_LEAGUE_DROP):
                    rep.add("FAIL", "P1-league-dropped",
                            f"a league's rows fell more than {MAX_LEAGUE_DROP:.0%}",
                            f"{lg}: {n} -> {per_league.get(lg, 0)}")
            try:
                prev_fetched = datetime.fromisoformat(pm["fetchedAt"])
                if fetched and fetched < prev_fetched:
                    rep.add("FAIL", "P2-older", "candidate is older than the live snapshot",
                            f"{pm['fetchedAt']} -> {meta['fetchedAt']}")
            except (KeyError, ValueError):
                pass
            if pm.get("competition") != meta.get("competition"):
                rep.add("FAIL", "P4-competition", "the candidate is not the same competition as the live snapshot",
                        f"{pm.get('competition') or 'leagues'} -> {meta.get('competition') or 'leagues'}")
            if pm.get("season") != meta.get("season"):
                rep.add("INFO", "P3-new-season", "season changed",
                        f"{pm.get('seasonLabel')} -> {meta.get('seasonLabel')}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Validate a FES static snapshot.")
    p.add_argument("data_dir", nargs="?", default=LIVE_DIR)
    p.add_argument("--previous", help="the snapshot this one would replace")
    p.add_argument("--baseline", default=BASELINE,
                   help="reviewed known-issues file (default: snapshot-known-issues.json)")
    p.add_argument("--json", help="also write the findings to this file")
    args = p.parse_args(argv)
    rep = validate(args.data_dir, args.previous, load_baseline(args.baseline))
    fails, warns = rep.count("FAIL"), rep.count("WARN")
    print(f"Snapshot {args.data_dir}")
    print(rep.text())
    print(f"{'PASS' if fails == 0 else 'FAIL'}: {fails} fail, {warns} warn, {rep.count('INFO')} info")
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(sorted(rep.findings.values(), key=lambda f: (f["severity"], f["code"])),
                      fh, ensure_ascii=False, indent=2)
    return 0 if fails == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
