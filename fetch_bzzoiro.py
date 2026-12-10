"""
Fetch the 2026/27 season from Bzzoiro Sports Data into the raw cache.
=====================================================================
    python fetch_bzzoiro.py --check    # resolve the five leagues and seasons (~10 requests)
    python fetch_bzzoiro.py            # fetch or top up the season
    python fetch_bzzoiro.py --europe   # the three European competitions instead

What it stores (data/bzzoiro/bzzoiro.db, git-ignored; plan section 9.11):
  leagues      our five leagues, resolved by country and checked by name
  events       each league's finished matches (re-read every run)
  stats        one match's shotmap, re-read until the match has settled
  team_stats   a team's season totals per player in that league (every run)
  squad        a team's player list, only when a position is missing
  player       one player's profile, when no squad lists him

A match is SETTLED once it was fetched SETTLE_HOURS after kick-off: the feed
is corrected for hours after full time, so an earlier read is read again.
A first fetch of mid-December is about 1,000 requests, a daily top-up about
250. If the budget runs out, the cache keeps everything fetched so far and
the next run carries on.

Europe (data/bzzoiro/europe.db, plan section 9.15) counts from the league
phase on. The feed's season totals for a team include its July and August
qualifying rounds, which have no shotmaps, so minutes come from the matches
themselves instead:
  match_players  one match's players: minutes, team and counters
  squad          every team's player list (names and positions), monthly
  team_stats     built here from match_players, in the feed's own shape
"""

from __future__ import annotations

import argparse
import sys
from collections import Counter
from datetime import datetime, timedelta

from sources import bzzoiro as bz

SEASON_YEAR = 2026      # the API resolves "the current season", which becomes 2027/28's one summer
SETTLE_HOURS = 48
SQUAD_MAX_AGE = timedelta(days=30)


def _when(s: str) -> datetime:
    return datetime.fromisoformat(str(s).replace("Z", "+00:00"))


def settled(fetched_at: str, kickoff: str) -> bool:
    return _when(fetched_at) - _when(kickoff) >= timedelta(hours=SETTLE_HOURS)


def team_ids(events: list) -> set:
    out = set()
    for e in events:
        out.add(bz.pick(e, "home_team_id", "home_team.id"))
        out.add(bz.pick(e, "away_team_id", "away_team.id"))
    return out


def league_matches(events: list, log=lambda *a: None) -> list:
    """The league's own matches: no relegation or European play-off, and no
    fixture the feed has replaced with another."""
    keep = [e for e in events if (bz.pick(e, "stage", default=None) or "regular-season") == "regular-season"
            and not bz.pick(e, "replaced_by", default=None)]
    if events and not keep:
        raise bz.BzzoiroError("no match is in a stage called 'regular-season'; stages seen: "
                              f"{sorted({str(e.get('stage')) for e in events})}")
    if len(keep) < len(events):
        log(f"  {len(events) - len(keep)} play-off or replaced matches left out")
    return keep


def european_matches(events: list, log=lambda *a: None) -> list:
    """A European competition from its league phase on: everything before the
    first league-phase match is qualifying, whatever the feed calls the round
    ("playoff-round" is one, and may yet name a knockout round too)."""
    phase = [_when(bz.pick(e, "event_date")) for e in events if bz.pick(e, "stage", default=None) == "league-phase"]
    if events and not phase and any("qualif" not in str(e.get("stage")) and e.get("stage") != "playoff-round"
                                    for e in events):
        raise bz.BzzoiroError("no match is in a stage called 'league-phase'; stages seen: "
                              f"{sorted({str(e.get('stage')) for e in events})}")
    keep = [e for e in events if phase and _when(bz.pick(e, "event_date")) >= min(phase)
            and not bz.pick(e, "replaced_by", default=None)]
    if len(keep) < len(events):
        log(f"  {len(events) - len(keep)} qualifying or replaced matches left out")
    return keep


