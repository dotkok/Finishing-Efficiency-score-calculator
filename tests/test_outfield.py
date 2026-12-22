"""
Inchstone's scores: the daily step's reading, scoring rules and gate.
=====================================================================
    python tests/test_outfield.py    # or: pytest

Runs anywhere, with no token, no network and no real data: a FAKE API and
SYNTHETIC matches (Bzzoiro's licence s.4 keeps real data out of the repo).

The whole season was checked by hand against the working picture's numbers
on 2026-12-12: all 1,188 players, every match and every goal move, identical.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402

import outfield  # noqa: E402
import update_outfield as up  # noqa: E402
from sources import bzzoiro as bz  # noqa: E402

NOW = datetime(2026, 12, 12, 6, 0, tzinfo=timezone.utc)


def _iso(t: datetime) -> str:
    return t.isoformat()


class FakeAPI:
    """Serves incidents and player rows for any match; counts what it was asked."""

    def __init__(self):
        self.asked = []

    def __call__(self, url, params, headers):
        path = url.replace(bz.BASE, "")
        self.asked.append(path)
        eid = int(path.split("/")[1])
        if path.endswith("incidents/"):
            return 200, {}, {"incidents": [{"type": "goal", "minute": 10, "is_home": True, "player_id": 1}], "id": eid}
        return 200, {}, {"results": [
            {"player_id": 1, "team_id": 10, "minutes_played": 90, "goals": 1, "saves": 0, "extra": {"x": 1}},
            {"player_id": 2, "team_id": 20, "minutes_played": 0, "goals": 0}]}


def _caches(tmp, kickoffs):
    main = bz.open_cache(os.path.join(tmp, "bzzoiro.db"))
    events = [{"id": i, "event_date": _iso(k), "stage": "regular-season"} for i, k in kickoffs.items()]
    events.append({"id": 99, "event_date": _iso(NOW - timedelta(days=9)), "stage": "relegation-playoff"})
    events.append({"id": 98, "event_date": _iso(NOW - timedelta(days=9)), "replaced_by": 97})
    bz.put_raw(main, "events", "premier_league", events, _iso(NOW))
    return main, bz.open_cache(os.path.join(tmp, "matches.db"))


def test_trim():
    rows = up.trim([{"player_id": 1, "team_id": 2, "minutes_played": 12, "goals": 0, "xg": None, "d": {}, "tackles": 3},
                    {"player_id": 3, "team_id": 2, "minutes_played": 0, "tackles": 1}])
    assert rows == [{"player_id": 1, "team_id": 2, "minutes_played": 12, "tackles": 3}], rows


def test_fetch_reads_settles_and_stops_at_the_limit():
    tmp = tempfile.mkdtemp(prefix="oi-test-")
    try:
        old, fresh, new1, new2 = NOW - timedelta(days=9), NOW - timedelta(hours=20), NOW - timedelta(days=3), NOW - timedelta(days=4)
        main, con = _caches(tmp, {1: old, 2: fresh, 3: new1, 4: new2})
        # match 1 read long after kick-off: settled. Match 2 read too soon: read again.
        for kind in ("inc", "mp"):
            bz.put_raw(con, kind, 1, [], _iso(old + timedelta(days=3)))
            bz.put_raw(con, kind, 2, [], _iso(fresh + timedelta(hours=1)))
        api = FakeAPI()
        client = bz.Client("t", main, transport=api, sleep=lambda s: None, min_interval=0)
        r = up.fetch(client, main, con, limit=2, log=lambda *a: None, now=lambda: NOW)
        assert r["settled"] == 1 and r["read"] == 2 and r["left"] == 1, r
        assert len(api.asked) == 4 and all("/99/" not in a and "/98/" not in a for a in api.asked), api.asked
        got = bz.get_raw(con, "mp", 2)[1]
        assert got == [{"player_id": 1, "team_id": 10, "minutes_played": 90, "goals": 1}], got
        # the budget is the season cache's, shared with update_2026.py
        assert main.execute("SELECT used FROM bz_budget").fetchone()[0] == 4
        # the next run finishes the last one, and reads match 2 again: still under 48 hours old
        r = up.fetch(client, main, con, limit=2, log=lambda *a: None, now=lambda: NOW)
        assert r["settled"] == 2 and r["read"] == 2 and r["left"] == 0, r
        # a spent budget stops the run and keeps what was read
        client.budget = 0
        for kind in ("inc", "mp"):
            con.execute("DELETE FROM bz_raw WHERE kind=? AND key='4'", (kind,))
        con.commit()
        r = up.fetch(client, main, con, limit=5, log=lambda *a: None, now=lambda: NOW)
        assert "stopped" in r and r["read"] == 0 and r["left"] == 2, r
        main.close()
        con.close()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _row(**kw):
    base = dict(name="X", team="T", spec=None, det=[], wide=10.0, ax=50.0, pos="M")
    return SimpleNamespace(**{**base, **kw})


def test_positions_the_listing_settles():
    L = outfield.listed
    assert L(_row(spec="LB")) == "FB"
    assert L(_row(spec="CB")) == "CB" and L(_row(spec="CB", wide=31)) is None
    assert L(_row(spec="RM", pos="D")) == "FB"
    assert L(_row(spec="LM", det=["LW"], wide=25, ax=60)) == "FW"
    assert L(_row(spec="DM")) == "CM" and L(_row(spec="CM", wide=29)) is None
    assert L(_row(spec="AM", pos="F")) == "FW" and L(_row(spec="AM", pos="F", det=["CM"])) == "CM"
    assert L(_row(spec="ST")) == "FW" and L(_row(spec="MID")) is None
    assert L(_row(name="Raphinha", team="FC Barcelona", spec="RW")) == "FW"


def test_percentiles_stay_inside_the_position():
    R = pd.Series(["CB", "CB", "FW", "FW", "FW"])
    p = outfield.pct(pd.Series([1.0, 2.0, 1.0, 5.0, 9.0]), R)
    assert list(p.round(3)) == [0.25, 0.75, 0.167, 0.5, 0.833], list(p)
    # three tries at 100% is not 100%: the position's own rate is added
    r = outfield.shrunk_rate(pd.Series([3.0, 10.0]), pd.Series([3.0, 20.0]), pd.Series(["a", "a"]), 10)
    assert 0.6 < r[0] < 0.7 and r[0] > r[1], r


def test_the_few_are_placed_among_the_scored_who_do_not_move():
    R, of = pd.Series(["FW"] * 4), pd.Series([1.0, 2.0, 3.0, 4.0])
    at = outfield.place(pd.Series([0.0, 2.5, 4.0, np.nan, 9.0, 1.0]), pd.Series(["FW"] * 5 + ["CB"]), of, R)
    # below them all, between two, level with the best, not measured, above them all, nobody to be placed among
    assert list(at.round(3).fillna(-1)) == [0.0, 0.5, 0.875, -1, 1.0, -1], list(at)
    # a rate is pulled toward the scored players' own, not toward the few's
    r = outfield.shrunk_rate(pd.Series([2.0]), pd.Series([2.0]), pd.Series(["FW"]), 8, pd.Series({"FW": .5}))
    assert abs(r[0] - .6) < 1e-9, r


def _table():
    """A made-up season: 90 players with the minutes to be scored and 12 without."""
    rng = np.random.default_rng(7)
    rows = []
    for i in range(102):
        pos, spec, ax, wide = [("D", "CB", 30, 8), ("D", "LB", 45, 36), ("M", "CM", 52, 10), ("F", "ST", 72, 8)][i % 4]
        n = int(rng.integers(500, 1400)) if i < 90 else int(rng.integers(20, 440))
        r = dict(pid=i + 1, name=f"P{i}", team="T", pos=pos, spec=spec, minutes=n, ax=ax + rng.normal(0, 3), wide=wide + rng.normal(0, 2))
        for c in ("total_shots", "total_clearance", "total_cross"):
            r[c] = rng.poisson(n / 90)
        rows.append(r)
    rows[100]["ax"] = rows[100]["wide"] = np.nan        # the feed has no average spot for this one
    return pd.DataFrame(rows)


def test_the_few_get_a_position_and_change_nobody_elses():
    t = _table()
    known = {}
    d = outfield.positions(t, known)
    assert len(d) == 90 and d.minutes.min() >= outfield.MIN_MINUTES
    few = outfield.few_positions(t, known, set(d.pid))
    assert set(few.pid) == set(range(91, 103)) and few.role.isin(outfield.ROLES).all()
    assert few.set_index("pid").at[101, "role"] == "CB"     # no average spot: the listing is enough
    # the same table without them: the scored are read exactly as before
    alone = outfield.positions(t[t.minutes >= outfield.MIN_MINUTES].reset_index(drop=True), known)
    assert list(alone.role) == list(d.role) and list(alone.pid) == list(d.pid)


def _season(inc, mp, shots, home=10, away=20):
    s = outfield.Season.__new__(outfield.Season)
    s.events = {1: ("premier_league", {"id": 1, "event_date": "2026-11-01T15:00:00+00:00", "home_team_id": home,
                                       "away_team_id": away, "home_team": "Home", "away_team": "Away"})}
    s.inc, s.mp = {1: inc}, {1: mp}
    s.stats = {1: {"shotmap": shots, "stats": {"home": {"ball_possession": 60}, "away": {"ball_possession": 40}}}}
    return s


def test_what_happened_while_a_player_was_on():
    inc = [{"type": "substitution", "minute": 60, "player_in_id": 3, "player_out_id": 1},
           {"type": "card", "card_type": "red", "minute": 80, "player_id": 2},
           {"type": "goal", "minute": 30, "is_home": True, "player_id": 1},
           {"type": "goal", "minute": 85, "is_home": False, "player_id": 9}]
    mp = [{"player_id": 1, "team_id": 10, "minutes_played": 60}, {"player_id": 2, "team_id": 10, "minutes_played": 80},
          {"player_id": 3, "team_id": 10, "minutes_played": 30}]
    shots = [{"min": 30, "home": True, "xg": 0.5}, {"min": 70, "home": True, "xg": 0.2},
             {"min": 85, "home": False, "xg": 0.3}, {"min": 121, "home": True, "xg": 0.9, "sit": "shootout"}]
    M = outfield.match_rows(_season(inc, mp, shots)).set_index("player_id")
    assert (M.at[1, "f"], M.at[1, "ag"], M.at[1, "gf"], M.at[1, "ga"]) == (0.5, 0, 1, 0)
    assert (round(M.at[2, "f"], 3), M.at[2, "ag"], M.at[2, "gf"], M.at[2, "ga"]) == (0.7, 0, 1, 0)   # sent off at 80
    assert (round(M.at[3, "f"], 3), M.at[3, "ag"], M.at[3, "ga"]) == (0.2, 0.3, 1)
    assert M.at[1, "F"] == 0.7 and M.at[1, "p"] == 60


def test_goal_moves_attack_to_the_right():
    seq = [{"pid": 5, "player": "A. Pass", "event": "pass", "assist": True, "pos": {"x": 70, "y": 20}, "end": {"x": 90, "y": 50}},
           {"pid": 6, "player": "B. Shot", "event": "goal", "pos": {"x": 90, "y": 50}}]
    inc = [{"type": "goal", "goal_type": "regular", "minute": 50, "is_home": False, "player_id": 6, "sequence": seq},
           {"type": "goal", "goal_type": "penalty", "minute": 60, "is_home": True, "player_id": 7, "sequence": seq}]
    moved, goals = outfield._goals(_season(inc, [], []))
    assert len(goals) == 1, goals
    g = goals[0]
    assert (g["t"], g["o"], g["s"], g["a"]) == ("Away", "Home", 6, 5)
    assert g["e"][0] == [5, "Pass", 30, 80, "pass", 10, 50], g["e"][0]
    assert moved[6] == [0, 0, 1] and moved[5] == [0, 1, 0]


def test_goal_moves_take_the_feed_with_care():
    # a carry's end is the next pass's end, so it is not passed on; an assist
    # named but not flagged is the tackle that fell to the scorer
    seq = [{"pid": 4, "player": "C. Run", "event": "ball-movement", "pos": {"x": 40, "y": 50}, "end": {"x": 80, "y": 10}},
           {"pid": 4, "player": "C. Run", "event": "pass", "pos": {"x": 60, "y": 50}, "end": {"x": 80, "y": 10}},
           {"pid": 5, "player": "A. Pass", "event": "tackle", "pos": {"x": 81, "y": 12}},
           {"pid": 6, "player": "B. Shot", "event": "goal", "pos": {"x": 90, "y": 50}}]
    goal = {"type": "goal", "goal_type": "regular", "minute": 50, "is_home": True, "player_id": 6, "assist": "A. Pass", "sequence": seq}
    moved, (g,) = outfield._goals(_season([goal], [], []))
    assert g["e"][0] == [4, "Run", 40, 50, "ball-movement"] and g["e"][1][5:] == [80, 10], g["e"]
    assert g["a"] == 5 and moved[5] == [0, 1, 0] and moved[4] == [1, 0, 0]
    # named, but with no touch in the move: nobody here is given the assist
    _, (g,) = outfield._goals(_season([{**goal, "assist": "D. Else"}], [], []))
    assert g["a"] is None


def test_what_each_side_made_of_a_match():
    shots = [{"min": 10, "home": True, "xg": 0.31, "type": "goal", "player_id": 1}, {"min": 20, "home": True, "xg": 0.1, "type": "miss", "player_id": 1},
             {"min": 30, "home": True, "xg": 0.57, "type": "goal", "player_id": 9},                     # the visitors' own goal
             {"min": 40, "home": False, "xg": 0.76, "type": "goal", "player_id": 9, "sit": "penalty"},  # and their scorer's penalty
             {"min": 121, "home": False, "xg": 0.76, "type": "goal", "player_id": 9, "sit": "shootout"}]
    inc = [{"type": "goal", "goal_type": "regular", "minute": 10, "is_home": True, "player_id": 1},
           {"type": "goal", "goal_type": "ownGoal", "minute": 30, "is_home": True, "player_id": 9},
           {"type": "goal", "goal_type": "penalty", "minute": 40, "is_home": False, "player_id": 9}]
    s = _season(inc, [], shots)
    s.events[1][1].update(home_score=2, away_score=1)
    s.events[2] = ("premier_league", {**s.events[1][1], "id": 2, "event_date": "2026-10-01T15:00:00+00:00", "home_team": "Away", "away_team": "Home",
                                      "home_score": 0, "away_score": 0})     # an earlier match whose shots the feed has not got
    assert outfield.meetings(s, {"Home": 4, "Away": 7}) == [
        ["10-01", 7, 4, None, None, 0, None, None, 0],
        ["11-01", 4, 7, 0.41, 2, 2, 0.76, 1, 1]]


def _candidate(n=480, through="2026-12-07"):
    head = dict(roles=[], cols=["a", "b"], parts=[], through=through, players=n)
    rows = [dict(k=f"P{i}|T|L", i=i, r=i % 4, s=[5.0] * 8, c=[1, 2]) for i in range(n)]
    return {"outfield": [head] + rows, "matches": [{}] + [dict(i=i, m=[]) for i in range(n)], "goals": [{}]}


def test_a_match_the_feed_lists_twice_counts_once():
    def twice(mp1, mp2, shots1=(), shots2=(), day2="2026-11-01T15:00:00+00:00"):
        s = _season([], mp1, list(shots1))
        s.events[2] = ("premier_league", {**s.events[1][1], "id": 2, "event_date": day2})
        s.inc[2], s.stats[2] = [], {"shotmap": list(shots2)}
        if mp2 is not None:
            s.mp[2] = mp2
        out = [(k["id"], x["id"]) for k, x in s.one_of_each()]
        return out, sorted(s.events), sorted(s.stats)
    ran, shot = [{"player_id": 1, "team_id": 10, "minutes_played": 90}], [{"min": 10, "home": True, "xg": 0.3}]
    later = "2026-12-15T19:00:00+00:00"
    assert twice(ran, [], shot, (), later) == ([(1, 2)], [1], [1])          # an empty copy, even a later one
    assert twice([], ran) == ([(2, 1)], [2], [2])
    assert twice([], [], shot, (), later) == ([(1, 2)], [1], [1])           # nobody listed: the one with shots
    assert twice(ran, ran, shot, shot, later) == ([(2, 1)], [2], [2])       # stopped, then played again
    assert twice(ran, None) == ([], [1, 2], [1, 2])                         # half read: wait, `missing` says so
    s = _season([], ran, shot)      # the return match is another fixture
    s.events[2] = ("premier_league", {**s.events[1][1], "id": 2, "home_team": "Away", "away_team": "Home"})
    s.inc[2], s.mp[2] = [], ran
    assert s.one_of_each() == [] and sorted(s.events) == [1, 2]


def test_an_own_goal_is_nobodys_chance():
    """The feed lists it among the other side's shots, under the name of whoever put it in, with an xG."""
    inc = [{"type": "goal", "goal_type": "ownGoal", "minute": 30, "is_home": True, "player_id": 9},
           {"type": "goal", "goal_type": "ownGoal", "minute": 40, "is_home": True, "player_id": 8},
           {"type": "goal", "goal_type": "regular", "minute": 50, "is_home": False, "player_id": 9}]
    mp = [{"player_id": 1, "team_id": 10, "minutes_played": 90}, {"player_id": 8, "team_id": 20, "minutes_played": 90},
          {"player_id": 9, "team_id": 20, "minutes_played": 90}]
    shots = [{"min": 20, "home": True, "xg": 0.1, "type": "miss", "player_id": 1},
             {"min": 31, "home": True, "xg": 0.6, "type": "goal", "player_id": 9},      # a minute out, as the feed can be
             {"min": 40, "home": True, "xg": 0.9, "type": "goal", "player_id": 8},
             {"min": 50, "home": False, "xg": 0.4, "type": "goal", "player_id": 9}]     # and his own, at the right end
    s = _season(inc, mp, shots)
    ch = outfield.chances(s)
    assert sorted(ch.index) == [(1, 1), (1, 9)]
    assert tuple(ch.loc[(1, 9)]) == (0.4, 1, 1)
    M = outfield.match_rows(s).set_index("player_id")
    assert (M.at[1, "f"], M.at[1, "ag"], M.at[1, "F"], M.at[1, "A"]) == (0.1, 0.4, 0.1, 0.4)
    assert (M.at[9, "f"], M.at[9, "ag"]) == (0.4, 0.1)
    assert (M.at[1, "gf"], M.at[1, "ga"]) == (2, 1)     # the score has them
    assert len(shots) == 4                              # and the feed's own list is left as it was


