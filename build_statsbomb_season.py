"""
StatsBomb 2015/16 -> the `players` and `player_shots` tables FES scores.
========================================================================
    python build_statsbomb_season.py            # build, reconcile, report
    python build_statsbomb_season.py --boards   # also print each league's top 10

Reads the sb_* tables import_statsbomb.py filled and writes `players` and
`player_shots` INTO THE SAME git-ignored database, with data.db's columns and
conventions, so fes_engine scores both seasons with the same code.

Differences from the Understat season, on purpose:

- A player has one row per LEAGUE, and their shots are keyed to that row
  ("sb<player>-<league>"). An Understat mover's two rows share one shot list,
  which corrupts both (plan section 2.8 / D11); that cannot happen here.
- xG is StatsBomb's, which sees the keeper and the defenders. Scores are
  relative to their own population, so do not compare a 2015/16 score with a
  2025/26 one.
- A league is built only if it is complete enough to rank (MIN_SHARE of the
  fixtures of a full season). The Bundesliga is Leverkusen's 34 matches: every
  opponent appears twice, so it is left out.
"""

from __future__ import annotations

import argparse
import os
import sqlite3
import sys

import pandas as pd

import import_statsbomb
from sources.derive import add_derived
from sources.statsbomb import position_letter

# data_fetcher.BIG_CHANCE_XG_THRESHOLD. Kept at 0.35 on purpose (decision S5,
# 2026-11-27): one definition for every season, although StatsBomb's xG puts
# only 5.8% of shots this high (Understat 11.8%), so 46 of 377 forwards with
# > 20 shots have no big chance and take BCC's fallback branch.
BIG_CHANCE_XG_THRESHOLD = 0.35
MIN_SHARE = 0.95
LEAGUE_KEYS = {"Premier League": "premier_league", "La Liga": "la_liga", "Serie A": "serie_a",
               "Ligue 1": "ligue_1", "Bundesliga": "bundesliga"}
BODY = {"Right Foot": "RightFoot", "Left Foot": "LeftFoot", "Head": "Head", "Other": "OtherBodyPart"}
PLAYER_COLS = ["Player", "Squad", "League", "Pos", "Gls", "xG", "Sh", "npxG", "npg", "Games", "Time",
               "xA", "SoT", "BC", "BC_Goals", "BCM", "_league_key", "_us_id"]


class SeasonError(ValueError):
    pass


def situation(shot_type: str, play_pattern: str | None) -> str:
    """Understat's five situations."""
    if shot_type == "Penalty":
        return "Penalty"
    if shot_type == "Free Kick":
        return "DirectFreekick"
    if shot_type == "Corner" or play_pattern == "From Corner":
        return "FromCorner"
    return "SetPiece" if play_pattern == "From Free Kick" else "OpenPlay"


def complete_leagues(con) -> tuple[list[str], list[str]]:
    """(leagues to build, notes on the rest and on any gap)."""
    keep, notes = [], []
    q = ("SELECT league, count(*), sum(status='ok'), count(DISTINCT home_id) FROM matches "
         "GROUP BY league ORDER BY league")
    for lg, listed, ok, _ in con.execute(q).fetchall():
        teams = con.execute("SELECT count(*) FROM (SELECT home_id FROM matches WHERE league=? "
                            "UNION SELECT away_id FROM matches WHERE league=?)", (lg, lg)).fetchone()[0]
        full = teams * (teams - 1)
        if ok < MIN_SHARE * full:
            notes.append(f"{lg}: left out, {ok} of {full} matches")
            continue
        keep.append(lg)
        if ok != full:
            notes.append(f"{lg}: {ok} of {full} matches ({listed} in the release)")
    return keep, notes