def _resolve(client: bz.Client, con, wanted, log, now) -> list:
    leagues = bz.resolve_leagues(client, wanted)
    moved_on = [lg["name"] for lg in leagues if lg["year"] not in (None, SEASON_YEAR)]
    if moved_on:
        raise bz.BzzoiroError(f"the 2026/27 season is over in {', '.join(moved_on)}: nothing was fetched. "
                              "Turn the daily update off, and set the next season up as its own")
    bz.put_raw(con, "leagues", "all", leagues, bz.stamp(now()))
    for lg in leagues:
        log(f"{lg['name']}: league {lg['league_id']}, season {lg['season_id']} ({lg['season_name']})")
    return leagues


def _trim(rows: list) -> list:
    """A match's player rows without their empty counters (44 rows of 70 fields each)."""
    keep = lambda k, v: v not in (None, 0) and not isinstance(v, (dict, list)) and not k.endswith("_normalized")
    return [{k: v for k, v in r.items() if k in ("player_id", "team_id") or keep(k, v)} for r in rows]


def team_rows_from_matches(con, lg_key: str, events: list, at: str) -> int:
    """Each team's season totals, added up from its matches and stored as `team_stats`."""
    names = bz.names_known(con)
    teams: dict = {tid: {} for tid in team_ids(events)}
    for e in events:
        got = bz.get_raw(con, "match_players", bz.pick(e, "id"))
        for r in got[1] if got else []:
            mins = float(r.get("minutes_played") or 0)
            if mins <= 0:
                continue
            pid = r["player_id"]
            t = teams.setdefault(r["team_id"], {}).setdefault(pid, Counter())
            t.update({"matches": 1, "minutes": mins, "goals": r.get("goals") or 0,
                      "total_shots": r.get("total_shots") or 0, "shots_on_target": r.get("shots_on_target") or 0,
                      "expected_goals": r.get("expected_goals") or 0, "expected_assists": r.get("expected_assists") or 0})
    for tid, players in teams.items():
        rows = []
        for pid, t in sorted(players.items()):
            name, short = names.get(pid, ("", ""))
            if not name:
                raise bz.BzzoiroError(f"player {pid} played for team {tid} but the feed gives no name")
            rows.append({"player": {"id": pid, "name": name, "short_name": short}, **t,
                         "minutes": int(round(t["minutes"]))})
        bz.put_raw(con, "team_stats", f"{lg_key}:{tid}", rows, at)
    return len(teams)


def fetch_europe(client: bz.Client, con, log=print, now=bz.utcnow) -> dict:
    done = {"stats": 0, "stats_cached": 0, "team_stats": 0, "squads": 0, "players": 0}
    leagues = _resolve(client, con, bz.EUROPE, log, now)
    try:
        found = {}
        for lg in leagues:
            events = european_matches(client.pages("events/", {
                "league_id": lg["league_id"], "season_id": lg["season_id"], "status": "finished"}), log)
            found[lg["key"]] = events
            bz.put_raw(con, "events", lg["key"], events, bz.stamp(now()))
            log(f"{lg['name']}: {len(events)} finished matches")
            for e in events:
                eid, kickoff = bz.pick(e, "id"), bz.pick(e, "event_date")
                cached = bz.get_raw(con, "stats", eid), bz.get_raw(con, "match_players", eid)
                if all(c and settled(c[0], kickoff) for c in cached):
                    done["stats_cached"] += 1
                    continue
                bz.put_raw(con, "stats", eid, client.get(f"events/{eid}/stats/"), bz.stamp(now()))
                bz.put_raw(con, "match_players", eid,
                           _trim(bz.results(client.get(f"events/{eid}/player-stats/"))), bz.stamp(now()))
                done["stats"] += 1
        for tid in sorted({t for events in found.values() for t in team_ids(events)}):
            cached = bz.get_raw(con, "squad", tid)
            if not cached or now() - _when(cached[0]) > SQUAD_MAX_AGE:
                bz.put_raw(con, "squad", tid, client.pages("players/", {"team_id": tid}), bz.stamp(now()))
                done["squads"] += 1
        # who played but is in no squad list (moved on since): one profile each, kept for good
        names, pos = bz.names_known(con), bz.positions_known(con)
        played = {r["player_id"] for _, _, rows in bz.raw_items(con, "match_players") for r in rows
                  if float(r.get("minutes_played") or 0) > 0}
        for pid in sorted(p for p in played if p not in names or p not in pos):
            if not bz.get_raw(con, "player", pid):
                bz.put_raw(con, "player", pid, client.get(f"players/{pid}/"), bz.stamp(now()))
                done["players"] += 1
        for key, events in found.items():
            done["team_stats"] += team_rows_from_matches(con, key, events, bz.stamp(now()))
    except bz.BudgetExhausted as e:
        log(f"STOPPED: {e}. Everything fetched so far is cached; run again after 00:00 UTC.")
        done["stopped"] = str(e)
    done["requests"] = client.made
    return done


