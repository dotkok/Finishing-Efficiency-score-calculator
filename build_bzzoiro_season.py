"""
Bzzoiro 2026/27 -> the `players` and `player_shots` tables FES scores.
=====================================================================
    python build_bzzoiro_season.py      # build from the cache, reconcile, report
    python build_bzzoiro_season.py --europe   # the European competitions (data/bzzoiro/europe.db)

Reads the raw cache fetch_bzzoiro.py filled (data/bzzoiro/bzzoiro.db,
git-ignored) and writes `players`, `player_shots` and `snapshot_info` INTO
THE SAME database, with data.db's columns, so export_snapshot.py and
fes_engine treat it like any other season (plan section 9.11):

    python export_snapshot.py --db data/bzzoiro/bzzoiro.db --out <dir>

Everything a score uses comes from the shotmap: shots, goals, xG, on target,
big chances. Season totals from the stats feed give minutes, matches and xA,
and are a cross-check on the rest (the docs say the two feeds disagree by a
shot in about 11% of matches; the shotmap is the per-shot record).

Cleaning, each counted in the report:
  1. penalty shoot-out rows are dropped (sit "shootout", xG null)
  2. own goals are dropped: not the player's attempts. The docs mark them
     (sit "own-goal"), but the real feed lists them as ordinary goals by the
     player who put it in, on the side it counted for, with an estimated xG.
     So a goal for a side its scorer has never played for is an own goal
     (first fetch: 15 of 15, and every season total agrees without them)
  3. a row that repeats an earlier one's side, minute, player, type and
     position is dropped (the same shot listed twice)
  4. if a side still has more shotmap goals than the score, a goal row that
     repeats an earlier goal's minute and player is dropped (the docs: the
     source sometimes lists a shot twice with a different xG or situation)
  5. one player under two ids (same name, short name and club) is one player
  6. a value we have no mapping for stops the build; nothing is guessed

Differences from the Understat season, on purpose:
- One row per player per LEAGUE, with its own shots (key "bz<id>-<league>"),
  as in the StatsBomb build, so a January move between leagues cannot carry a
  season's shots into both rows (plan section 2.8 / D11).
- xG is Bzzoiro's: measured where the feed has it, estimated from the shot's
  geometry where it does not. meta.xgMeasured gives the measured share; the
  gate refuses a league that is mostly estimated.
"""

from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from collections import Counter, defaultdict
from datetime import datetime

import pandas as pd

from sources import bzzoiro as bz
from sources.derive import add_derived

# One definition for every season (decision S5, 2026-11-27).
BIG_CHANCE_XG_THRESHOLD = 0.35
# Shotmap goals that still disagree with the score after cleaning, as a share
# of a league's matches; above this the build refuses.
MAX_GOAL_MISMATCH = 0.05
# Finished matches with no shotmap at all, as a share of a league's matches.
MAX_EMPTY_SHOTMAPS = 0.02
# Shots by players with no season row (no minutes to rank them by).
MAX_ORPHAN_SHOTS = 0.01
# The penalty spot sits 11 m from goal: x near 0.89 on a 105 m pitch.
PENALTY_X = (0.85, 0.93)
X_FLIP = True    # the feed counts x up from the goal attacked (first fetch, 2026-12-09); FES counts towards it
# FES: low y = the attacker's right, as Understat. The feed's pitch y runs the other way: 85 players'
# mean shot y against their 2025/26 Understat one, r = -0.74. Its GOAL-MOUTH y runs opposite to its own
# pitch y (337 blocked shots' paths, r = -0.89; "left" labels sit high), so gm.y is already FES's sense.
Y_FLIP = True

# A shot cleared off the line is on target: the feed's season totals count it so (29 of 31 players).
OUTCOME = {"goal": "goal", "save": "saved", "miss": "miss", "block": "blocked", "post": "post",
           "blocked-off-line": "saved"}
