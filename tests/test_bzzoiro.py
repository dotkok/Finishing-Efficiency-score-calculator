"""
Bzzoiro 2026/27: client manners, fetch, cleaning, reconciliation, export, gate.
==============================================================================
    python tests/test_bzzoiro.py    # or: pytest

Runs anywhere, with no token and no network: a FAKE API serves a SYNTHETIC
season shaped like the examples in Bzzoiro's docs (read 2026-12-09). No real
Bzzoiro data is in the repo (licence section 4; plan section 9.11).

The synthetic season: five leagues, two teams each, two matches each. Every
league's first match carries one of each thing the builder must handle: a
penalty, a shot listed twice, an own goal, a goal listed twice with a
different xG, a shoot-out row, an estimated xG. One player moves from the
Premier League to La Liga.

Europe (plan section 9.15) reuses three of those leagues as its competitions,
and adds what only Europe has: qualifying rounds, and minutes that have to be
added up match by match.
"""

from __future__ import annotations

import json
import os
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import build_bzzoiro_season as season  # noqa: E402
import export_snapshot  # noqa: E402
import fetch_bzzoiro  # noqa: E402
import publish_snapshot  # noqa: E402
import validate_snapshot as vs  # noqa: E402
from sources import bzzoiro as bz  # noqa: E402

TOKEN = "test-token-SHOULD-NEVER-APPEAR-0123456789"
COUNTRY = {"England": 1, "Spain": 2, "Germany": 3, "Italy": 4, "France": 5}
NAMES = {1: "Premier League", 2: "LaLiga", 3: "Bundesliga", 4: "Serie A", 5: "Ligue 1"}
T0 = datetime(2026, 9, 3, 12, 0, tzinfo=timezone.utc)


def shot(pid, home, minute, typ, x, y, xg, sit="assisted", body="right-foot", est=False, gm=(52.0, 20.0)):
    """x and y are FES's; the feed's pitch runs the other way on both axes, so they are turned round here."""
    x, y = round(100 - x, 4), round(100 - y, 4)
    return {"player_id": pid, "home": home, "min": minute, "type": typ, "sit": sit, "body": body,
            "pos": {"x": x, "y": y, "z": 0}, "gm": {"x": 0, "y": gm[0], "z": gm[1]},
            "gml": "low-centre", "xg": xg, "xgot": 0.5 if typ in ("goal", "save") else None,
            "xg_estimated": est}


