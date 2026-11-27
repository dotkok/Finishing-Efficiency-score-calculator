"""
StatsBomb open data: parse one match's events. Pure functions, no I/O.
=====================================================================
parse_match(match, events) returns what FES needs from a match and nothing
else: its shots, who appeared (position, formation, minutes) and its own
goals. The other ~3,400 events in the file are read and dropped.

LICENCE. The StatsBomb Public Data User Agreement forbids providing the data
to third parties (1.2.1) and allows publishing analysis made from it with the
StatsBomb logo (1.4), for non-commercial use (1.2.2). Nothing this module
returns may be written under web/public or committed. See import_statsbomb.py.

Conventions fixed here, so a season built from this data answers the same
questions as an Understat one:

- On target = Goal, Saved, Saved to Post. "Saved Off Target" is StatsBomb's
  label for a keeper stopping a shot that was going wide: not on target.
- Own goals are not shots (StatsBomb already keeps them apart).
- Minutes run on the 0-90 clock: first-half stoppage counts as 45, second-half
  stoppage as 90, as Understat's do.
- A red card ends the player's minutes.
- Position letters come from STARTS only, plus "S" for any substitute
  appearance, which is how Understat builds "F M S". A wide attacker is F in a
  formation whose front line is three (433, 343) and M otherwise (4231, 4141),
  again as Understat labels FWR against AMR.
"""

from __future__ import annotations

import math

SHOT_OUTCOMES = {
    # StatsBomb outcome -> (FES outcome, on target)
    "Goal": ("goal", 1),
    "Saved": ("saved", 1),
    "Saved to Post": ("post", 1),
    "Saved Off Target": ("saved", 0),
    "Off T": ("miss", 0),
    "Wayward": ("miss", 0),
    "Post": ("post", 0),
    "Blocked": ("blocked", 0),
}
PERIOD_CAP = {1: (0, 45), 2: (45, 90)}
FULL_TIME = 90
RED = ("Red Card", "Second Yellow")


class StatsBombFormatError(ValueError):
    """The file does not have the layout this parser was written against."""


def _name(d, *path):
    for k in path:
        if not isinstance(d, dict) or k not in d:
            return None
        d = d[k]
    return d


def clock(period: int, minute: int) -> int:
    """Event minute on the 0-90 clock (stoppage time collapses into 45 / 90)."""
    lo, hi = PERIOD_CAP.get(period, (FULL_TIME, FULL_TIME))
    return max(lo, min(hi, int(minute)))


def position_letter(position: str | None, formation) -> str | None:
    """GK / D / M / F for a starting position, Understat's convention."""
    if not position:
        return None
    if position == "Goalkeeper":
        return "GK"
    if position.endswith("Back"):           # Right Back, Center Back, Wing Back
        return "D"
    if position.endswith("Wing"):           # Right Wing / Left Wing
        # 4231 -> front line 1, 433 -> front line 3
        return "F" if str(formation or "")[-1:] == "3" else "M"
    if "Forward" in position or "Striker" in position:
        return "F"
    if "Midfield" in position:
        return "M"
    raise StatsBombFormatError(f"unknown position {position!r}")


def _shot(e: dict, by_id: dict, match: dict) -> dict:
    s = e.get("shot")
    if not s or "statsbomb_xg" not in s or not e.get("location"):
        raise StatsBombFormatError(f"shot {e.get('id')} lacks location/xG")
    outcome = _name(s, "outcome", "name")
    if outcome not in SHOT_OUTCOMES:
        raise StatsBombFormatError(f"unknown shot outcome {outcome!r}")
    xg = float(s["statsbomb_xg"])
    if not (0 <= xg <= 1) or math.isnan(xg):
        raise StatsBombFormatError(f"shot {e['id']} xG {xg}")
    fes_outcome, on_target = SHOT_OUTCOMES[outcome]
    end = s.get("end_location") or []
    key = by_id.get(s.get("key_pass_id"))
    flag = lambda k: int(bool(s.get(k)))  # noqa: E731
    return {
        "shot_id": e["id"],
        "match_id": match["match_id"],
        "date": match["date"],
        "period": e["period"],
        "minute": e["minute"],
        "second": e["second"],
        "team_id": e["team"]["id"],
        "team": e["team"]["name"],
        "player_id": e["player"]["id"],
        "player": e["player"]["name"],
        "position": _name(e, "position", "name"),
        "play_pattern": _name(e, "play_pattern", "name"),
        "x": float(e["location"][0]),           # 120 x 80 yards, attacking x = 120
        "y": float(e["location"][1]),
        "end_x": float(end[0]) if len(end) > 0 else None,
        "end_y": float(end[1]) if len(end) > 1 else None,
        "end_z": float(end[2]) if len(end) > 2 else None,
        "xG": xg,
        "sb_outcome": outcome,
        "outcome": fes_outcome,
        "on_target": on_target,
        "shot_type": _name(s, "type", "name"),
        "body_part": _name(s, "body_part", "name"),
        "technique": _name(s, "technique", "name"),
        "first_time": flag("first_time"),
        "one_on_one": flag("one_on_one"),
        "open_goal": flag("open_goal"),
        "deflected": flag("deflected"),
        "under_pressure": int(bool(e.get("under_pressure"))),
        "assist_player_id": _name(key, "player", "id"),
        "assist_player": _name(key, "player", "name"),
    }