SITUATION = {"regular": "OpenPlay", "assisted": "OpenPlay", "fast-break": "OpenPlay",
             "corner": "FromCorner", "set-piece": "SetPiece", "throw-in-set-piece": "SetPiece",
             "free-kick": "DirectFreekick", "penalty": "Penalty"}
BODY = {"right-foot": "RightFoot", "left-foot": "LeftFoot", "head": "Head", "other": "OtherBodyPart"}
POSITION = {"G": "GK", "GK": "GK", "D": "D", "M": "M", "F": "F"}
# The feed files wingers under "M" as often as under "F" (Yamal, Raphinha), which would hide them from
# the app's default Forwards view. A midfielder it also lists at one of these is a forward too ("F M").
FORWARD_SPOTS = {"ST", "CF", "SS", "LW", "RW"}
LAST_SEASON = os.path.join(bz.BASE_DIR, "web", "public", "data", "players.json")
EUROPE_KEYS = {key for key, _, _, _ in bz.EUROPE}

PLAYER_COLS = ["Player", "Squad", "League", "Pos", "Gls", "xG", "Sh", "npxG", "npg", "Games", "Time",
               "xA", "SoT", "BC", "BC_Goals", "BCM", "_league_key", "_us_id"]
SHOT_COLS = ["player_id", "shot_id", "x", "y", "xG", "outcome", "on_target", "minute", "situation",
             "shot_type", "match_id", "date", "xGOT", "gmy", "gmz", "est"]
# published per shot on top of the Understat columns (export_snapshot reads this)
SHOT_EXTRA = ["xGOT", "gmy", "gmz", "est"]

SOURCE = "Bzzoiro Sports Data"
CAVEATS = [
    "xG is Bzzoiro Sports Data's per-shot xG: the measured feed where it has a value, Bzzoiro's "
    "own estimate from the shot's geometry where it does not (meta.xgMeasured gives the measured "
    "share per league).",
    "Scores are relative to their own season: never compare a 2026/27 score with a 2025/26 "
    "(Understat) or 2015/16 (StatsBomb) one.",
    "Shots come from the shotmap after dropping penalty shoot-outs, own goals and shots listed "
    "twice, so a season total from the stats feed can differ by a shot.",
    "Shots on target = goal + save, counting a shot cleared off the line as a save.",
    "A big chance is a shot with xG >= %.2f." % BIG_CHANCE_XG_THRESHOLD,
    "A player who moved between leagues has one row per league, each with its own shots.",
    "Forwards are the players Bzzoiro lists as forwards, plus midfielders it also lists at striker or on "
    "the wing; where it gives no detailed position, plus those Understat listed as forwards in 2025/26.",
]
EUROPE_CAVEATS = [
    CAVEATS[0],
    "The three European competitions are scored among themselves: never compare a score here with a "
    "domestic league one.",
    "Each competition counts from its league phase on; qualifying rounds are left out.",
    "Minutes, matches and expected assists are added up match by match, so they cover the same matches "
    "as the shots.",
    *CAVEATS[2:5],
    "A team meets few opponents in Europe, and some are far weaker than others: read a small shot count "
    "with care.",
    CAVEATS[6],
]


class SeasonError(ValueError):
    pass


def _f(v):
    return None if v is None else float(v)


def _name(v) -> str:
    return v.get("name", "") if isinstance(v, dict) else (v or "")


def _date(iso: str) -> str:
    """'2026-10-02T19:45:00+00:00' -> '2026-10-02 19:45:00' (UTC, Understat's format)."""
    return datetime.fromisoformat(str(iso).replace("Z", "+00:00")).strftime("%Y-%m-%d %H:%M:%S")


