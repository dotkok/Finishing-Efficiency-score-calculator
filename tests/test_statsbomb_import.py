"""
StatsBomb importer: parser, reconciliation and politeness, offline.
===================================================================
    python tests/test_statsbomb_import.py    # or: pytest

Every event here is SYNTHETIC (made up in this file): the StatsBomb agreement
forbids redistributing real data, so none may sit in the repo. No network.
"""

from __future__ import annotations

import copy
import json
import os
import shutil
import sqlite3
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import import_statsbomb as imp  # noqa: E402
from sources.statsbomb import StatsBombFormatError, clock, parse_match, position_letter  # noqa: E402

HOME, AWAY = {"id": 1, "name": "Home FC"}, {"id": 2, "name": "Away FC"}
MATCH = {"match_id": 7, "date": "2015-08-08", "home_id": 1, "away_id": 2, "home_score": 2, "away_score": 1}
POS = ["Goalkeeper", "Right Back", "Right Center Back", "Left Center Back", "Left Back",
       "Center Defensive Midfield", "Right Center Midfield", "Left Center Midfield",
       "Right Wing", "Left Wing", "Center Forward"]


def _events() -> list[dict]:
    ev = []

    def add(type_, team, period=1, minute=0, player=None, **kw):
        e = {"id": f"e{len(ev) + 1}", "index": len(ev) + 1, "type": {"name": type_}, "team": team,
             "period": period, "minute": minute, "second": 0, "play_pattern": {"name": "Regular Play"}}
        if player is not None:
            e["player"] = {"id": player, "name": f"P{player}"}
        e.update(kw)
        ev.append(e)
        return e

    def xi(team, base, formation):
        add("Starting XI", team, tactics={"formation": formation, "lineup": [
            {"player": {"id": base + i, "name": f"P{base + i}"}, "position": {"name": p}}
            for i, p in enumerate(POS)]})

    def shot(team, player, outcome, xg, period=1, minute=10, kind="Open Play", **kw):
        add("Shot", team, period, minute, player, location=[108.0, 40.0], position={"name": "Center Forward"},
            shot={"statsbomb_xg": xg, "outcome": {"name": outcome}, "type": {"name": kind},
                  "body_part": {"name": "Right Foot"}, "technique": {"name": "Normal"},
                  "end_location": [120.0, 40.0, 1.0], **kw})

    xi(HOME, 100, 433)
    xi(AWAY, 200, 4231)
    key = add("Pass", HOME, 1, 9, 109)
    shot(HOME, 110, "Goal", 0.4, minute=9, key_pass_id=key["id"], first_time=True)
    shot(HOME, 110, "Goal", 0.78, minute=30, kind="Penalty")
    shot(HOME, 108, "Saved Off Target", 0.1, minute=40)
    shot(AWAY, 210, "Saved to Post", 0.2, minute=44)
    # on at first-half stoppage 45+2 (period 1, minute 47) -> clock 45
    add("Substitution", HOME, 1, 47, 108, position={"name": "Right Wing"},
        substitution={"replacement": {"id": 150, "name": "P150"}})
    add("Own Goal Against", HOME, 2, 60, 102)
    add("Own Goal For", AWAY, 2, 60)
    add("Foul Committed", AWAY, 2, 70, 203, foul_committed={"card": {"name": "Second Yellow"}})
    add("Substitution", AWAY, 2, 92, 209, position={"name": "Left Wing"},
        substitution={"replacement": {"id": 250, "name": "P250"}})
    shot(HOME, 150, "Blocked", 0.05, 2, 93)
    return ev


class FakeFetch:
    """Stands in for Fetcher: serves fixtures/events from memory, or refuses."""

    def __init__(self, events, refuse=None):
        self.events, self.refuse, self.calls, self.bytes = events, refuse, [], 0

    def get(self, url):
        self.calls.append(url)
        if self.refuse and "/events/" in url:
            raise imp.Refused(429, url, self.refuse)
        if "/matches/" in url:
            if "/matches/2/" not in url:
                return b"[]"
            return json.dumps([{
                "match_id": 7, "match_date": "2015-08-08", "match_week": 1,
                "home_team": {"home_team_id": 1, "home_team_name": "Home FC"},
                "away_team": {"away_team_id": 2, "away_team_name": "Away FC"},
                "home_score": 2, "away_score": 1}]).encode()
        return json.dumps(self.events).encode()