def build(con: sqlite3.Connection) -> dict:
    leagues, notes = complete_leagues(con)
    if not leagues:
        raise SeasonError("no league is complete enough to rank; run import_statsbomb.py first")
    ph = ",".join("?" for _ in leagues)
    shots = pd.read_sql_query(
        "SELECT s.shot_id, s.match_id, s.date, s.period, s.minute, s.player_id, s.player, s.x, s.y, "
        "s.xG, s.outcome, s.on_target, s.shot_type AS sb_type, s.play_pattern, s.body_part, "
        "s.assist_player_id, m.league FROM sb_shots s JOIN matches m USING (match_id) "
        f"WHERE m.status='ok' AND m.league IN ({ph})", con, params=leagues)
    apps = pd.read_sql_query(
        "SELECT a.*, m.league, m.date FROM sb_appearances a JOIN matches m USING (match_id) "
        f"WHERE m.status='ok' AND m.league IN ({ph})", con, params=leagues)
    nick = {}
    if con.execute("SELECT 1 FROM sqlite_master WHERE name='sb_names'").fetchone():
        nick = dict(con.execute("SELECT player_id, nickname FROM sb_names WHERE nickname IS NOT NULL"))

    apps["letter"] = [position_letter(p, f) if s else "S"
                      for p, f, s in zip(apps.start_position, apps.start_formation, apps.started)]
    # One name per club: events spell some clubs two ways under one id ("Caen" and
    # "Stade Malherbe Caen"), which would read as a transfer inside the league.
    club = {}
    for tid, nm, _ in con.execute(
            "SELECT id, name, count(*) AS n FROM (SELECT home_id AS id, home AS name FROM matches "
            "UNION ALL SELECT away_id, away FROM matches) GROUP BY id, name ORDER BY n, length(name) DESC"):
        club[tid] = nm
    apps["team"] = apps.team_id.map(club)
    apps = apps.sort_values(["date", "match_id"])
    key = ["league", "player_id"]
    rows = apps.groupby(key).agg(
        full=("player", "last"), Games=("match_id", "nunique"), Time=("minutes", "sum"),
        Squad=("team", lambda t: ",".join(dict.fromkeys(t))),
        Pos=("letter", lambda s: " ".join(sorted(set(s))))).reset_index()

    pen = shots.sb_type == "Penalty"
    goal = shots.outcome == "goal"
    big = shots.xG >= BIG_CHANCE_XG_THRESHOLD
    shots = shots.assign(
        Gls=goal.astype(int), Sh=1, npg=(goal & ~pen).astype(int), npxG=shots.xG.where(~pen, 0.0),
        SoT=shots.on_target, BC=big.astype(int), BC_Goals=(big & goal).astype(int),
        BCM=(big & ~goal).astype(int))
    agg = shots.groupby(key)[["Gls", "Sh", "npg", "SoT", "BC", "BC_Goals", "BCM", "xG", "npxG"]].sum()
    xa = (shots.dropna(subset=["assist_player_id"])
          .assign(player_id=lambda d: d.assist_player_id.astype(int))
          .groupby(key)["xG"].sum().rename("xA"))
    out = rows.join(agg, on=key).join(xa, on=key)
    ints = ["Gls", "Sh", "npg"]
    out[ints] = out[ints].fillna(0).astype(int)
    out[["xG", "npxG", "xA"]] = out[["xG", "npxG", "xA"]].fillna(0.0)
    # data.db has no shot-derived counts for a keeper or for nobody's shots
    blank = (out.Sh == 0) | out.Pos.str.contains("GK")
    out.loc[blank, ["SoT", "BC", "BC_Goals", "BCM"]] = float("nan")

    # "Cheikh N''Doye": some names arrive with a doubled apostrophe
    out["Player"] = [nick.get(p, n).replace("''", "'") for p, n in zip(out.player_id, out.full)]
    out["League"] = out.league
    out["_league_key"] = out.league.map(LEAGUE_KEYS)
    out["_us_id"] = ["sb%d-%s" % (p, k) for p, k in zip(out.player_id, out._league_key)]
    out = out.sort_values(["_league_key", "Sh", "xG", "player_id"],
                          ascending=[True, False, False, True])[PLAYER_COLS].reset_index(drop=True)
    add_derived(out)
    out["_updated_at"] = con.execute("SELECT max(imported_at) FROM matches").fetchone()[0]

    ps = pd.DataFrame({
        "player_id": ["sb%d-%s" % (p, LEAGUE_KEYS[lg]) for p, lg in zip(shots.player_id, shots.league)],
        "shot_id": shots.shot_id,
        "x": shots.x / 120.0,
        "y": 1 - shots.y / 80.0,   # StatsBomb y grows to the attack's right; Understat's to its left
        "xG": shots.xG, "outcome": shots.outcome, "on_target": shots.on_target,
        "minute": shots.minute,
        "situation": [situation(t, p) for t, p in zip(shots.sb_type, shots.play_pattern)],
        "shot_type": shots.body_part.map(BODY),
        "match_id": shots.match_id.astype(str), "date": shots.date})
    unmapped = sorted(set(shots.body_part[ps.shot_type.isna()]))
    if unmapped:
        raise SeasonError(f"unknown body parts: {unmapped}")

    errors = reconcile(con, out, ps, leagues)
    if errors:
        raise SeasonError("; ".join(errors))
    with con:
        out.to_sql("players", con, if_exists="replace", index=False)
        ps.to_sql("player_shots", con, if_exists="replace", index=False)
    return {"leagues": leagues, "notes": notes, "players": out, "shots": ps}