def clean_match(ev: dict, body: dict, counts: Counter, unknown: dict, teams: dict | None = None) -> tuple[list, bool]:
    """One match's shotmap -> its shots, cleaned; and whether goals still disagree with the score.
    `teams` is player id -> the league teams he has played for."""
    eid = bz.pick(ev, "id")
    side_team = {True: bz.pick(ev, "home_team_id", "home_team.id"),
                 False: bz.pick(ev, "away_team_id", "away_team.id")}
    kept, seen, own = [], set(), {True: 0, False: 0}
    for i, s in enumerate(bz.pick(body, "shotmap", default=None) or []):
        sit, typ, part = s.get("sit"), s.get("type"), s.get("body")
        home = bool(s.get("home"))
        if sit == "shootout":
            counts["shootout"] += 1
            continue
        if sit == "own-goal":
            counts["own_goal"] += 1
            own[home] += 1
            continue
        bad = False
        for field, value, table in (("type", typ, OUTCOME), ("sit", sit, SITUATION), ("body", part, BODY)):
            if value not in table:
                unknown[field][value] += 1
                bad = True
        if bad:
            continue
        pid, xg = s.get("player_id"), s.get("xg")
        if pid is None:
            counts["no_player"] += 1
            continue
        if xg is None:
            counts["no_xg_goal" if typ == "goal" else "no_xg"] += 1
            continue
        theirs = (teams or {}).get(pid)
        if typ == "goal" and theirs and side_team[home] not in theirs and s.get("xg_estimated") is not False:
            counts["own_goal"] += 1
            own[not home] += 1      # `home` is the side it counted for
            continue
        pos, gm = s.get("pos") or {}, s.get("gm") or {}
        px, py = _f(pos.get("x")), _f(pos.get("y"))
        key = (home, s.get("min"), pid, typ, None if px is None else round(px, 1), None if py is None else round(py, 1))
        if key in seen:
            counts["duplicate"] += 1
            continue
        seen.add(key)
        x = None if px is None else px / 100.0
        y = None if py is None else py / 100.0
        kept.append({
            "home": home, "team_id": side_team[home], "bz_player": pid,
            "shot_id": f"{eid}-{i}", "x": None if x is None else (1 - x if X_FLIP else x),
            "y": None if y is None else (1 - y if Y_FLIP else y), "xG": float(xg), "type": typ,
            "outcome": OUTCOME[typ], "on_target": int(OUTCOME[typ] in ("goal", "saved")),
            "minute": int(round(float(s.get("min") or 0))), "situation": SITUATION[sit],
            "shot_type": BODY[part], "match_id": str(eid), "date": _date(bz.pick(ev, "event_date")),
            "xGOT": _f(s.get("xgot")),
            "gmy": None if gm.get("y") is None else float(gm["y"]) / 100.0,
            "gmz": None if gm.get("z") is None else float(gm["z"]) / 100.0,
            "est": None if s.get("xg_estimated") is None else int(bool(s.get("xg_estimated"))),
        })

    mismatch = False
    for side in (True, False):
        score = bz.pick(ev, "home_score" if side else "away_score", default=None)
        if score is None:
            continue
        goals = [k for k in kept if k["home"] == side and k["type"] == "goal"]
        extra = len(goals) + own[not side] - int(score)   # an own goal counts for the other side
        if extra > 0:
            first, drop = set(), []
            for g in goals:
                k2 = (g["minute"], g["bz_player"])
                if k2 in first and len(drop) < extra:
                    drop.append(id(g))
                first.add(k2)
            kept = [k for k in kept if id(k) not in drop]
            counts["repeated_goal"] += len(drop)
            extra -= len(drop)
        if extra != 0:
            mismatch = True
    return kept, mismatch


def last_season_positions(path: str = LAST_SEASON) -> dict:
    """normalised name -> 2025/26 Understat position ("F M S"); a name two players share is left out."""
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as fh:
        snap = json.load(fh)
    name, pos, uid = (snap["cols"].index(c) for c in ("Player", "Pos", "_us_id"))
    seen = defaultdict(dict)
    for r in snap["rows"]:
        seen[bz.norm(r[name])][r[uid]] = r[pos]
    return {n: next(iter(ids.values())) for n, ids in seen.items() if len(ids) == 1}


