"""
StatsBomb 2015/16 -> league-level shot analysis for the public app.
====================================================================
    python export_statsbomb_leagues.py     # writes web/public/data/sb-2015-16-leagues.json

User, 2026-12-07: "for the statsbomb implementation, i think it can have more
informative data visualisations than what is currently implemented" (plan
§5.000 item 20).

What this publishes is ANALYSIS, never the data (StatsBomb Public Data User
Agreement 1.2.1 forbids passing the data on; 1.4 allows published analysis
with the logo; 1.2.2 non-commercial). The boundary, which the export enforces
and tests/test_statsbomb_leagues.py checks:
  * league totals only: no row names a player, a team or a match;
  * every published count, rate or xG sum describes at least MIN_SHOTS (25)
    shots: a zone, category or goal-mouth cell with fewer is folded into
    "Other" or dropped, so no single shot can be read back out;
  * no coordinates leave: zones are 6.8 m x 5 m cells, the goal mouth a 3 x 3
    grid.

The same schema is written for 2025/26 from the Understat shot files by
web/scripts/league-zones.ts, so the app draws both seasons with one renderer.
Shared rules: zones cover the last 35 m, non-penalty shots; across the pitch
runs from the attacker's left (StatsBomb y / 80; Understat 1 - Y); a big
chance is xG >= 0.35 (S5). The Bundesliga is left out, as on the boards: the
release holds only Leverkusen's 34 matches.
"""

from __future__ import annotations

import json
import math
import os
import sqlite3
import sys
from collections import defaultdict

import import_statsbomb

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE_DIR, "web", "public", "data", "sb-2015-16-leagues.json")
MIN_SHOTS = 25
LEAGUES = ["La Liga", "Ligue 1", "Premier League", "Serie A"]
COLS, ROWS, ACROSS, ALONG = 10, 7, 6.8, 5.0
MOUTH = 3
BIG = 0.35

SITUATION = ["Open play", "Direct free kick", "Penalty", "Other"]
BODY = ["Right foot", "Left foot", "Head", "Other"]
DISTANCE = ["Under 6 m", "6-12 m", "12-18 m", "18-25 m", "25 m and over"]
PATTERN = {"Regular Play": "Regular play", "From Counter": "Counter-attack", "From Corner": "From a corner",
           "From Free Kick": "From a free kick", "From Throw In": "From a throw-in", "From Goal Kick": "From a goal kick",
           "From Keeper": "From the keeper", "From Kick Off": "From a kick-off", "Other": "Other"}
TECHNIQUE = {"Normal": "Normal", "Half Volley": "Half volley", "Volley": "Volley", "Lob": "Lob",
             "Overhead Kick": "Overhead kick", "Backheel": "Backheel", "Diving Header": "Diving header"}


def situation(s: dict) -> str:
    if s["shot_type"] == "Penalty":
        return "Penalty"
    if s["shot_type"] == "Free Kick":
        return "Direct free kick"
    if s["shot_type"] == "Corner":
        return "Other"
    # StatsBomb's play pattern names how the MOVE began, not the shot (a shot
    # 20 passes after a throw-in is "From Throw In"), so it is its own
    # breakdown ("How the move began") and not Understat's situation
    return "Open play"


def body(s: dict) -> str:
    return {"Right Foot": "Right foot", "Left Foot": "Left foot", "Head": "Head"}.get(s["body_part"], "Other")


def metres(s: dict) -> tuple[float, float]:
    """(across from the attacker's left, distance from the goal line), metres."""
    return s["y"] / 80 * 68, max(0.0, (120 - s["x"]) / 120 * 105)


def distance_bin(s: dict) -> str:
    a, d = metres(s)
    dist = math.hypot(a - 34, d)
    return DISTANCE[0 if dist < 6 else 1 if dist < 12 else 2 if dist < 18 else 3 if dist < 25 else 4]


class Acc:
    __slots__ = ("shots", "goals", "xg")

    def __init__(self) -> None:
        self.shots, self.goals, self.xg = 0, 0, 0.0

    def add(self, s: dict) -> None:
        self.shots += 1
        self.goals += s["outcome"] == "goal"
        self.xg += s["xG"] or 0.0

    def row(self, label: str) -> list:
        return [label, self.shots, self.goals, round(self.xg, 2)]


def dimension(shots: list[dict], key, order: list[str] | None, dim_id: str, label: str) -> dict | None:
    """One breakdown; categories under MIN_SHOTS fold into "Other", which is dropped if still small."""
    acc: dict[str, Acc] = defaultdict(Acc)
    for s in shots:
        acc[key(s)].add(s)
    names = order or sorted(acc, key=lambda k: -acc[k].shots)
    rows, other = [], Acc()
    for n in names:
        a = acc.get(n)
        if not a or not a.shots:
            continue
        if a.shots >= MIN_SHOTS and n != "Other":
            rows.append(a.row(n))
        else:
            other.shots += a.shots
            other.goals += a.goals
            other.xg += a.xg
    if other.shots >= MIN_SHOTS:
        rows.append(other.row("Other"))
    return {"id": dim_id, "label": label, "rows": rows} if len(rows) > 1 else None