def test_every_hand_in_a_goal_is_counted():
    # [in the move, assisted, scored]: six hands in two goals, two of them written down nowhere
    head = outfield.goal_head([{}, {}], {1: [2, 0, 0], 2: [0, 1, 0], 3: [0, 1, 2]}, {3: [], 1: []})
    assert head == dict(total=2, hands=6, unseen=2, who=[1, 3]), head


def test_the_gate():
    good = _candidate()
    assert outfield.check(good) == []
    assert any("only 100 players" in b for b in outfield.check(_candidate(100)))
    bad = _candidate()
    bad["outfield"][3]["s"][2] = 10.4
    assert any("outside" in b for b in outfield.check(bad))
    bad = _candidate()
    bad["outfield"][5]["k"] = bad["outfield"][6]["k"]
    assert any("twice" in b for b in outfield.check(bad))
    bad = _candidate()
    bad["matches"].append(dict(i=10_000, m=[]))
    assert any("no row" in b for b in outfield.check(bad))
    def met(*games):
        c = _candidate()
        c["matches"][0] = dict(opps=["A", "B"], games=list(games))
        return outfield.check(c)
    fine = ["11-01", 0, 1, 1.2, 9, 1, 0.4, 5, 0]
    assert met(fine, ["12-01", 1, 0, 0, 0, 0, 2.1, 14, 3]) == []
    assert any("cannot be read" in b for b in met(fine, ["12-01", 1, 2, 1, 1, 1, 1, 1, 1]))
    assert any("listed twice" in b for b in met(fine, fine))
    assert any("have no shots" in b for b in met(fine, ["12-01", 1, 0, None, None, 0, None, None, 0]))
    prev = _candidate(600)["outfield"]
    assert any("gone" in b for b in outfield.check(good, prev))
    newer = _candidate(through="2026-12-09")["outfield"]
    assert any("older" in b for b in outfield.check(good, newer))
    # the few are beside the scored, never among them, and their rows can be read
    few = _candidate()
    few["few"] = [dict(cols=["a", "b"]), dict(k="F|T|L", i=9001, r=2, s=[5.0] * 8, c=[1, 2])]
    assert outfield.check(few) == []
    few["few"].append(dict(k="P3|T|L", i=3, r=2, s=[5.0] * 8, c=[1, 2]))
    assert any("both scored and under" in b for b in outfield.check(few))
    few["few"][2] = dict(k="G|T|L", i=9002, r=2, s=[5.0] * 8, c=[1])
    assert any("cannot be read" in b for b in outfield.check(few))
    # every goal anyone was in must be in their file, however short the move
    ok = _candidate()
    ok["moves"] = outfield.moves_by_player([_move(2, 1), _move(3, 1, 4)])
    ok["goals"] = [dict(total=2, who=[1, 2, 3, 4])]
    ok["moved"] = {1: [1, 0, 1], 2: [0, 1, 0], 3: [1, 0, 0], 4: [0, 0, 1]}
    assert outfield.check(ok) == []
    ok["moves"][1].pop()
    assert any("1 players are missing goal moves" in b for b in outfield.check(ok))
    del ok["moves"][1]      # the whole file gone
    assert any("1 players are missing goal moves" in b for b in outfield.check(ok))
    assert any("does not list" in b for b in outfield.check(ok))