def midfield_forwards(con, last_season: dict) -> set:
    """ids of players the feed calls midfielders who play up front (see FORWARD_SPOTS)."""
    out = set()
    for kind in ("squad", "player"):
        for _, _, body in bz.raw_items(con, kind):
            for p in (body if isinstance(body, list) else [body]):
                if str(bz.pick(p, "position", default="")).upper() != "M":
                    continue
                spots = bz.pick(p, "positions_detailed", default=None) or []
                if FORWARD_SPOTS & {*spots, bz.pick(p, "specific_position", default=None)}:
                    out.add(bz.pick(p, "id"))
                elif not spots and "F" in (last_season.get(bz.norm(bz.pick(p, "name", default=""))) or "").split():
                    out.add(bz.pick(p, "id"))
    return out


def one_player(con) -> dict:
    """id -> the id to use instead, where the feed lists one player twice at a club
    (first fetch: one case, Rayo Vallecano's Gnangoro Bouare). The id with more minutes is kept."""
    alias = {}
    for _, _, body in bz.raw_items(con, "team_stats"):
        ids = defaultdict(list)
        for r in body:
            name = bz.pick(r, "player_name", "name", "player.name")
            short = bz.pick(r, "player_short_name", "player.short_name", default="")
            ids[(bz.norm(name), bz.norm(short))].append(
                (-int(bz.pick(r, "minutes", "minutes_played", default=0) or 0), bz.pick(r, "player_id", "player.id", "id")))
        for same in ids.values():
            keep = min(same)[1]
            alias.update({pid: keep for _, pid in same if pid != keep})
    return alias


def season_rows(con) -> tuple[dict, dict]:
    """(rows keyed (league_key, player id), team names) from the team season tables."""
    names_by_team = {}
    for key, _, events in bz.raw_items(con, "events"):
        for e in events:
            for side in ("home", "away"):
                tid = bz.pick(e, f"{side}_team_id", f"{side}_team.id")
                names_by_team[tid] = _name(bz.pick(e, f"{side}_team", f"{side}_team_name", default="")) or str(tid)
    rows, alias = {}, one_player(con)
    for k, _, body in bz.raw_items(con, "team_stats"):
        lk, tid = k.split(":", 1)
        for r in body:
            pid = bz.pick(r, "player_id", "player.id", "id")
            pid = alias.get(pid, pid)
            mins = bz.pick(r, "minutes", "minutes_played", default=0) or 0
            if mins <= 0:
                continue
            row = rows.setdefault((lk, pid), {"name": bz.pick(r, "player_name", "name", "player.name"),
                                              "teams": [], "Games": 0, "Time": 0, "xA": 0.0,
                                              "goals": 0, "shots": 0, "sot": 0, "xg": 0.0, "has_xa": True})
            row["teams"].append((mins, names_by_team.get(int(tid) if tid.isdigit() else tid, tid)))
            row["Games"] += int(bz.pick(r, "matches", "appearances", default=0) or 0)
            row["Time"] += int(mins)
            xa = bz.pick(r, "xa", "expected_assists", "xA", default=None)
            row["has_xa"] &= xa is not None
            row["xA"] += float(xa or 0)
            row["goals"] += int(bz.pick(r, "goals", default=0) or 0)
            row["shots"] += int(bz.pick(r, "shots", "total_shots", "shots_total", default=0) or 0)
            row["sot"] += int(bz.pick(r, "shots_on_target", default=0) or 0)
            row["xg"] += float(bz.pick(r, "xg", "expected_goals", default=0) or 0)
    return rows, names_by_team