class FakeAPI:
    """Routes a request to the synthetic season; counts what was asked."""

    def __init__(self):
        self.calls, self.events, self.stats, self.team_stats, self.squads = [], {}, {}, {}, {}
        for L in range(1, 6):
            a, b = 10 * L + 1, 10 * L + 2              # team ids
            sa, wa, ka = 100 * L + 1, 100 * L + 2, 100 * L + 3   # striker, winger, keeper
            sb, db, kb = 100 * L + 11, 100 * L + 12, 100 * L + 13
            e1 = {"id": 1000 * L + 1, "event_date": "2026-08-30T15:00:00+00:00", "status": "finished",
                  "home_team_id": a, "away_team_id": b, "home_team": f"Team {a}", "away_team": f"Team {b}",
                  "home_score": 4, "away_score": 1}
            e2 = {"id": 1000 * L + 2, "event_date": "2026-09-02T15:00:00+00:00", "status": "finished",
                  "home_team_id": b, "away_team_id": a, "home_team": f"Team {b}", "away_team": f"Team {a}",
                  "home_score": 0, "away_score": 0}
            self.events[L] = [e1, e2]
            self.stats[e1["id"]] = {"event_id": e1["id"], "xg_estimated": False, "shotmap": [
                shot(sa, True, 23, "goal", 88.2, 44.1, 0.34, body="left-foot"),
                shot(sa, True, 23, "goal", 88.2, 44.1, 0.34, body="left-foot"),      # listed twice
                shot(sa, True, 50, "goal", 89.5, 50.0, 0.79, sit="penalty"),
                shot(wa, True, 60, "save", 80.0, 30.0, 0.05),
                shot(db, False, 65, "goal", 97.0, 50.0, 0.0, sit="own-goal"),          # counts for home
                shot(db, True, 67, "goal", 98.0, 50.0, 0.85, sit="corner", est=True),   # an own goal, unmarked
                shot(sb, False, 70, "miss", 90.0, 52.0, 0.40),
                shot(sb, False, 80, "goal", 85.0, 60.0, 0.12),
                shot(sb, False, 80, "goal", 85.5, 61.0, 0.15, sit="regular"),          # repeated goal
                {**shot(sb, False, 121, "goal", 89.5, 50.0, 0.0, sit="shootout"), "xg": None,
                 "xg_estimated": None},
            ]}
            self.stats[e2["id"]] = {"event_id": e2["id"], "xg_estimated": True, "shotmap": [
                shot(sb, True, 10, "blocked-off-line", 82.0, 55.0, 0.03),
                shot(sa, False, 30, "post", 86.0, 40.0, 0.20, sit="corner", body="head"),
                shot(wa, False, 44, "miss", 70.0, 20.0, 0.50, sit="fast-break", est=True),
            ]}
            rows_a = [{"player_id": sa, "player_name": f"Striker {L}A", "position": "F", "matches": 2,
                       "minutes": 180, "goals": 2, "shots": 3, "xg": 1.33, "xa": 0.1},
                      {"player_id": wa, "player_name": f"Winger {L}A", "matches": 2, "minutes": 150,
                       "goals": 0, "shots": 2, "xg": 0.55, "xa": 0.3},                 # no position
                      {"player_id": ka, "player_name": f"Keeper {L}A", "position": "G", "matches": 2,
                       "minutes": 180, "goals": 0, "shots": 0, "xg": 0, "xa": 0},
                      {"player_id": 999, "player_name": "Unused Sub", "position": "M", "matches": 0,
                       "minutes": 0, "goals": 0, "shots": 0, "xg": 0, "xa": 0}]
            rows_b = [{"player_id": sb, "player_name": f"Striker {L}B", "position": "F", "matches": 2,
                       "minutes": 175, "goals": 1, "shots": 5, "xg": 0.55, "xa": 0},   # 2 shots off
                      {"player_id": db, "player_name": f"Defender {L}B", "position": "D", "matches": 2,
                       "minutes": 180, "goals": 0, "shots": 0, "xg": 0, "xa": 0},
                      {"player_id": kb, "player_name": f"Keeper {L}B", "position": "G", "matches": 2,
                       "minutes": 180, "goals": 0, "shots": 0, "xg": 0, "xa": 0}]
            self.team_stats[(a, L)], self.team_stats[(b, L)] = rows_a, rows_b
            # a plain midfielder, a listed right winger, and one the feed says nothing more about
            spots = {2: ("RW", ["RW", "RM"]), 3: ("MID", [])}.get(L, ("CM", ["CM"]))
            self.squads[a] = [{"id": wa, "name": f"Winger {L}A", "position": "M",
                               "specific_position": spots[0], "positions_detailed": spots[1]}]
        # Germany's striker 301 is also listed as 388, and took a shot under that id
        self.team_stats[(31, 3)].append({"player_id": 388, "player_name": "Striker 3A", "position": "F",
                                         "matches": 1, "minutes": 10, "goals": 0, "shots": 1, "xg": 0.06,
                                         "xa": 0})
        self.stats[3002]["shotmap"].append(shot(388, False, 88, "miss", 80.0, 45.0, 0.06))
        # the Premier League's defender 112 also played (and shot) in La Liga
        self.team_stats[(21, 2)].append({"player_id": 112, "player_name": "Defender 1B", "position": "D",
                                         "matches": 1, "minutes": 30, "goals": 0, "shots": 1, "xg": 0.08,
                                         "xa": 0})
        self.stats[2002]["shotmap"].append(shot(112, False, 85, "miss", 75.0, 45.0, 0.08))

    def __call__(self, url, params, headers):
        assert headers["Authorization"] == f"Token {TOKEN}"
        assert TOKEN not in url and TOKEN not in json.dumps(params)
        path = url[len(bz.BASE):]
        self.calls.append(path)
        parts = path.strip("/").split("/")
        if parts == ["leagues"]:
            L = COUNTRY[params["country"]]
            rows = [{"id": L, "name": NAMES[L]}, {"id": 50 + L, "name": NAMES[L] + " 2"},
                    {"id": 60 + L, "name": NAMES[L], "is_women": True}]
            return 200, {}, {"count": 3, "next": None, "results": rows}
        if parts[0] == "leagues" and parts[2] == "season":
            L = int(parts[1])
            return 200, {}, {"league_id": L, "season": {
                "id": 700 + L, "name": f"{NAMES[L]} 26/27", "year": 2026,
                "start_date": "2026-07-01", "end_date": "2027-06-30", "is_current": True}}
        if parts == ["events"]:
            L = params["league_id"]
            assert params["season_id"] == 700 + L and params["status"] == "finished"
            extra = [{**self.events[L][0], "id": 9000 + L, "stage": "relegation-playoffs"},
                     {**self.events[L][0], "id": 9500 + L, "stage": "regular-season", "replaced_by": 1}]
            return 200, {"RateLimit": '"football";r=7000;t=50000'}, {
                "count": 4, "next": None,
                "results": [{**e, "stage": "regular-season", "replaced_by": None} for e in self.events[L]] + extra}
        if parts[0] == "events" and parts[2] == "stats":
            return 200, {}, self.stats[int(parts[1])]
        if parts[0] == "teams" and parts[2] == "player-stats":
            return 200, {}, [real_shape(r) for r in self.team_stats[(int(parts[1]), params["league_id"])]]
        if parts == ["players"]:
            return 200, {}, {"count": 1, "next": None, "results": self.squads.get(params["team_id"], [])}
        if parts[0] == "players":
            return 200, {}, {"id": int(parts[1]), "name": "Someone", "position": "F"}
        return 404, {}, {"error": True, "status": 404, "detail": "Not found."}