def run() -> list[str]:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + str(detail)) if detail else ''}")

    def raises(fn):
        try:
            fn()
        except StatsBombFormatError:
            return True
        return False

    ev = _events()
    p = parse_match(MATCH, ev)
    A = {a["player_id"]: a for a in p["appearances"]}
    check("goals (shots + own goal) equal the final score", p["problems"] == [], p["problems"])
    check("own goal is not a shot", len(p["shots"]) == 5 and len(p["own_goals"]) == 1)
    check("on target: Goal x2 + Saved to Post; Saved Off Target and Blocked are not",
          [s["on_target"] for s in p["shots"]] == [1, 1, 0, 1, 0])
    check("assist resolved through key_pass_id", p["shots"][0]["assist_player_id"] == 109)
    check("first-half stoppage sub: 45 minutes each way",
          A[108]["minutes"] == 45 and A[150]["on_min"] == 45 and A[150]["minutes"] == 45)
    check("second yellow ends the minutes at 70", A[203]["minutes"] == 70 and A[203]["red_card"] == 1)
    check("on at 90+2 still counts as one minute", A[250]["minutes"] == 1 and A[209]["minutes"] == 90)
    check("clock: 45+2 -> 45, 90+4 -> 90", (clock(1, 47), clock(2, 45), clock(2, 94)) == (45, 45, 90))
    check("letters: wing F in 433, M in 4231; wing back D; keeper GK",
          [position_letter("Right Wing", "433"), position_letter("Left Wing", "4231"),
           position_letter("Left Wing Back", "352"), position_letter("Goalkeeper", "433"),
           position_letter("Center Attacking Midfield", "4231"), position_letter("Left Center Forward", "442")]
          == ["F", "M", "D", "GK", "M", "F"])

    # the checks can fail
    bad = copy.deepcopy(ev)
    bad = [e for e in bad if e["type"]["name"] != "Own Goal For"]
    check("a lost own goal is caught by the score", parse_match(MATCH, bad)["problems"] != [])
    bad2 = copy.deepcopy(ev)
    next(e for e in bad2 if e["type"]["name"] == "Shot")["shot"]["outcome"]["name"] = "New Outcome"
    check("an unknown shot outcome is refused", raises(lambda: parse_match(MATCH, bad2)))
    bad3 = copy.deepcopy(ev)
    next(e for e in bad3 if e["type"]["name"] == "Shot")["player"] = {"id": 999, "name": "Ghost"}
    check("a shooter who never appeared is reported",
          any("never appeared" in x for x in parse_match(MATCH, bad3)["problems"]))
    bad4 = copy.deepcopy(ev)
    del bad4[0]["tactics"]["lineup"][3]
    check("ten starters are refused", raises(lambda: parse_match(MATCH, bad4)))

    tmp = tempfile.mkdtemp(prefix="fes-sb-")
    try:
        db = os.path.join(tmp, "x", "sb.db")
        f = FakeFetch(ev)
        rc = imp.run(db, fetch=f, names=False)
        con = sqlite3.connect(db)
        n = [con.execute(f"SELECT count(*) FROM {t}").fetchone()[0]
             for t in ("sb_shots", "sb_appearances", "sb_own_goals", "licence")]
        con.close()
        check("import stores 5 shots, 24 appearances, 1 own goal, 1 licence row",
              rc == 0 and n == [5, 24, 1, 1], n)
        f2 = FakeFetch(ev)
        imp.run(db, fetch=f2, names=False)
        check("a second run fetches no match again", not any("/events/" in u for u in f2.calls))

        db = os.path.join(tmp, "y", "sb.db")
        imp.run(db, fetch=FakeFetch(bad), names=False)
        con = sqlite3.connect(db)
        st = con.execute("SELECT status, reason FROM matches").fetchone()
        n = con.execute("SELECT count(*) FROM sb_shots").fetchone()[0]
        con.close()
        check("a match that does not reconcile is rejected and leaves no shots",
              st[0] == "rejected" and n == 0, st[1])

        waits, real_sleep = [], imp.time.sleep
        imp.time.sleep = waits.append
        try:
            fx = imp.Fetcher()
            seen = []

            def dead(url):
                seen.append(url)
                raise OSError("getaddrinfo failed")
            fx._once = dead
            db = os.path.join(tmp, "n", "sb.db")
            rc = imp.run(db, fetch=fx, names=False)
            con = sqlite3.connect(db)
            nref = con.execute("SELECT count(*) FROM refusals").fetchone()[0]
            con.close()
        finally:
            imp.time.sleep = real_sleep
        check("a lost network waits, then stops cleanly (exit 4) and is not a refusal",
              rc == 4 and nref == 0 and len(seen) == 1 + len(imp.NET_RETRIES), f"{len(seen)} tries")

        db = os.path.join(tmp, "z", "sb.db")
        rc = imp.run(db, fetch=FakeFetch(ev, refuse=7200), names=False)
        f3 = FakeFetch(ev)
        rc2 = imp.run(db, fetch=f3, names=False)
        check("a refusal stops the run, and the next run makes no request before Retry-After",
              rc == 3 and rc2 == 3 and f3.calls == [])
        con = sqlite3.connect(db)
        con.executemany("INSERT INTO refusals VALUES (?,429,'u','2000-01-01T00:00:00')",
                        [(f"2000-01-0{i}",) for i in (1, 2, 3)])
        con.execute("UPDATE refusals SET not_before = '2000-01-01T00:00:00'")
        con.commit()
        con.close()
        f4 = FakeFetch(ev)
        rc4 = imp.run(db, fetch=f4, names=False)
        f5 = FakeFetch(ev)
        rc5 = imp.run(db, fetch=f5, reviewed=True, names=False)
        check("after the first try and 3 retries were refused, only --reviewed restarts it",
              rc4 == 3 and f4.calls == [] and rc5 == 0)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    out.append("PASS" if ok else "FAIL")
    return out


def main() -> int:
    import contextlib
    import io
    with contextlib.redirect_stdout(io.StringIO()):
        lines = run()
    print("StatsBomb import (synthetic events)")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_statsbomb_import():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