def build(con: sqlite3.Connection, log=print, last_season: dict | None = None) -> dict:
    got = bz.get_raw(con, "leagues", "all")
    if not got:
        raise SeasonError("no leagues in the cache; run fetch_bzzoiro.py first")
    leagues = got[1]
    league_names = {lg["key"]: lg["name"] for lg in leagues}
    europe = set(league_names) <= EUROPE_KEYS
    counts, unknown = Counter(), defaultdict(Counter)
    shots, per_league, fetched = [], {}, []
    teams = defaultdict(lambda: defaultdict(set))       # league -> player -> team ids
    for k, _, body in bz.raw_items(con, "team_stats"):
        lk, tid = k.split(":", 1)
        for r in body:
            teams[lk][bz.pick(r, "player_id", "player.id", "id")].add(int(tid) if tid.isdigit() else tid)
    for lg in leagues:
        ev_got = bz.get_raw(con, "events", lg["key"])
        if not ev_got:
            raise SeasonError(f"{lg['name']}: no match list in the cache")
        fetched.append(ev_got[0])
        events, missing, empty, mism = ev_got[1], 0, 0, 0
        for ev in events:
            st = bz.get_raw(con, "stats", bz.pick(ev, "id"))
            if not st:
                missing += 1
                continue
            if not bz.pick(st[1], "shotmap", default=None):
                empty += 1
                continue
            kept, bad = clean_match(ev, st[1], counts, unknown, teams[lg["key"]])
            mism += bad
            for k in kept:
                k["league"] = lg["key"]
            shots += kept
        per_league[lg["key"]] = {"name": lg["name"], "matches": len(events), "missing": missing,
                                 "empty": empty, "goalMismatch": mism}
        if missing:
            raise SeasonError(f"{lg['name']}: {missing} finished matches have no shotmap in the cache; "
                              "run fetch_bzzoiro.py again (the budget may have stopped it)")
        if events and empty > MAX_EMPTY_SHOTMAPS * len(events):
            raise SeasonError(f"{lg['name']}: {empty} of {len(events)} matches have an empty shotmap")
        if events and mism > MAX_GOAL_MISMATCH * len(events):
            raise SeasonError(f"{lg['name']}: shotmap goals disagree with the score in {mism} of "
                              f"{len(events)} matches")
    if unknown:
        raise SeasonError("values with no mapping (add them to build_bzzoiro_season.py after a look): "
                          + "; ".join(f"{f} {dict(c)}" for f, c in unknown.items()))
    if not shots:
        raise SeasonError("no shots: the season has not started or nothing was fetched")

    rows, _ = season_rows(con)
    alias = one_player(con)
    for k in shots:
        k["bz_player"] = alias.get(k["bz_player"], k["bz_player"])
    counts["merged_ids"] = len(alias)
    pos_of = {}
    for pid, p in bz.positions_known(con).items():
        pos_of[pid] = POSITION.get(str(p).upper())
        if pos_of[pid] is None:
            raise SeasonError(f"unknown position {p!r} for player {pid}")
    for pid in midfield_forwards(con, last_season_positions() if last_season is None else last_season):
        if pos_of.get(pid) == "M":
            pos_of[pid] = "F M"
    no_pos = sorted({pid for (_, pid) in rows if pid not in pos_of})
    if no_pos:
        raise SeasonError(f"{len(no_pos)} players have no position, e.g. {no_pos[:5]}; run fetch_bzzoiro.py")

    sdf = pd.DataFrame(shots)
    sdf["_us_id"] = ["bz%s-%s" % (p, k) for p, k in zip(sdf.bz_player, sdf.league)]
    pen = sdf.situation == "Penalty"
    goal = sdf.outcome == "goal"
    big = sdf.xG >= BIG_CHANCE_XG_THRESHOLD
    sdf = sdf.assign(Gls=goal.astype(int), Sh=1, npg=(goal & ~pen).astype(int),
                     npxG=sdf.xG.where(~pen, 0.0), SoT=sdf.on_target, BC=big.astype(int),
                     BC_Goals=(big & goal).astype(int), BCM=(big & ~goal).astype(int))
    agg = sdf.groupby(["league", "bz_player"])[["Gls", "Sh", "npg", "SoT", "BC", "BC_Goals", "BCM",
                                                "xG", "npxG"]].sum()

    # shots by players with no season row cannot be ranked (no minutes)
    has_row = pd.Series([(lk, p) in rows for lk, p in zip(sdf.league, sdf.bz_player)], index=sdf.index)
    orphans = sdf[~has_row]
    for lk, n in orphans.groupby("league").size().items():
        if n > MAX_ORPHAN_SHOTS * (sdf.league == lk).sum():
            raise SeasonError(f"{league_names[lk]}: {n} shots by players with no season row")
    counts["orphan_shots"] = len(orphans)
    sdf = sdf[has_row]

    out, cross = [], Counter()
    examples = defaultdict(list)
    for (lk, pid), r in rows.items():
        a = agg.loc[(lk, pid)] if (lk, pid) in agg.index else None
        teams = [t for _, t in sorted(r["teams"], key=lambda m: -m[0])]
        rec = {"Player": r["name"].replace("''", "'"), "Squad": ",".join(dict.fromkeys(teams)),
               "League": league_names[lk], "Pos": pos_of[pid], "Games": r["Games"], "Time": r["Time"],
               "xA": r["xA"] if r["has_xa"] else float("nan"), "_league_key": lk, "_us_id": f"bz{pid}-{lk}"}
        for c in ("Gls", "Sh", "npg", "SoT", "BC", "BC_Goals", "BCM"):
            rec[c] = int(a[c]) if a is not None else 0
        for c in ("xG", "npxG"):
            rec[c] = float(a[c]) if a is not None else 0.0
        # the stats feed's own season totals, as a cross-check only
        for what, mine, theirs, tol in (("goals", rec["Gls"], r["goals"], 0), ("shots", rec["Sh"], r["shots"], 1), ("on target", rec["SoT"], r["sot"], 1),
                                        ("xG", rec["xG"], r["xg"], 0.3)):
            if abs(mine - theirs) > tol:
                cross[what] += 1
                if len(examples[what]) < 3:
                    examples[what].append(f"{rec['Player']} ({lk}): shotmap {mine:g}, season total {theirs:g}")
        out.append(rec)
    players = pd.DataFrame(out)
    blank = (players.Sh == 0) | players.Pos.str.contains("GK")
    players.loc[blank, ["SoT", "BC", "BC_Goals", "BCM"]] = float("nan")
    players = players.sort_values(["_league_key", "Sh", "xG", "_us_id"],
                                  ascending=[True, False, False, True])[PLAYER_COLS].reset_index(drop=True)
    add_derived(players)
    updated = max(fetched)
    players["_updated_at"] = updated

    dup = players[players.duplicated(["Player", "Squad", "League"], keep=False)]
    if len(dup):
        raise SeasonError(f"two players share a name, squad and league: {sorted(set(dup.Player))[:5]}")

    # the axis check: penalties sit 11 m out
    pens = sdf[sdf.situation == "Penalty"].x.dropna()
    pen_x = float(pens.median()) if len(pens) else None
    if len(pens) >= 5 and not (PENALTY_X[0] <= pen_x <= PENALTY_X[1]):
        raise SeasonError(f"penalties sit at median x {pen_x:.3f}, not {PENALTY_X}: "
                          + ("the x axis runs the other way (change X_FLIP)" if pen_x < 0.5 else "check the pitch scale"))

    measured = {league_names[lk]: round(float((g.est == 0).mean()), 4)
                for lk, g in sdf.groupby("league")}
    on_goal = sdf[(sdf.outcome == "goal") & sdf.gmy.notna() & sdf.gmz.notna()]
    frame = None
    if len(on_goal) >= 50:
        frame = {"left": round(float(on_goal.gmy.quantile(0.005)), 4),
                 "right": round(float(on_goal.gmy.quantile(0.995)), 4),
                 "bar": round(float(on_goal.gmz.quantile(0.995)), 4), "from": int(len(on_goal))}

    ps = sdf.assign(player_id=sdf._us_id)[SHOT_COLS].reset_index(drop=True)
    season = datetime.fromisoformat(updated).year if datetime.fromisoformat(updated).month >= 8 \
        else datetime.fromisoformat(updated).year - 1
    info = {"season": season, "seasonLabel": f"{season}/{str(season + 1)[-2:]}", "sources": [SOURCE],
            "leagueNames": league_names, **({"competition": "europe"} if europe else {}),
            "caveats": EUROPE_CAVEATS if europe else CAVEATS, "shotExtra": SHOT_EXTRA, "xgMeasured": measured, "goalFrame": frame,
            "build": {"cleaning": dict(counts), "leagues": per_league, "crossCheck": dict(cross),
                      "penaltyX": None if pen_x is None else round(pen_x, 4)}}
    with con:
        players.to_sql("players", con, if_exists="replace", index=False)
        ps.to_sql("player_shots", con, if_exists="replace", index=False)
        con.execute("DROP TABLE IF EXISTS snapshot_info")
        con.execute("CREATE TABLE snapshot_info (info TEXT NOT NULL)")
        con.execute("INSERT INTO snapshot_info VALUES (?)", (json.dumps(info),))
    return {"players": players, "shots": ps, "info": info, "examples": dict(examples)}