def _move(*ps, d="2026-11-01", t="Home", a=None):
    return dict(d=d, t=t, o="Away", m=10, s=ps[-1], a=a, e=[[p, "", 50, 50, "pass"] for p in ps])


def test_everyone_in_a_move_has_it():
    late, early = _move(1, 2, 1, 3, d="2026-11-08"), _move(4, 3, d="2026-11-01")
    each = outfield.moves_by_player([late, early])
    assert sorted(each) == [1, 2, 3, 4]
    assert each[1] == [late], "two touches in one move are one goal"
    assert each[3] == [early, late], "oldest first"


def test_the_score_as_each_goal_went_in():
    goal = lambda m, home, who, h, a, kind="regular", **q: dict(type="goal", goal_type=kind, minute=m, is_home=home, player_id=who, home_score=h, away_score=a, **q)   # noqa: E731
    match = {"event_date": "2026-11-01T15:00:00Z", "home_team": "Home", "away_team": "Away"}
    s = SimpleNamespace(teams={1: "Home", 2: "Away"}, events={5: ("x", match), 6: ("x", match)}, inc={6: [], 5: [
        goal(90, False, 7, 2, 2, "penalty", added_time=9), goal(60, False, 8, 2, 1, assist="A. Pass"),
        {"type": "card"}, goal(30, True, 9, 2, 0), goal(8, True, 519, 1, 0, "ownGoal")]})
    head, *rows = outfield.scorelines(s)
    assert head == {"clubs": ["Away", "Home"]}
    # in the order they went in; the own goal is in the score and is nobody's
    assert rows == [["2026-11-01", 1, 0, [[30, 0, 1, 9, 2, 0, 0], [60, 0, 0, 8, 2, 1, "A. Pass"], [90, 9, 0, 7, 2, 2, 0]]]]