class EuropeAPI(FakeAPI):
    """The same season, dressed as the three European competitions."""

    COMP = {7: (1, "Champions League"), 8: (2, "Europa League"), 83: (3, "Conference League")}

    def __call__(self, url, params, headers):
        path = url[len(bz.BASE):]
        parts = path.strip("/").split("/")
        if parts == ["leagues"] and params.get("country") == "Europe":
            self.calls.append(path)
            rows = [{"id": i, "name": n} for i, (_, n) in self.COMP.items()]
            rows += [{"id": 900, "name": "Super Cup"}, {"id": 901, "name": "Champions League", "is_women": True}]
            return 200, {}, {"count": len(rows), "next": None, "results": rows}
        if parts[0] == "leagues" and parts[2] == "season":
            i = int(parts[1])
            return 200, {}, {"league_id": i, "season": {"id": 700 + i, "name": f"UEFA {self.COMP[i][1]} 26/27",
                                                          "year": 2026, "is_current": True}}
        if parts == ["events"]:
            self.calls.append(path)
            e1, e2 = self.events[self.COMP[params["league_id"]][0]]
            early = {**e1, "event_date": "2026-08-20T19:00:00+00:00"}
            return 200, {}, {"count": 5, "next": None, "results": [
                {**e1, "stage": "league-phase", "replaced_by": None},
                {**e2, "stage": "round-of-sixteen", "replaced_by": None},       # a name never seen: kept
                {**early, "id": e1["id"] + 90000, "stage": "qualification-round-3"},
                {**early, "id": e1["id"] + 91000, "stage": "playoff-round"},
                {**e2, "id": e2["id"] + 92000, "stage": "league-phase", "replaced_by": e2["id"]}]}
        if parts[0] == "events" and parts[2] == "player-stats":
            self.calls.append(path)
            eid = int(parts[1])
            L, first = eid // 1000, eid % 1000 == 1
            rows = []
            for (tid, lg), players in self.team_stats.items():
                for p in players if lg == L else []:
                    part = 90 if first and p["minutes"] > 90 else p["minutes"] - 90 if p["minutes"] > 90 else p["minutes"] * first
                    rows.append({"player_id": p["player_id"], "team_id": tid, "minutes_played": part, "fouls": 0,
                                 "goals": p["goals"] * first, "total_shots": p["shots"] * first,
                                 "expected_goals": p["xg"] * first, "expected_assists": p["xa"] * first,
                                 "bsd_rating_breakdown": {"long": "story"}})
            return 200, {}, {"event_id": eid, "count": len(rows), "player_stats": rows}
        if parts == ["players"]:
            self.calls.append(path)
            listed = [{"id": p["player_id"], "name": p["player_name"], "position": p.get("position", "M")}
                      for (tid, _), players in self.team_stats.items() if tid == params["team_id"]
                      for p in players if p["player_id"] != 211]                # 211 is in no squad list
            return 200, {}, {"count": len(listed), "next": None, "results": listed}
        assert parts[0] != "teams", "Europe never asks for season totals: they count the qualifiers"
        return super().__call__(url, params, headers)