def fetch(client: bz.Client, con, log=print, now=bz.utcnow) -> dict:
    done = {"stats": 0, "stats_cached": 0, "team_stats": 0, "squads": 0, "players": 0}
    leagues = _resolve(client, con, bz.LEAGUES, log, now)
    try:
        for lg in leagues:
            events = league_matches(client.pages("events/", {
                "league_id": lg["league_id"], "season_id": lg["season_id"], "status": "finished"}), log)
            bz.put_raw(con, "events", lg["key"], events, bz.stamp(now()))
            log(f"{lg['name']}: {len(events)} finished matches")
            for e in events:
                eid = bz.pick(e, "id")
                cached = bz.get_raw(con, "stats", eid)
                if cached and settled(cached[0], bz.pick(e, "event_date")):
                    done["stats_cached"] += 1
                    continue
                bz.put_raw(con, "stats", eid, client.get(f"events/{eid}/stats/"), bz.stamp(now()))
                done["stats"] += 1
            for tid in sorted(team_ids(events)):
                rows = bz.results(client.get(f"teams/{tid}/player-stats/",
                                             {"season_id": lg["season_id"], "league_id": lg["league_id"]}))
                bz.put_raw(con, "team_stats", f"{lg['key']}:{tid}", rows, bz.stamp(now()))
                done["team_stats"] += 1
                # a position is needed for every player; fetch the squad only if a row lacks one
                if any(bz.pick(r, "position", "player.position", default=None) in (None, "") for r in rows):
                    cached = bz.get_raw(con, "squad", tid)
                    if not cached or now() - _when(cached[0]) > SQUAD_MAX_AGE:
                        bz.put_raw(con, "squad", tid, client.pages("players/", {"team_id": tid}),
                                   bz.stamp(now()))
                        done["squads"] += 1
        # players no squad lists (moved on since): one profile each, kept for good
        for pid in bz.missing_positions(con):
            bz.put_raw(con, "player", pid, client.get(f"players/{pid}/"), bz.stamp(now()))
            done["players"] += 1
    except bz.BudgetExhausted as e:
        log(f"STOPPED: {e}. Everything fetched so far is cached; run again after 00:00 UTC.")
        done["stopped"] = str(e)
    done["requests"] = client.made
    return done


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Fetch 2026/27 from Bzzoiro Sports Data into the raw cache")
    ap.add_argument("--check", action="store_true", help="resolve the leagues and seasons only")
    ap.add_argument("--europe", action="store_true", help="the three European competitions instead")
    ap.add_argument("--db", default=None)
    ap.add_argument("--budget", type=int, default=bz.DAILY_BUDGET)
    a = ap.parse_args(argv)
    con = bz.open_cache(a.db or (bz.EUROPE_CACHE_PATH if a.europe else bz.CACHE_PATH))
    try:
        client = bz.Client(bz.token_from_env(), con, budget=a.budget)
        if a.check:
            for lg in bz.resolve_leagues(client, bz.EUROPE if a.europe else bz.LEAGUES):
                print(f"{lg['name']:15} league {lg['league_id']:>6} = {lg['bz_name']!r}; season "
                      f"{lg['season_id']} {lg['season_name']!r} ({lg['start_date']} to {lg['end_date']})")
            print(f"{client.made} requests; {client.remaining} left today by the server's count")
            return 0
        r = (fetch_europe if a.europe else fetch)(client, con)
    except bz.BzzoiroError as e:
        print(f"FAILED: {e}")
        return 1
    finally:
        con.close()
    print(f"{r['requests']} requests: {r['stats']} shotmaps read ({r['stats_cached']} settled, "
          f"from the cache), {r['team_stats']} team season tables, {r['squads']} squads, "
          f"{r['players']} profiles")
    return 2 if "stopped" in r else 0


if __name__ == "__main__":
    sys.exit(main())