def test_about_plays_one_move_a_team():
    long, longer = _move(1, 2, 3, 4, 5, a=4), _move(1, 2, 3, 6, 4, 5, a=4)
    none = [_move(1, 2, 3, 4, 5), _move(3, 4, 5, a=4), _move(1, 4, 1, 4, 5, a=4)]    # no assist; too short; too few left off
    assert outfield.about_moves([long, longer] + none) == [longer]
    assert outfield.about_moves([long, _move(1, 2, 3, 4, 5, a=4, t="Other")], n=1) == [long]


def test_write_is_whole():
    tmp = tempfile.mkdtemp(prefix="oi-out-")
    try:
        c = _candidate()
        outfield.write(c, tmp)
        assert sorted(os.listdir(tmp)) == ["goals.json", "matches.json", "outfield.json"]
        with open(os.path.join(tmp, "outfield.json"), encoding="utf-8") as f:
            assert len(json.load(f)) == len(c["outfield"])
        c["few"] = [dict(cols=["a", "b"])]
        outfield.write(c, tmp)
        assert sorted(os.listdir(tmp)) == ["few.json", "goals.json", "matches.json", "outfield.json"]
        # a file of moves a player, and none left behind for someone who has no moves now
        own = os.path.join(tmp, "goals")
        outfield.write({**c, "moves": {7: [_move(7)], 8: [_move(8)]}}, tmp)
        assert sorted(os.listdir(own)) == ["7.json", "8.json"]
        outfield.write({**c, "moves": {8: [_move(9, 8)]}}, tmp)
        assert os.listdir(own) == ["8.json"]
        with open(os.path.join(own, "8.json"), encoding="utf-8") as f:
            assert json.load(f) == [_move(9, 8)]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def test_weights():
    for r, w in outfield.WEIGHTS.items():
        assert set(w) <= set(outfield.SCORES), r
    fw = outfield.WEIGHTS["FW"]
    assert (fw["FIN"], fw["CHA"], fw["DRI"]) == (.35, .25, .18) and abs(sum(fw.values()) - 1) < 1e-9
    assert outfield.WEIGHTS["CB"]["DUE"] == .30 and outfield.WEIGHTS["CB"].get("CHA", 0) == 0
    with open(outfield.STEADY, encoding="utf-8") as f:
        assert set(json.load(f)) == set(outfield.MEASURES)


TESTS = [test_trim, test_fetch_reads_settles_and_stops_at_the_limit, test_positions_the_listing_settles,
         test_percentiles_stay_inside_the_position, test_the_few_are_placed_among_the_scored_who_do_not_move,
         test_the_few_get_a_position_and_change_nobody_elses, test_what_happened_while_a_player_was_on,
         test_what_each_side_made_of_a_match, test_goal_moves_attack_to_the_right, test_goal_moves_take_the_feed_with_care, test_everyone_in_a_move_has_it,
         test_about_plays_one_move_a_team,
         test_a_match_the_feed_lists_twice_counts_once, test_an_own_goal_is_nobodys_chance, test_every_hand_in_a_goal_is_counted, test_the_gate, test_write_is_whole, test_weights]


def main() -> int:
    bad = 0
    for t in TESTS:
        try:
            t()
            print(f"  ok    {t.__name__}")
        except Exception as e:      # noqa: BLE001
            bad += 1
            print(f"  FAIL  {t.__name__}: {type(e).__name__} {e}")
    print("Inchstone scores")
    print("PASS" if not bad else f"{bad} FAILED")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