def _appearances(match: dict, events: list[dict]) -> list[dict]:
    app: dict[int, dict] = {}

    def add(team, pid, name, **kw):
        app[pid] = dict(match_id=match["match_id"], team_id=team["id"], team=team["name"],
                        player_id=pid, player=name, started=0, start_position=None,
                        start_formation=None, sub_position=None, on_min=0, off_min=None,
                        red_card=0, **kw)
        return app[pid]

    for e in events:
        t = e["type"]["name"]
        if t == "Starting XI":
            lineup = e["tactics"]["lineup"]
            if len(lineup) != 11:
                raise StatsBombFormatError(f"{e['team']['name']}: {len(lineup)} starters")
            for p in lineup:
                a = add(e["team"], p["player"]["id"], p["player"]["name"])
                a.update(started=1, start_position=p["position"]["name"],
                         start_formation=str(e["tactics"]["formation"]))
        elif t == "Substitution":
            m = clock(e["period"], e["minute"])
            off = app.get(e["player"]["id"])
            if off is None:
                raise StatsBombFormatError(f"{e['player']['name']} substituted without appearing")
            off["off_min"] = m
            r = e["substitution"]["replacement"]
            if r["id"] in app:
                raise StatsBombFormatError(f"{r['name']} came on twice")
            a = add(e["team"], r["id"], r["name"])
            a.update(on_min=m, sub_position=_name(e, "position", "name"))
        else:
            card = _name(e, "foul_committed", "card", "name") or _name(e, "bad_behaviour", "card", "name")
            if card in RED and e.get("player", {}).get("id") in app:
                a = app[e["player"]["id"]]
                a["red_card"] = 1
                # carded on the bench after coming off: minutes already ended
                if a["off_min"] is None:
                    a["off_min"] = clock(e["period"], e["minute"])

    for a in app.values():
        off = FULL_TIME if a["off_min"] is None else a["off_min"]
        a["off_min"] = off
        # an appearance is at least a minute (on at 90+ still played)
        a["minutes"] = max(1, off - a["on_min"])
    return list(app.values())


def parse_match(match: dict, events: list[dict]) -> dict:
    """match: {match_id, date, home_id, away_id, home_score, away_score}."""
    by_id = {e["id"]: e for e in events}
    # `index` is the file's own order; a Substitution must be read after the XI
    events = sorted(events, key=lambda e: e["index"])

    shots = [_shot(e, by_id, match) for e in events
             if e["type"]["name"] == "Shot" and e["period"] <= 4]  # 5 = shootout
    own = [{"match_id": match["match_id"], "team_id": e["team"]["id"], "team": e["team"]["name"],
            "period": e["period"], "minute": e["minute"]}
           for e in events if e["type"]["name"] == "Own Goal For"]
    apps = _appearances(match, events)

    def goals(team_id):
        return (sum(1 for s in shots if s["team_id"] == team_id and s["outcome"] == "goal")
                + sum(1 for o in own if o["team_id"] == team_id))

    problems = []
    for side in ("home", "away"):
        got, want = goals(match[f"{side}_id"]), match[f"{side}_score"]
        if got != want:
            problems.append(f"{side} goals from events {got}, final score {want}")
    starters = [a for a in apps if a["started"]]
    if len(starters) != 22:
        problems.append(f"{len(starters)} starters")
    known = {a["player_id"] for a in apps}
    ghosts = sorted({s["player"] for s in shots if s["player_id"] not in known})
    if ghosts:
        problems.append(f"shots by players who never appeared: {ghosts}")
    return {"shots": shots, "appearances": apps, "own_goals": own, "problems": problems}