def aggregate(shots: list[dict], matches: int) -> dict:
    np_shots = [s for s in shots if s["shot_type"] != "Penalty"]
    pens = [s for s in shots if s["shot_type"] == "Penalty"]
    big = [s for s in shots if (s["xG"] or 0) >= BIG]
    zones: dict[tuple[int, int], Acc] = defaultdict(Acc)
    far = Acc()
    for s in np_shots:
        a, d = metres(s)
        if d >= ROWS * ALONG:
            far.add(s)
            continue
        zones[(min(COLS - 1, max(0, int(a // ACROSS))), int(d // ALONG))].add(s)
    mouth: dict[tuple[int, int], Acc] = defaultdict(Acc)
    for s in shots:
        if not s["on_target"] or s["end_y"] is None or s["end_z"] is None:
            continue
        c = min(MOUTH - 1, max(0, int((s["end_y"] - 36) / (8 / MOUTH))))
        r = min(MOUTH - 1, max(0, int(s["end_z"] / (2.67 / MOUTH))))
        mouth[(c, MOUTH - 1 - r)].add(s)  # row 0 = top of the goal
    dims = [
        dimension(shots, situation, SITUATION, "situation", "Situation"),
        dimension(shots, body, BODY, "body", "Body part"),
        dimension(np_shots, distance_bin, DISTANCE, "distance", "Distance (non-penalty)"),
        dimension(np_shots, lambda s: PATTERN.get(s["play_pattern"], "Other"), None, "pattern", "How the move began"),
        dimension(np_shots, lambda s: "Under pressure" if s["under_pressure"] else "Not under pressure", None,
                  "pressure", "Pressure (non-penalty)"),
        dimension(np_shots, lambda s: "First time" if s["first_time"] else "After a touch", None,
                  "firsttime", "First time (non-penalty)"),
        dimension(np_shots, lambda s: "One-on-one" if s["one_on_one"] else "Not one-on-one", None,
                  "oneonone", "One-on-one (non-penalty)"),
        dimension(np_shots, lambda s: TECHNIQUE.get(s["technique"], "Other"), None, "technique", "Technique (non-penalty)"),
    ]
    tot = lambda xs: [len(xs), sum(s["outcome"] == "goal" for s in xs), round(sum(s["xG"] or 0 for s in xs), 2)]
    return {
        "matches": matches,
        "all": tot(shots),
        "nonPenalty": tot(np_shots),
        "penalties": tot(pens) if len(pens) >= MIN_SHOTS else None,
        "bigChances": tot(big) if len(big) >= MIN_SHOTS else None,
        "headers": tot([s for s in shots if s["body_part"] == "Head"]),
        "zones": [[c, r, a.shots, a.goals, round(a.xg, 2)] for (c, r), a in sorted(zones.items()) if a.shots >= MIN_SHOTS],
        "far": [far.shots, far.goals, round(far.xg, 2)] if far.shots >= MIN_SHOTS else None,
        "mouth": [[c, r, a.shots, a.goals] for (c, r), a in sorted(mouth.items()) if a.shots >= MIN_SHOTS],
        "by": [d for d in dims if d],
    }


def build(db_path: str = import_statsbomb.DB_PATH) -> dict:
    con = sqlite3.connect(db_path)
    con.row_factory = sqlite3.Row
    q = ("SELECT m.league, s.match_id, s.x, s.y, s.end_y, s.end_z, s.xG, s.outcome, s.on_target, s.shot_type, "
         "s.play_pattern, s.body_part, s.technique, s.first_time, s.one_on_one, s.under_pressure "
         "FROM sb_shots s JOIN matches m USING (match_id) WHERE m.status = 'ok'")
    by_league: dict[str, list[dict]] = defaultdict(list)
    for r in con.execute(q):
        if r["league"] in LEAGUES:
            by_league[r["league"]].append(dict(r))
    matches = dict(con.execute("SELECT league, COUNT(*) FROM matches WHERE status = 'ok' GROUP BY league").fetchall())
    con.close()
    agg = {lg: aggregate(by_league[lg], matches.get(lg, 0)) for lg in LEAGUES}
    agg["all"] = aggregate([s for lg in LEAGUES for s in by_league[lg]], sum(matches.get(lg, 0) for lg in LEAGUES))
    return agg


def main() -> int:
    if not os.path.exists(import_statsbomb.DB_PATH):
        print(f"no StatsBomb database at {import_statsbomb.DB_PATH}; run import_statsbomb.py first")
        return 1
    agg = build()
    doc = {
        "schema": 1,
        "season": "2015",
        "seasonLabel": "2015/16",
        "source": "StatsBomb",
        "credit": "Data: StatsBomb (open data). Analysis by Dotkok.",
        "logo": "brand/statsbomb-logo-640.png",
        "licence": "League-level analysis only: every figure covers at least 25 shots and none names a player, "
                   "team or match (StatsBomb Public Data User Agreement 1.2.1, 1.4).",
        "minShots": MIN_SHOTS,
        "bigChanceXg": BIG,
        "grid": {"cols": COLS, "rows": ROWS, "across": ACROSS, "along": ALONG},
        "mouthGrid": MOUTH,
        "leagues": LEAGUES,
        "agg": agg,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
    a = agg["all"]
    print(f"wrote {OUT}: {a['all'][0]} shots, {a['all'][1]} goals over {a['matches']} matches, "
          f"{len(a['zones'])} zones, {len(a['mouth'])} goal-mouth cells, {len(a['by'])} breakdowns")
    return 0


if __name__ == "__main__":
    sys.exit(main())