def reconcile(con, players: pd.DataFrame, shots: pd.DataFrame, leagues: list[str]) -> list[str]:
    """Every total must agree with the match list, and every row with its shots."""
    err = []
    for lg in leagues:
        p = players[players.League == lg]
        scored, own, n, n_shots = (
            con.execute("SELECT sum(home_score + away_score) FROM matches WHERE league=? AND status='ok'",
                        (lg,)).fetchone()[0],
            con.execute("SELECT count(*) FROM sb_own_goals JOIN matches USING (match_id) WHERE league=?",
                        (lg,)).fetchone()[0],
            con.execute("SELECT count(*) FROM matches WHERE league=? AND status='ok'", (lg,)).fetchone()[0],
            con.execute("SELECT count(*) FROM sb_shots JOIN matches USING (match_id) WHERE league=?",
                        (lg,)).fetchone()[0])
        if int(p.Gls.sum()) + own != scored:
            err.append(f"{lg}: {int(p.Gls.sum())} goals + {own} own goals != {scored} in final scores")
        if int(p.Sh.sum()) != n_shots:
            err.append(f"{lg}: {int(p.Sh.sum())} player shots != {n_shots} stored")
        red = con.execute("SELECT coalesce(sum(90 - off_min), 0) FROM sb_appearances "
                          "JOIN matches USING (match_id) WHERE league=? AND red_card=1", (lg,)).fetchone()[0]
        # 22 x 90 a match, less sendings-off, plus the 1-minute floor for 90+ subs;
        # a sub replacing him is counted on top, so allow a small band
        want = n * 22 * 90 - red
        if abs(int(p.Time.sum()) - want) > 0.005 * want:
            err.append(f"{lg}: {int(p.Time.sum())} minutes, expected about {want}")
    by = shots.groupby("player_id").agg(Sh=("shot_id", "count"), xG=("xG", "sum"))
    m = players.set_index("_us_id").join(by, rsuffix="_list")
    bad = m[(m.Sh_list.fillna(0) != m.Sh) | ((m.xG_list.fillna(0) - m.xG).abs() > 1e-9)]
    if len(bad):
        err.append(f"{len(bad)} rows disagree with their own shots, e.g. {list(bad.Player[:3])}")
    for c in ("SoT", "Gls", "BC"):
        over = players[players[c].fillna(0) > players.Sh]
        if len(over):
            err.append(f"{c} exceeds shots for {list(over.Player[:3])}")
    dup = players[players.duplicated(["Player", "Squad", "League"], keep=False)]
    if len(dup):
        err.append(f"two players share a name, squad and league: {sorted(set(dup.Player))}")
    return err


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Build the 2015/16 season tables (local use only)")
    ap.add_argument("--db", default=import_statsbomb.DB_PATH)
    ap.add_argument("--boards", action="store_true")
    a = ap.parse_args(argv)
    if not os.path.exists(a.db):
        raise SystemExit(f"no database at {a.db}; run import_statsbomb.py first")
    con = sqlite3.connect(a.db)
    try:
        r = build(con)
    except SeasonError as e:
        print(f"REFUSED, nothing written: {e}")
        return 1
    finally:
        con.close()
    p = r["players"]
    print(f"{len(p)} player-league rows, {len(r['shots'])} shots, {', '.join(r['leagues'])}")
    for n in r["notes"]:
        print(f"note: {n}")
    for lg in r["leagues"]:
        top = p[p.League == lg].nlargest(5, "Gls")
        print(f"{lg:16} top scorers: " + ", ".join(f"{n} {g}" for n, g in zip(top.Player, top.Gls)))
    if a.boards:
        import logging
        logging.disable(logging.CRITICAL)
        import fes_engine
        fes_engine.PERSISTENT_DB = a.db
        store = fes_engine.DataStore()
        for lg in [None] + r["leagues"]:
            df = store.query_players(positions=["F"], leagues=[lg] if lg else None, min_shots=20)
            b = fes_engine.add_rank_and_percentile(fes_engine.calculate_efficiency(df))
            print(f"\n{lg or 'All leagues'}: {len(b)} forwards with more than 20 shots")
            for _, x in b.head(10).iterrows():
                print(f"  {x['Rank']:>3} {x['Finishing Efficiency']:5.2f}  {x['Player']} ({x['Squad']})"
                      f"  {x['Gls']} goals, {x['xG']:.1f} xG, {x['Sh']} shots")
    print("\nData: StatsBomb. Local use only; published analysis must carry the StatsBomb logo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