def real_shape(row):
    """A season row as the feed sends it: the player nested, its own names for the totals."""
    r = dict(row)
    out = {"player": {"id": r.pop("player_id"), "name": r.pop("player_name")}}
    names = {"shots": "total_shots", "xg": "expected_goals", "xa": "expected_assists"}
    return {**out, **{names.get(k, k): v for k, v in r.items()}}


def _load(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _dump(path, obj):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh)


class Clock:
    def __init__(self):
        self.t, self.slept = 0.0, []

    def __call__(self):
        return self.t

    def sleep(self, s):
        self.slept.append(s)
        self.t += s


def run() -> list:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  {'ok  ' if cond else 'FAIL'} {name}" + (f"  ({detail})" if detail else ""))

    tmp = tempfile.mkdtemp(prefix="fes-bz-")
    try:
        # ── the client's manners ─────────────────────────────────────────
        con = bz.open_cache(os.path.join(tmp, "c.db"))
        clock, seen = Clock(), []

        def tr(url, params, headers):
            seen.append(dict(params))
            page = params.get("offset", 0) // bz.PAGE
            nxt = "https://example/next" if page < 2 else None
            return 200, {}, {"count": 450, "next": nxt, "results": [page] * (bz.PAGE if nxt else 50)}

        c = bz.Client(TOKEN, con, transport=tr, sleep=clock.sleep, clock=clock)
        rows = c.pages("events/", {"league_id": 1})
        check("pages are followed to the end", len(rows) == 450 and [p["offset"] for p in seen] == [0, 200, 400])
        check("one request a second, never faster", all(abs(s - 1.0) < 1e-9 for s in clock.slept) and len(clock.slept) == 2)
        check("the token is not in the client's repr", TOKEN not in repr(c))
        try:
            bz.Client("", con)
            check("no token: a clear refusal", False)
        except bz.BzzoiroError as e:
            check("no token: a clear refusal", "BZZOIRO_TOKEN" in str(e))

        def answers(*seq):
            it = iter(seq)
            return lambda url, params, headers: next(it)

        clock = Clock()
        c = bz.Client(TOKEN, con, transport=answers(
            (429, {"Retry-After": "1"}, {"code": "rate_limited"}), (200, {}, {"ok": 1})),
            sleep=clock.sleep, clock=clock)
        check("a burst 429 waits Retry-After and retries", c.get("x/") == {"ok": 1} and 1.0 in clock.slept)
        slept = []
        c = bz.Client(TOKEN, con, transport=answers(
            (bz.NO_REPLY, {}, {"detail": "ReadTimeout"}), (503, {}, {}), (200, {}, {"ok": 2})),
            sleep=slept.append)
        check("a dropped connection is retried, waiting longer each time",
              c.get("x/") == {"ok": 2} and 5 in slept and 10 in slept, str(slept))

        class Dead:
            def get(self, *a, **k):
                import requests
                raise requests.exceptions.ReadTimeout("slow")

        bz._session, kept_session = Dead(), bz._session
        try:
            check("a timeout is a retryable non-reply, not a crash",
                  bz._requests_transport("https://example/", {}, {})[0] == bz.NO_REPLY)
        finally:
            bz._session = kept_session
        for name, resp, want in (
                ("the daily quota's 429 stops the run", (429, {"Retry-After": "3600"}, {"code": "taster_exhausted"}),
                 bz.BudgetExhausted),
                ("a refused token says so without echoing it", (401, {}, {"detail": "Invalid token."}), bz.BzzoiroError)):
            c = bz.Client(TOKEN, con, transport=answers(resp), sleep=lambda s: None)
            try:
                c.get("x/")
                check(name, False)
            except want as e:
                check(name, TOKEN not in str(e) and (want is bz.BudgetExhausted or "token" in str(e)))
        c = bz.Client(TOKEN, con, transport=answers((200, {"RateLimit": '"football";r=12;t=900'}, {}),
                                                    (200, {}, {})), sleep=lambda s: None)
        c.get("x/")
        try:
            c.get("x/")
            check("the server's low remaining count stops the run", False)
        except bz.BudgetExhausted:
            check("the server's low remaining count stops the run", True)
        used = con.execute("SELECT sum(used) FROM bz_budget").fetchone()[0]
        c = bz.Client(TOKEN, con, transport=answers((200, {}, {})), sleep=lambda s: None, budget=used)
        try:
            c.get("x/")
            check("our own daily budget stops the run before a request", False)
        except bz.BudgetExhausted:
            check("our own daily budget stops the run before a request", True)
        con.close()

        # ── league resolution and the fetch ──────────────────────────────
        api = FakeAPI()
        db = os.path.join(tmp, "bzzoiro.db")
        con = bz.open_cache(db)
        now = [T0]
        client = bz.Client(TOKEN, con, transport=api, sleep=lambda s: None)
        r = fetch_bzzoiro.fetch(client, con, log=lambda *a: None, now=lambda: now[0])
        year = fetch_bzzoiro.SEASON_YEAR
        fetch_bzzoiro.SEASON_YEAR = 2025        # i.e. the API has moved on to the season after ours
        try:
            fetch_bzzoiro.fetch(client, con, log=lambda *a: None, now=lambda: now[0])
            check("when the API moves on to the next season, the fetch stops", False)
        except bz.BzzoiroError as e:
            check("when the API moves on to the next season, the fetch stops", "season is over" in str(e))
        fetch_bzzoiro.SEASON_YEAR = year
        lg = bz.get_raw(con, "leagues", "all")[1]
        check("leagues resolved by name: not the second tier, not the women's",
              [x["league_id"] for x in lg] == [1, 2, 3, 4, 5] and lg[1]["bz_name"] == "LaLiga")
        check("first fetch reads every match once; play-offs and replaced fixtures are left out",
              r["stats"] == 10 and r["stats_cached"] == 0, str(r))
        try:
            fetch_bzzoiro.league_matches([{"id": 1, "stage": "group-a"}])
            check("a stage name we have never seen stops the fetch", False)
        except bz.BzzoiroError as e:
            check("a stage name we have never seen stops the fetch", "group-a" in str(e))
        check("a squad is fetched only where a position is missing", r["squads"] == 5)
        check("no profile needed when the squads give every position", r["players"] == 0)
        n = len(api.calls)
        now[0] = T0 + timedelta(hours=1)
        r = fetch_bzzoiro.fetch(client, con, log=lambda *a: None, now=lambda: now[0])
        check("a settled match is not read again; a fresh one is", r["stats"] == 5 and r["stats_cached"] == 5, str(r))
        now[0] = T0 + timedelta(days=3)
        fetch_bzzoiro.fetch(client, con, log=lambda *a: None, now=lambda: now[0])
        r = fetch_bzzoiro.fetch(client, con, log=lambda *a: None, now=lambda: now[0])
        check("once read 48 h after kick-off, every match comes from the cache", r["stats"] == 0 and r["stats_cached"] == 10)
        check("no request ever carried the token outside the header", n > 0)   # FakeAPI asserts it per call

        # ── the build ────────────────────────────────────────────────────
        res = season.build(con, last_season={"winger 1a": "F S", "winger 3a": "F M S"})
        p, s, info = res["players"], res["shots"], res["info"]
        cl = info["build"]["cleaning"]
        check("shoot-out rows dropped", cl.get("shootout") == 5)
        check("own goals dropped, marked or not", cl.get("own_goal") == 10, str(cl))
        check("a shot listed twice is dropped", cl.get("duplicate") == 5)
        check("a goal listed twice with a different xG is dropped (the score says one)",
              cl.get("repeated_goal") == 5)
        check("every match's goals agree with its score after cleaning",
              all(L["goalMismatch"] == 0 for L in info["build"]["leagues"].values()))
        pl = p.set_index("_us_id")
        a = pl.loc["bz101-premier_league"]
        check("striker: 3 shots, 2 goals, 1 penalty", (a.Sh, a.Gls, a.npg) == (3, 2, 1), f"{a.Sh} {a.Gls} {a.npg}")
        check("striker: xG and npxG from the shots", abs(a.xG - 1.33) < 1e-9 and abs(a.npxG - 0.54) < 1e-9)
        check("striker: on target = goal + save; big chances at xG >= 0.35",
              (a.SoT, a.BC, a.BC_Goals, a.BCM) == (2, 1, 1, 0), f"{a.SoT} {a.BC} {a.BC_Goals} {a.BCM}")
        check("minutes, matches and xA come from the season rows", (a.Time, a.Games, a.xA) == (180, 2, 0.1))
        check("a shot cleared off the line is on target", pl.loc["bz111-premier_league"].SoT == 2,
              str(pl.loc["bz111-premier_league"].SoT))
        w = pl.loc["bz102-premier_league"]
        check("a missing position is taken from the squad; a central midfielder stays one", w.Pos == "M")
        check("a midfielder listed on the wing counts as a forward too", pl.loc["bz202-la_liga"].Pos == "F M")
        check("with no detailed position, last season's says whether he is one",
              pl.loc["bz302-bundesliga"].Pos == "F M", pl.loc["bz302-bundesliga"].Pos)
        k = pl.loc["bz103-premier_league"]
        check("a keeper is GK, with blank shot columns", k.Pos == "GK" and k.SoT != k.SoT)
        check("an unused substitute (0 minutes) gets no row", not any(pl.index.str.startswith("bz999")))
        check("a mover has one row per league, each with its own shots",
              pl.loc["bz112-premier_league"].Sh == 0 and pl.loc["bz112-la_liga"].Sh == 1)
        g = pl.loc["bz301-bundesliga"]
        check("one player listed under two ids is one row, with both ids' shots",
              (g.Sh, g.Games, g.Time) == (4, 3, 190) and "bz388-bundesliga" not in pl.index and cl.get("merged_ids") == 1,
              f"{g.Sh} {g.Games} {g.Time} {cl.get('merged_ids')}")
        check("the season totals cross-check flags the striker whose shots disagree",
              info["build"]["crossCheck"].get("shots") == 5)
        check("every row's shots are its own", int(p.Sh.sum()) == len(s))
        check("measured share counts the estimated shot (7 of 8; 8 of 9 where a league has one more)",
              all(abs(v - (8 / 9 if k2 in ("La Liga", "Bundesliga") else 7 / 8)) < 1e-4 for k2, v in info["xgMeasured"].items()),
              str(info["xgMeasured"]))
        check("penalties sit 11 m out", abs(info["build"]["penaltyX"] - 0.895) < 1e-9)
        wide = s[(s.player_id == "bz102-premier_league") & (s.minute == 60)].iloc[0]
        check("y is turned to Understat's sense (low = attacker's right); the goal mouth is left alone",
              abs(wide.y - 0.30) < 1e-9 and abs(wide.gmy - 0.52) < 1e-9, f"{wide.y} {wide.gmy}")

        # unknown values stop the build, all listed at once
        bad = json.loads(json.dumps(api.stats[1001]))
        bad["shotmap"][3]["sit"] = "header-from-the-moon"
        bz.put_raw(con, "stats", 1001, bad, bz.stamp(T0 + timedelta(days=5)))
        try:
            season.build(con)
            check("an unknown situation stops the build", False)
        except season.SeasonError as e:
            check("an unknown situation stops the build", "header-from-the-moon" in str(e))
        bz.put_raw(con, "stats", 1001, api.stats[1001], bz.stamp(T0 + timedelta(days=5)))
        # a reversed x axis is caught
        flipped = json.loads(json.dumps(api.stats))
        for st in flipped.values():
            for sh in st["shotmap"]:
                sh["pos"]["x"] = 100 - sh["pos"]["x"]
        for eid, st in flipped.items():
            bz.put_raw(con, "stats", eid, st, bz.stamp(T0 + timedelta(days=5)))
        try:
            season.build(con)
            check("a reversed x axis stops the build", False)
        except season.SeasonError as e:
            check("a reversed x axis stops the build", "X_FLIP" in str(e))
        for eid, st in api.stats.items():
            bz.put_raw(con, "stats", eid, st, bz.stamp(T0 + timedelta(days=5)))
        res = season.build(con)
        con.close()

        # ── export: one file per player, the source's own meta ───────────
        stage = os.path.join(tmp, "stage")
        e = export_snapshot.export(db, stage)
        m = e["meta"]
        files = sorted(os.listdir(os.path.join(stage, "shots")))
        check("meta names the source and the season", m["sources"] == ["Bzzoiro Sports Data"]
              and m["seasonLabel"] == "2026/27", f"{m['sources']} {m['seasonLabel']}")
        check("no per-league file of every shot is written",
              not [f for f in os.listdir(stage) if f.startswith("shots-")] and m["shotsDir"] == "shots"
              and all(lg2["shotsFile"] is None for lg2 in m["leagues"]))
        shooters = sorted(f"{i}.json" for i in p[p.Sh > 0]._us_id)
        check("one shot file for each player who shot, and no other", files == shooters, f"{len(files)} files")
        f101 = _load(os.path.join(stage, "shots", "bz101-premier_league.json"))
        check("a player's file carries only display columns", set(f101) == {"schema", "cols", "shots"}
              and f101["cols"][-4:] == ["xGOT", "gmy", "gmz", "est"] and len(f101["shots"]) == 3)
        check("meta carries the measured-xG share; no goal frame from under 50 goals",
              set(m["xgMeasured"]) == set(export_snapshot.LEAGUE_NAMES.values()) and "goalFrame" not in m)

        # ── Europe: its own cache, its own names, its own rules ──────────
        api = EuropeAPI()
        edb = os.path.join(tmp, "europe.db")
        con = bz.open_cache(edb)
        client = bz.Client(TOKEN, con, transport=api, sleep=lambda s: None)
        later = T0 + timedelta(days=3)
        quiet = {"log": lambda *a: None, "now": lambda: later}
        r = fetch_bzzoiro.fetch_europe(client, con, **quiet)
        check("Europe: qualifying and replaced matches are left out, later rounds kept whatever they are called",
              r["stats"] == 6 and not any(str(x) in c for c in api.calls for x in (91001, 92001, 93002)), str(r))
        check("Europe: the competitions are found by name (not the Super Cup, not the women's)",
              [x["league_id"] for x in bz.get_raw(con, "leagues", "all")[1]] == [7, 8, 83])
        check("Europe: a player in no squad list gets one profile", r["players"] == 1 and "players/211/" in api.calls)
        r = fetch_bzzoiro.fetch_europe(client, con, **quiet)
        check("Europe: settled matches come from the cache", (r["stats"], r["stats_cached"], r["squads"]) == (0, 6, 0), str(r))
        check("Europe: a competition still in qualifying has no matches yet",
              fetch_bzzoiro.european_matches([{"id": 1, "stage": "qualification-round-1", "event_date": "2026-07-01"}]) == [])
        try:
            fetch_bzzoiro.european_matches([{"id": 1, "stage": "group-stage", "event_date": "2026-09-20"}])
            check("Europe: matches but no league phase stops the fetch", False)
        except bz.BzzoiroError as err:
            check("Europe: matches but no league phase stops the fetch", "group-stage" in str(err))
        res = season.build(con)
        con.close()
        ep = res["players"].set_index("_us_id")
        a = ep.loc["bz101-champions_league"]
        check("Europe: minutes and matches are added up match by match", (a.Time, a.Games, a.Sh, a.Gls) == (180, 2, 3, 2),
              f"{a.Time} {a.Games} {a.Sh} {a.Gls}")
        check("Europe: the profile's name is used", ep.loc["bz211-europa_league"].Player == "Someone")
        check("Europe: an unused substitute gets no row", not any(ep.index.str.startswith("bz999")))
        estage = os.path.join(tmp, "europe-stage")
        em = export_snapshot.export(edb, estage)["meta"]
        check("Europe: the season says what it is", em.get("competition") == "europe" and "competition" not in m
              and {x["name"] for x in em["leagues"]} == vs.EUROPE, str([x["name"] for x in em["leagues"]]))

        # ── the gate ──────────────────────────────────────────────────────
        keep = vs.MIN_LEAGUE_ROWS
        vs.MIN_LEAGUE_ROWS = 1          # a synthetic league has a handful of rows
        try:
            rep = vs.validate(estage)
            check("Europe passes the gate", not rep.count("FAIL"), rep.text())
            check("Europe never replaces the leagues: the gate refuses a swap of competitions",
                  ("FAIL", "P4-competition") in vs.validate(estage, stage).findings)
            emp = os.path.join(estage, "meta.json")
            _dump(emp, {k: v for k, v in em.items() if k != "competition"})
            check("Europe without its label fails the gate", ("FAIL", "S2-leagues") in vs.validate(estage).findings)
            rep = vs.validate(stage)
            fails = {code for (sev, code) in rep.findings if sev == "FAIL"}
            check("the synthetic season passes the gate", not fails, rep.text())
            mp = os.path.join(stage, "meta.json")
            good = _load(mp)
            _dump(mp, {**good, "xgMeasured": {**good["xgMeasured"], "Serie A": 0.7}})
            check("a mostly-estimated league fails the gate",
                  ("FAIL", "X2-xg-estimated") in vs.validate(stage).findings)
            _dump(mp, {**good, "xgMeasured": {**good["xgMeasured"], "Serie A": 0.9}})
            check("a partly-estimated league is a warning", ("WARN", "X2-xg-estimated") in vs.validate(stage).findings
                  and not {c for (sv, c) in vs.validate(stage).findings if sv == "FAIL"})
            _dump(mp, good)
            for name in os.listdir(os.path.join(stage, "shots")):
                op = os.path.join(stage, "shots", name)
                o = _load(op)
                ix = o["cols"].index("x")
                for row in o["shots"]:
                    row[ix] = round(1 - row[ix], 4)
                _dump(op, o)
            check("a reversed axis fails the gate", ("FAIL", "X1-penalty-x") in vs.validate(stage).findings)
            os.remove(os.path.join(stage, "shots", "bz111-premier_league.json"))
            check("a missing shot file fails the gate", ("FAIL", "K1-shot-count") in vs.validate(stage).findings)

            # ── publish: folders swap whole, stale files go ──────────────
            live = os.path.join(tmp, "live")
            os.makedirs(os.path.join(live, "shots"))
            _dump(os.path.join(live, "shots", "bz1-gone.json"), {})
            code = publish_snapshot.publish(False, None, db, live)
            check("publish copies the season to its own folder", code == 0
                  and os.path.exists(os.path.join(live, "meta.json")))
            check("a departed player's old file is gone after publish",
                  not os.path.exists(os.path.join(live, "shots", "bz1-gone.json"))
                  and sorted(os.listdir(os.path.join(live, "shots"))) == shooters)
            check("no temporary folders are left", not [d for d in os.listdir(tmp) if d.endswith((".new", ".old"))]
                  and not [d for d in os.listdir(live) if d.endswith((".new", ".old"))])
        finally:
            vs.MIN_LEAGUE_ROWS = keep
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    # the live 2025/26 snapshot still passes the stricter gate (penalty x)
    if os.path.exists(os.path.join(vs.LIVE_DIR, "meta.json")):
        rep = vs.validate(vs.LIVE_DIR, None, vs.load_baseline(vs.BASELINE))
        check("2025/26 (Understat) passes the new axis check", ("FAIL", "X1-penalty-x") not in rep.findings
              and rep.count("FAIL") == 0)
    out.append("PASS" if ok else "FAIL")
    return out


def main() -> int:
    import logging
    import warnings
    logging.disable(logging.CRITICAL)
    warnings.filterwarnings("ignore")
    lines = run()
    print("Bzzoiro 2026/27")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_bzzoiro():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