def report(r: dict, log=print) -> None:
    info, p, s = r["info"], r["players"], r["shots"]
    b = info["build"]
    log(f"{info['seasonLabel']}: {len(p)} player-league rows, {len(s)} shots")
    for lk, L in b["leagues"].items():
        lp = p[p._league_key == lk]
        top = lp.nlargest(3, "Gls")
        log(f"  {L['name']:15} {L['matches']:>4} matches, {int(lp.Sh.sum()):>5} shots, "
            f"{int(lp.Gls.sum()):>4} goals, measured xG {info['xgMeasured'].get(L['name'], 0):.1%}, "
            f"goals off the score in {L['goalMismatch']} | " + ", ".join(f"{n} {g}" for n, g in zip(top.Player, top.Gls)))
    log("cleaning: " + (", ".join(f"{k} {v}" for k, v in sorted(b["cleaning"].items())) or "nothing dropped"))
    log(f"penalties at median x {b['penaltyX']} (want {PENALTY_X[0]}-{PENALTY_X[1]})")
    log("season totals vs shotmap, players off: " + (", ".join(f"{k} {v}" for k, v in b["crossCheck"].items()) or "none"))
    for what, ex in r["examples"].items():
        for e in ex:
            log(f"    {what}: {e}")
    # the y axis is checked by eye: wingers should sit on their own side
    shooters = s.assign(n=1).groupby("player_id").agg(n=("n", "sum"), y=("y", "median")).nlargest(8, "n")
    names = p.set_index("_us_id").Player
    log("y check by eye (low y = the attacker's right, Understat's convention): "
        + ", ".join(f"{names.get(i, i)} {row.y:.2f}" for i, row in shooters.iterrows()))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Build the 2026/27 season tables from the Bzzoiro cache")
    ap.add_argument("--europe", action="store_true", help="the European competitions")
    ap.add_argument("--db", default=None)
    a = ap.parse_args(argv)
    a.db = a.db or (bz.EUROPE_CACHE_PATH if a.europe else bz.CACHE_PATH)
    if not os.path.exists(a.db):
        raise SystemExit(f"no cache at {a.db}; run fetch_bzzoiro.py{' --europe' if a.europe else ''} first")
    con = sqlite3.connect(a.db)
    try:
        r = build(con)
    except (SeasonError, bz.BzzoiroError) as e:
        print(f"REFUSED, nothing written: {e}")
        return 1
    finally:
        con.close()
    report(r)
    print(f"\nData: {SOURCE}. The cache stays local; only derived numbers and per-player files are published.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
