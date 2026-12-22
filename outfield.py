"""
Inchstone's scores: seven for every outfield player, by position.
=================================================================
The next life of FES (Portfolio/docs/fes-next-plan.md, Round 1). FES scores
the last touch; this scores the rest of the pitch too, in the same way FES
does: inside a player's own position, 5 an average one.

    python update_outfield.py          # read the match details, score, check, save

What it reads (all git-ignored; plan section 9.11 and Bzzoiro's licence s.4):
  data/bzzoiro/bzzoiro.db   the season fetch_bzzoiro.py keeps: team season
                            tables, profiles, shotmaps, average positions
  data/bzzoiro/matches.db   per match: what happened (`inc`) and each
                            player's numbers (`mp`), read by update_outfield.py

What it writes, beside the season's FES files in web/public/data/2026/:
  outfield.json   the four positions, their weights, and a row a player
  matches.json    every match a player played, scored against every match
                  played in that position; and what each side's chances
                  came to in every match (see `meetings`)
  goals.json      how many goals, who has a file of moves, and the few moves About plays
  goals/<id>.json every move to a goal that player touched the ball in
  scores.json     the score as each goal went in (see `scorelines`)
  few.json        the season of everyone under 450 minutes, scored against the
                  players above and never among them (see `few`)

How a score is made (plan section 3):
  1. Each player gets a position: the one the feed lists (centre-back,
     full-back, midfielder, forward), or, where it lists only "defender",
     "midfielder" or "forward", the one where they play says.
  2. Each measure is a percentile inside the position. Totals are per 90
     minutes, defensive ones adjusted for how much of the ball the team had.
  3. Each percentile is pulled toward the middle by how steady that measure
     proved when a player's odd and even matches were scored apart
     (outfield-steadiness.json) and by how few minutes are behind it.
  4. Measures add up to seven scores; the position's weights add the seven up
     to the overall. A score with nothing behind it counts as average.

Only finished numbers leave this file: no raw feed rows are published.
"""

from __future__ import annotations

import json
import os
import sqlite3
from collections import defaultdict

import numpy as np
import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(BASE_DIR, "data", "bzzoiro", "bzzoiro.db")
MATCHES = os.path.join(BASE_DIR, "data", "bzzoiro", "matches.db")
STEADY = os.path.join(BASE_DIR, "outfield-steadiness.json")
OUT = os.path.join(BASE_DIR, "web", "public", "data", "2026")

MIN_MINUTES = 450       # a season's scores start at five full matches
MATCH_MINUTES = 20      # and one match counts from 20 minutes

ROLES = ["CB", "FB", "CM", "FW"]
ROLE_NAMES = {"CB": ("Centre-backs", "centre-backs", "A centre-back’s"),
              "FB": ("Full-backs", "full-backs", "A full-back’s"),
              "CM": ("Midfielders", "midfielders", "A midfielder’s"),
              "FW": ("Forwards", "forwards", "A forward’s")}

# The seven scores, and the team's xG difference with the player on, which was
# tested as an eighth: about 85% of it is the team, so it is shown and
# counts for nothing (TEA).
SCORES = ["REC", "DUE", "PAS", "PRO", "DRI", "CHA", "FIN", "TEA"]
PARTS = {
    "REC": {"rec": .30, "tk": .25, "int": .25, "clr": .10, "blk": .10},     # ball-winning
    "DUE": {"tack": .35, "gwin": .30, "aer": .10, "awin": .25},             # duels
    "PAS": {"comp": .35, "opp": .20, "longv": .20, "crossv": .10, "oppv": .15},
    "PRO": {"pca": .35, "kp": .25, "xa": .25, "a": .15},                    # creating
    "DRI": {"DW": .40, "DE": .20, "DA": .15, "BR": .25},                    # dribbling
    "CHA": {"npx": .60, "nsh": .20, "big": .20},                            # chances, penalties left out
    "FIN": {"fes": 1.0},                                                    # FES itself
    "TEA": {"xgd": 1.0},
}
MEASURES = [p for v in PARTS.values() for p in v]

# The weights. Centre-backs, full-backs and midfielders keep the user's CIS
# presets (2026-12-10: "I would retain these original presets for now"),
# shared with dribbling and finishing as below. Forwards were set by the user
# the same day: finishing counts most, then the chances they get.
_CIS = {"CB": {"PAS": .20, "PRO": .15, "DUE": .30, "REC": .25, "TEA": .10},
        "FB": {"PAS": .20, "PRO": .15, "DUE": .30, "REC": .25, "TEA": .10},
        "CM": {"PAS": .25, "PRO": .25, "DUE": .15, "REC": .20, "TEA": .15}}
_MIX = {"CB": (1, 0, 0), "FB": (.85, .15, 0), "CM": (.85, .10, .05)}     # (CIS, dribbling, finishing)
WEIGHTS = {r: {**{k: v * _MIX[r][0] for k, v in _CIS[r].items()}, "DRI": _MIX[r][1], "FIN": _MIX[r][2]}
           for r in _CIS}
WEIGHTS["FW"] = {"REC": .03, "DUE": .04, "PAS": .05, "PRO": .10, "DRI": .18, "CHA": .25, "FIN": .35, "TEA": 0}

# The few the feed lists wrongly, put right by hand (2026-12-10).
BY_HAND = {("Raphinha", "FC Barcelona"): "FW", ("L. Rioja", "Valencia"): "FW",
           ("F. Dimarco", "Inter"): "FB", ("E. Lulli", "AS Roma"): "FB", ("J. Beste", "SC Freiburg"): "FB",
           ("R. Obermair", "SC Paderborn 07"): "FB", ("D. Svensson", "Borussia Dortmund"): "FB",
           ("P. Foden", "Manchester City"): "CM", ("A. Diouf", "Inter"): "CM"}
GENERIC = {"DEF", "MID", "FWD", None}


# ── reading the caches ─────────────────────────────────────────────────────

def _ro(path: str) -> sqlite3.Connection:
    if not os.path.exists(path):
        raise FileNotFoundError(f"{path} is missing: run fetch_bzzoiro.py and update_outfield.py first")
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


class Season:
    """Everything the scores are made from, read once."""

    def __init__(self, cache: str = CACHE, matches: str = MATCHES):
        m = _ro(cache)
        self.known = {}
        for (b,) in m.execute("select body from bz_raw where kind in ('squad','player')"):
            d = json.loads(b)
            for r in (d if isinstance(d, list) else [d]):
                self.known.setdefault(r["id"], r)
        self.teams, self.events = {}, {}
        for k, b in m.execute("select key,body from bz_raw where kind='events'"):
            for e in json.loads(b):
                self.events[e["id"]] = (k, e)
                self.teams[e["home_team_id"]] = e["home_team"]
                self.teams[e["away_team_id"]] = e["away_team"]
        self.stats = {int(k): json.loads(b) for k, b in m.execute("select key,body from bz_raw where kind='stats'")}
        self.team_stats = [(k, json.loads(b)) for k, b in m.execute("select key,body from bz_raw where kind='team_stats'")]
        self.board = pd.read_sql("select * from players", m)       # the FES season table
        m.close()
        c = _ro(matches)
        self.inc = {int(k): json.loads(b)["incidents"] for k, b in c.execute("select key,body from bz_raw where kind='inc'")}
        self.mp = {int(k): json.loads(b) for k, b in c.execute("select key,body from bz_raw where kind='mp'")}
        c.close()
        self.copies = self.one_of_each()

    def one_of_each(self) -> list:
        """Keep one entry a fixture, and say what was left out: [(kept, left out)].

        A league's clubs meet once at each ground, but the feed can list the
        match twice under two ids (first seen 2026-12-22), and both would then
        count. The one people played in stays; of two that were both played, as
        when a match is stopped and played again, the later. Nothing is chosen
        until the details of both have been read.
        """
        fixtures, out = defaultdict(list), []
        for i, (lg, e) in self.events.items():
            fixtures[(lg, e["home_team"], e["away_team"])].append(i)
        for same in fixtures.values():
            if len(same) < 2 or any(i not in self.inc or i not in self.mp for i in same):
                continue
            keep = max(same, key=lambda i: (bool(self.mp[i]), bool((self.stats.get(i) or {}).get("shotmap")),
                                            self.events[i][1]["event_date"], i))
            for i in same:
                if i != keep:
                    out.append((self.events[keep][1], self.events[i][1]))
                    for kept in (self.events, self.inc, self.mp, self.stats):
                        kept.pop(i, None)
        return out

    def missing(self) -> list:
        """League matches whose details have not been read yet."""
        return sorted(i for i in self.events if i not in self.inc or i not in self.mp)


def season_table(s: Season) -> pd.DataFrame:
    """A row a player-team-league: the feed's season totals, with position, possession and where they play."""
    poss, spots = defaultdict(list), defaultdict(list)
    for k, d in s.stats.items():
        e = s.events.get(k)
        if not e:
            continue
        for side in ("home", "away"):
            p = ((d.get("stats") or {}).get(side) or {}).get("ball_possession")
            if p:
                poss[e[1][side + "_team_id"]].append(p)
            for a in ((d.get("average_positions") or {}).get(side) or []):
                spots[a["player_id"]].append((a["n"], a["x"], a["y"]))
    rows = []
    for k, body in s.team_stats:
        lg, tid = k.split(":")
        tid = int(tid)
        for r in body:
            r = dict(r)
            p = r.pop("player")
            kn = s.known.get(p["id"], {})
            r.update(pid=p["id"], name=p["short_name"] or p["name"], full=p["name"], team=s.teams.get(tid, str(tid)),
                     tid=tid, lg=lg, pos=kn.get("position"), spec=kn.get("specific_position"),
                     poss=np.mean(poss[tid]) if poss[tid] else np.nan)
            a = spots.get(p["id"])
            if a:
                w = np.array(a, float)
                r["ax"] = np.average(w[:, 1], weights=w[:, 0])
                r["ay"] = np.average(w[:, 2], weights=w[:, 0])
                r["wide"] = np.average(abs(w[:, 2] - 50), weights=w[:, 0])
            rows.append(r)
    return pd.DataFrame(rows)


# ── positions ─────────────────────────────────────────────────────────────

def listed(r) -> str | None:
    """The position the feed's own listing settles, or None where only where they play can."""
    if (r.name, r.team) in BY_HAND:
        return BY_HAND[(r.name, r.team)]
    s, det, far = r.spec, r.det, r.wide >= 23 and r.ax >= 58
    if s == "CB":
        return None if r.wide >= 30 else "CB"
    if s in ("LB", "RB"):
        return "FB"
    if s in ("LM", "RM"):
        if r.pos == "D" or any(x in det for x in ("LB", "RB", "CB")):
            return "FB"
        if any(x in det for x in ("LW", "RW")):
            return "CM" if r.wide < 20 and r.ax < 62 else "FW" if r.ax >= 54 else None
        return None
    if s in ("CM", "DM"):
        return None if r.wide >= 28 or (r.ax >= 63 and r.wide >= 22) else "CM"
    if s == "AM":
        return "CM" if "CM" in det and r.pos == "F" else "FW" if r.pos == "F" else None if far else "CM"
    if s in ("LW", "RW", "ST", "FWD"):
        return "FW"
    return None


def positions(df: pd.DataFrame, known: dict, minutes: int = MIN_MINUTES) -> pd.DataFrame:
    """Everyone with enough minutes, each with one position. Where the listing
    does not settle it, a forest of decision trees trained on the players it
    does settle reads it from where they play and what they do; a listed
    defender stays a defender and a listed forward a forward."""
    d = _listings(df[(df.minutes >= minutes) & df.ax.notna() & df.pos.isin(list("DMF"))], known)
    return _settle(d, _forest(d)).sort_values("minutes").drop_duplicates("pid", keep="last").reset_index(drop=True)


def _listings(d: pd.DataFrame, known: dict) -> pd.DataFrame:
    d = d.copy()
    d["det"] = [known.get(p, {}).get("positions_detailed") or [] for p in d.pid]
    d["role"] = [listed(r) for r in d.itertuples()]
    d["guess"] = d.role.isna()
    return d


def _traits(d: pd.DataFrame):
    n = d.minutes / 90
    return pd.DataFrame(dict(ax=d.ax, wide=d.wide, sh=d.total_shots / n, clr=d.total_clearance / n, crs=d.total_cross / n,
                             D=d.pos.eq("D"), F=d.pos.eq("F"))).values


def _forest(d: pd.DataFrame):
    from sklearn.ensemble import RandomForestClassifier
    k = (~d.guess & d.spec.isin(["CB", "LB", "RB", "CM", "DM", "AM", "LW", "RW", "ST"])).values
    return RandomForestClassifier(400, min_samples_leaf=3, random_state=0).fit(_traits(d)[k], d.role[k].astype(str))


def _settle(d: pd.DataFrame, rf) -> pd.DataFrame:
    P = pd.DataFrame(rf.predict_proba(_traits(d)), columns=rf.classes_, index=d.index)
    ok = {"D": ["CB", "FB"], "M": ["FB", "CM", "FW"], "F": ["FW"]}
    d["role"] = [r.role if not r.guess else P.loc[r.Index, ok[r.pos]].idxmax() for r in d.itertuples()]
    d["sure"] = [1 if not r.guess else P.loc[r.Index, ok[r.pos]].max() for r in d.itertuples()]
    return d


def few_positions(df: pd.DataFrame, known: dict, scored: set, minutes: int = MIN_MINUTES) -> pd.DataFrame:
    """Everyone who has played and is not scored, each with one position, read by
    the same rules and the same forest as the scored. Where the feed has no
    average spot for them either, the listing is all there is: the commonest
    position under it stands, marked as worked out."""
    rf = _forest(_listings(df[(df.minutes >= minutes) & df.ax.notna() & df.pos.isin(list("DMF"))], known))
    d = df[(df.minutes > 0) & df.pos.isin(list("DMF")) & ~df.pid.isin(scored)]
    d = _listings(d.sort_values("minutes").drop_duplicates("pid", keep="last"), known).reset_index(drop=True)
    seen = d.ax.notna()
    got = _settle(d[seen].copy(), rf)
    d["sure"] = np.nan
    d.loc[seen, "role"], d.loc[seen, "sure"] = got.role, got.sure
    d["role"] = d.role.fillna(d.pos.map({"D": "CB", "M": "CM", "F": "FW"}))
    return d


# ── match by match ────────────────────────────────────────────────────────

def _red(x: dict) -> bool:
    return x["type"] == "card" and "red" in str(x.get("card_type") or x.get("card") or x.get("color") or "").lower()


def shots_of(s: Season, i) -> list:
    """A match's shots, shoot-outs and own goals left out.

    The feed lists an own goal among the shots of the side it counted for,
    under the name of whoever put it in, with an xG of about a half (all 63 of
    them, 2026-12-22). It is no chance either of them made: the feed's own
    totals for the player leave it out, all 63 times.
    """
    shots = [x for x in ((s.stats.get(i) or {}).get("shotmap") or []) if x.get("sit") != "shootout"]
    for q in s.inc.get(i, ()):
        if q["type"] == "goal" and q.get("goal_type") == "ownGoal":
            its = [x for x in shots if x.get("type") == "goal" and x.get("player_id") == q.get("player_id")
                   and bool(x.get("home")) == bool(q["is_home"])]
            if its:
                shots.remove(min(its, key=lambda x: abs((x.get("min") or 0) - q["minute"])))
    return shots


def match_rows(s: Season) -> pd.DataFrame:
    """A row a player-match: their counters, and the xG and goals for and against while they were on."""
    rows = []
    for i in s.mp:
        if i not in s.inc or i not in s.events:
            continue
        e = s.events[i][1]
        on, off = {}, {}
        for x in s.inc[i]:
            mn = x.get("minute") or 0
            if x["type"] == "substitution":
                on[x.get("player_in_id")] = mn
                off[x.get("player_out_id")] = mn
            if _red(x) and x.get("player_id"):
                off.setdefault(x["player_id"], mn)
        st = s.stats.get(i) or {}
        sh = shots_of(s, i)
        side = {h: ((st.get("stats") or {}).get(h) or {}).get("ball_possession") for h in ("home", "away")}
        for r in s.mp[i]:
            home = r["team_id"] == e["home_team_id"]
            a, b = on.get(r["player_id"], 0), off.get(r["player_id"], 200)
            f = ag = gf = ga = F = A = 0
            for x in sh:
                t, xg, mine = x["min"], x.get("xg") or 0, x["home"] == home
                if mine:
                    F += xg
                else:
                    A += xg
                if (a < t <= b) if a else t <= b:
                    if mine:
                        f += xg
                    else:
                        ag += xg
            for x in s.inc[i]:
                if x["type"] == "goal" and ((a < x["minute"] <= b) if a else x["minute"] <= b):
                    if x["is_home"] == home:
                        gf += 1
                    else:
                        ga += 1
            rows.append(dict(r, ev=i, when=e["event_date"], f=f, ag=ag, F=F, A=A, gf=gf, ga=ga,
                             p=side["home" if home else "away"] or 50))
    M = pd.DataFrame(rows).fillna(0).sort_values("when")
    M["n"] = M.groupby("player_id").cumcount()
    return M


def chances(s: Season) -> pd.DataFrame:
    """Each player's shots in each match, penalties, shoot-outs and own goals left out:
    what they were worth, how many, and how many clear ones (xG 0.35 or more)."""
    rows = [dict(ev=e, player_id=x["player_id"], npx=x.get("xg") or 0, nsh=1, big=int((x.get("xg") or 0) >= .35))
            for e in s.stats for x in shots_of(s, e)
            if x.get("sit") != "penalty" and x.get("player_id")]
    return pd.DataFrame(rows, columns=["ev", "player_id", "npx", "nsh", "big"]).groupby(["ev", "player_id"])[["npx", "nsh", "big"]].sum()


def meetings(s: Season, at: dict) -> list:
    """Every league match once, oldest first: what each side made of it.

    [month-day, home club, away club, then home and away each: xG, shots, goals],
    a club by its place in `at`. Penalties count, as they do in a player's xG.
    Own goals do not (see `shots_of`), and stay in the goals, which are the
    score. A match without a shot map has the score alone.
    """
    out = []
    for i, (_, e) in s.events.items():
        shots = shots_of(s, i)
        side = lambda h: [x.get("xg") or 0 for x in shots if bool(x.get("home")) == h]   # noqa: E731
        made = [[round(sum(v), 2), len(v)] if shots else [None, None] for v in (side(True), side(False))]
        out.append((e["event_date"], [e["event_date"][5:10], at[e["home_team"]], at[e["away_team"]],
                                      *made[0], e.get("home_score"), *made[1], e.get("away_score")]))
    return [r for _, r in sorted(out, key=lambda x: (x[0], x[1][1]))]


def fes_scores(board: pd.DataFrame, floor: int = 10) -> pd.Series:
    """FES itself, as the FES board scores it: outfield players with more than ten shots."""
    import fes_engine
    d = board[(board.Sh > floor) & board.Pos.str.contains("F|M|D")].copy()
    d["uid"] = d["_us_id"]
    return fes_engine.calculate_efficiency(d).set_index("uid")["Finishing Efficiency"]


# ── the scores ────────────────────────────────────────────────────────────

def pct(s: pd.Series, R: pd.Series) -> pd.Series:
    """Percentile inside the position, 0 to 1, the middle of a tie."""
    return s.groupby(R).rank(pct=True) - 0.5 / s.groupby(R).transform("count")


def place(s: pd.Series, R: pd.Series, of: pd.Series, Rof: pd.Series) -> pd.Series:
    """Where a value would fall among the scored players of the position, who are not moved by it."""
    out = pd.Series(np.nan, index=s.index)
    for r in R.unique():
        field, k = np.sort(of[Rof == r].dropna().values), (R == r) & s.notna()
        if len(field) and k.any():
            out[k] = (np.searchsorted(field, s[k].values, "left") + np.searchsorted(field, s[k].values, "right")) / 2 / len(field)
    return out


def shrunk_rate(num, den, R, k, rate=None):
    """A success rate with k tries at the position's own rate added: a few tries cannot reach the ends.
    `rate` is the position's rate when someone else's season sets it."""
    base = R.map(num.groupby(R).sum() / den.groupby(R).sum() if rate is None else rate)
    return (num + k * base) / (den + k)


def measures(d: pd.DataFrame, IM=None, FES=None, ref: pd.DataFrame | None = None) -> pd.DataFrame:
    """Each measure, raw, a row a player. `ref` holds the scored players when `d` does not:
    the position's own rates, and what a mix of passes should complete, are then theirs."""
    R, n = d.role, d.minutes / 90
    g = d if ref is None else ref

    def rate(won, tried, k):
        return shrunk_rate(won(d), tried(d), R, k, won(g).groupby(g.role).sum() / tried(g).groupby(g.role).sum())

    o = pd.DataFrame(index=d.index)
    adj = 50 / (100 - d.poss.fillna(50))     # a team that has the ball less has more of it to win back
    for k, c in (("rec", "ball_recovery"), ("tk", "total_tackle"), ("int", "interception"),
                 ("clr", "total_clearance"), ("blk", "outfielder_block")):
        o[k] = d[c] * adj / n
    o["tack"] = rate(lambda x: x.total_tackle, lambda x: x.total_tackle + x.challenge_lost, 10)
    o["gwin"] = (d.total_tackle - d.challenge_lost) * adj / n
    o["aer"] = rate(lambda x: x.aerial_won, lambda x: x.aerial_won + x.aerial_lost, 12)
    o["awin"] = d.aerial_won / n
    # completion above what the player's mix of passes and the team's possession predict
    def passes(x):
        t = x.total_pass.clip(lower=1)
        return np.column_stack([np.ones(len(x)), x.total_opposition_half_passes / t, x.total_long_balls / t,
                                x.poss.fillna(50) / 50]), x.accurate_pass / t, t.values
    (X, y, _), (Xg, yg, tg), ex = passes(d), passes(g), pd.Series(0.0, index=d.index)
    for r in ROLES:
        k, kg = (R == r).values, (g.role == r).values
        if kg.sum() > 10:
            b, *_ = np.linalg.lstsq(Xg[kg] * np.sqrt(tg[kg])[:, None], yg.values[kg] * np.sqrt(tg[kg]), rcond=None)
            ex[k] = X[k] @ b
    o["comp"] = y - ex
    o["opp"] = rate(lambda x: x.accurate_opposition_half_passes, lambda x: x.total_opposition_half_passes, 40)
    o["longv"], o["crossv"], o["oppv"] = d.accurate_long_balls / n, d.accurate_cross / n, d.accurate_opposition_half_passes / n
    o["pca"], o["kp"], o["xa"], o["a"] = (d.progressive_ball_carries_count / n, d.key_pass / n,
                                          d.expected_assists / n, d.goal_assist / n)
    o["DW"] = d.won_contest / n
    o["DE"] = rate(lambda x: x.won_contest, lambda x: x.total_contest, 15)
    o["DA"] = d.total_contest / n
    o["BR"] = -(d.dispossessed + d.unsuccessful_touch) / d.touches.clip(lower=1)
    for c in ("npx", "nsh", "big"):
        o[c] = d[c] / n if c in d else np.nan
    o["fes"] = FES if FES is not None else np.nan
    o["xgd"] = IM if IM is not None else np.nan
    return o


def score(d: pd.DataFrame, IM=None, FES=None, K: dict | None = None, ref: tuple | None = None):
    """(scores and percentiles, raw measures). A score runs 0 to 1, 0.5 average.
    `ref` = (the scored players, their raw measures): `d` is then placed among them."""
    K = K if K is not None else steadiness()
    w = measures(d, IM, FES, None if ref is None else ref[0])
    P = pd.DataFrame({c: pct(w[c], d.role) if ref is None else place(w[c], d.role, ref[1][c], ref[0].role) for c in MEASURES})
    o = P.copy()
    S = pd.DataFrame({c: .5 + (P[c] - .5) * (d.minutes / (d.minutes + K.get(c, 0))) for c in MEASURES})
    for a, ps in PARTS.items():
        o[a] = sum(S[p] * q for p, q in ps.items())
    W = pd.DataFrame([{**WEIGHTS[r], "TEA": 0} for r in d.role], index=d.index).reindex(columns=SCORES).fillna(0)
    o["ALL"] = (o[SCORES].fillna(.5) * W).sum(axis=1) / W.sum(axis=1)     # a score not yet known counts as average
    return o, w


def steadiness(path: str = STEADY) -> dict:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# ── the files the app reads ───────────────────────────────────────────────

def _num(x, k=2):
    if x is None or pd.isna(x):
        return None
    return int(x) if float(x).is_integer() else round(float(x), k)


def _goals(s: Season):
    """Every regular goal's move, coordinates turned so both teams attack to the right.

    Two things the feed says that cannot be taken as they come (checked on
    1,789 goals, 2026-12-15). A carry's `end` is the end of the pass after it,
    in all 299 carries that have one, so it is left out: the carry ends where
    the same player touches the ball next. And 74 goals name an assister whose
    touch is not flagged; in 13 of them that player is in the move (a tackle or
    an interception that fell to the scorer), so they are found by name.
    """
    moved, out = defaultdict(lambda: [0, 0, 0]), []
    for i, x in s.inc.items():
        if i not in s.events:
            continue
        e = s.events[i][1]
        for q in x:
            if q["type"] != "goal" or q.get("goal_type") != "regular":
                continue
            seq = [z for z in (q.get("sequence") or []) if z.get("pos")]
            if not any(z["event"] == "goal" for z in seq):
                continue
            flip = not q["is_home"]
            c = lambda v: round(100 - v if flip else v, 1)   # noqa: E731
            sc = q.get("player_id")
            ass = (q.get("assist_id") or q.get("assist_player_id") or next((z["pid"] for z in seq if z.get("assist")), None)
                   or next((z["pid"] for z in reversed(seq) if q.get("assist") and z.get("player") == q["assist"] and z["pid"] != sc), None))
            for p in {z["pid"] for z in seq}:
                moved[p][2 if p == sc else 1 if p == ass else 0] += 1
            steps = [[z["pid"], (z.get("player") or "").split(". ", 1)[-1], c(z["pos"]["x"]), c(z["pos"]["y"]), z["event"],
                      *([c(z["end"]["x"]), c(z["end"]["y"])] if z.get("end") and z["event"] != "ball-movement" else [])] for z in seq]
            out.append(dict(d=e["event_date"][:10], t=e["home_team"] if q["is_home"] else e["away_team"],
                            o=e["away_team"] if q["is_home"] else e["home_team"], m=q["minute"], s=sc, a=ass, e=steps))
    return moved, out


def scorelines(s: Season) -> list:
    """The score as each goal went in: a head with the clubs, then a match a
    row, [date, home club, away club, goals], and each goal as [minute, minutes
    added on, 1 if the home side scored, scorer, home score, away score, the
    assister's name or 0], the scores with this goal in them. An own goal moves
    the score and has no row: nobody's goals here are own goals."""
    clubs = sorted(set(s.teams.values()))
    at = {t: i for i, t in enumerate(clubs)}
    out = []
    for i, (_, e) in s.events.items():
        goals = [[q["minute"], q.get("added_time") or 0, int(bool(q["is_home"])), q.get("player_id"),
                  q["home_score"], q["away_score"], q.get("assist") or 0]
                 for q in s.inc.get(i, ()) if q["type"] == "goal" and q.get("goal_type") != "ownGoal"]
        if goals:
            out.append([e["event_date"][:10], at[e["home_team"]], at[e["away_team"]], sorted(goals, key=lambda g: (g[4] + g[5]))])
    return [dict(clubs=clubs)] + sorted(out, key=lambda m: m[:3])


def moves_by_player(goals: list) -> dict:
    """Every goal's move under each player who touched the ball in it, oldest first.

    One small file a player, fetched when that player is chosen, as the shot
    files are: the app shows anyone's goals, and no single file holds them all."""
    each = defaultdict(list)
    for g in sorted(goals, key=lambda g: (g["d"], g["m"])):
        for p in {t[0] for t in g["e"]}:
            each[int(p)].append(g)
    return dict(each)


def about_moves(goals: list, n: int = 24) -> list:
    """The moves About plays: those with most people left off the score sheet, one to a team."""
    left = lambda g: len({t[0] for t in g["e"]} - {g["s"], g["a"]})   # noqa: E731
    teams, out = set(), []
    for g in sorted(goals, key=lambda g: (-left(g), -len(g["e"]), g["d"], g["m"])):
        if g["a"] and len(g["e"]) >= 5 and left(g) >= 3 and g["t"] not in teams:
            teams.add(g["t"])
            out.append(g)
    return sorted(out[:n], key=lambda g: g["d"])


def goal_head(goals: list, moved: dict, who) -> dict:
    """What is said of the season's goals: how many there are, how many hands made
    them (a player counts once a goal), how many of those hands got neither the
    goal nor the assist, and who has a file of moves."""
    return dict(total=len(goals), hands=sum(sum(v) for v in moved.values()),
                unseen=sum(v[0] for v in moved.values()), who=sorted(who))


def _figures(d: pd.DataFrame, w: pd.DataFrame, im: pd.Series, moved: dict) -> pd.DataFrame:
    """The numbers each page shows beside the scores."""
    n = d.minutes / 90
    adj = 50 / (100 - d.poss.fillna(50))
    tp = d.total_pass.clip(lower=1)
    y = d.accurate_pass / tp
    gt, at = d.total_tackle + d.challenge_lost, d.aerial_won + d.aerial_lost
    C = dict(rec=d.ball_recovery / n, tkl=d.total_tackle / n, int=d.interception / n, clr=d.total_clearance / n,
             blk=d.outfielder_block / n, poss=d.poss,
             ff=(d.total_tackle + d.interception) / n, ll=(d.total_clearance + d.outfielder_block) / n,
             ffa=(d.total_tackle + d.interception) / n * adj, lla=(d.total_clearance + d.outfielder_block) / n * adj,
             gt=gt, gw=d.total_tackle / gt.where(gt > 0), at=at, aw=d.aerial_won / at.where(at > 0),
             net=(d.total_tackle - d.challenge_lost) / n, aw90=d.aerial_won / n,
             pp=d.total_pass / n, cmp=y, exp=y - w.comp, pax=w.comp * d.total_pass / n,
             opph=d.accurate_opposition_half_passes / n,
             oppp=d.accurate_opposition_half_passes / d.total_opposition_half_passes.where(d.total_opposition_half_passes > 0),
             lng=d.accurate_long_balls / n, crs=d.accurate_cross / n,
             cd=d.total_progressive_ball_carries_distance / n, pc=d.progressive_ball_carries_count / n, kp=d.key_pass / n,
             xa=d.expected_assists, a=d.goal_assist, xa90=d.expected_assists / n,
             dt=d.total_contest, dw=d.won_contest / d.total_contest.where(d.total_contest > 0), dt90=d.total_contest / n,
             dw90=d.won_contest / n, lost=100 * (d.dispossessed + d.unsuccessful_touch) / d.touches.clip(lower=1),
             gls=d.goals, xg=d.expected_goals, sh=d.total_shots, gmx=d.goals - d.expected_goals, npx=d.npx,
             npx90=d.npx / n, nsh=d.nsh, nsh90=d.nsh / n, big=d.big, xps=d.npx / d.nsh.where(d.nsh > 0), fes=d.fes,
             ax=d.ax, ay=d.ay, min=d.minutes, xgd=im)
    for k, ix in (("gm", 0), ("ga", 1), ("gs", 2)):
        C[k] = d.pid.map(lambda p: moved[p][ix] if p in moved else 0)
    return pd.DataFrame(C)


def _rows(d: pd.DataFrame, o: pd.DataFrame, C: pd.DataFrame, names: dict) -> list:
    """A row a player, as the app reads it."""
    parts, rows = [list(PARTS[a]) for a in SCORES], []
    for j in d.index:
        t = d.loc[j]
        rows.append(dict(k="|".join(names[t.uid]), i=int(t.pid), r=ROLES.index(t.role),
                         tag="" if t.spec in GENERIC else t.spec, also=[x for x in t.det if x != t.spec],
                         g=int(bool(t.guess)),
                         s=[_num(np.clip(5 + 17 * (o.at[j, q] - .5), .2, 9.8)) for q in SCORES],
                         p=[[None if pd.isna(o.at[j, x]) else int(round(100 * o.at[j, x])) for x in ps] for ps in parts],
                         c=[_num(C.at[j, k], 3) for k in C.columns]))
    return rows


def few(s: Season, table: pd.DataFrame, d: pd.DataFrame, w: pd.DataFrame, M: pd.DataFrame, fes, names: dict, moved: dict, K=None) -> list:
    """The season of everyone who has played but not 450 minutes at one club.

    They are placed among the scored players of their position, who do not
    move: not a score, a rank or an average above is worked out with them in
    it. The same pull toward the middle applies, and with so few minutes it is
    most of the score: at 45 minutes hardly anything is left but 5. Season
    figures only: their matches are not written out one by one."""
    u = few_positions(table, s.known, set(d.pid))
    u["uid"] = [f"bz{p}-{lg}" for p, lg in zip(u.pid, u.lg)]
    u = u[u.uid.isin(names)].reset_index(drop=True)
    if not len(u):
        return []
    u["fes"] = pd.to_numeric(u.uid.map(fes))
    # at this club alone: a short stay is not to be credited with another's shots
    here = M.groupby(["player_id", "team_id"])[["npx", "nsh", "big", "f", "ag", "minutes_played"]].sum()
    at = here.reindex(pd.MultiIndex.from_arrays([u.pid, u.tid])).reset_index(drop=True)
    for c in ("npx", "nsh", "big"):
        u[c] = at[c].fillna(0)
    im = (at.f - at.ag) / (at.minutes_played / 90)
    o, wu = score(u, IM=im, FES=u.fes, K=K, ref=(d, w))
    return _rows(u, o, _figures(u, wu, im, moved), names)


def build(cache: str = CACHE, matches: str = MATCHES, K: dict | None = None, log=print) -> dict:
    s = Season(cache, matches)
    gap = s.missing()
    if gap:
        raise RuntimeError(f"{len(gap)} of {len(s.events)} matches have no details yet; the scores wait for all of them")
    for e, x in s.copies:
        said = lambda m: f"{m['event_date'][:10]}, {m.get('home_score')}-{m.get('away_score')}, id {m['id']}"   # noqa: E731
        log(f"Listed twice by the feed: {e['home_team']} v {e['away_team']}. Kept {said(e)}; left out {said(x)}")
    table = season_table(s)
    d = positions(table, s.known)
    names = {u: (p, q, lg) for u, p, q, lg in s.board[["_us_id", "Player", "Squad", "League"]].itertuples(index=False)}
    d["uid"] = [f"bz{p}-{lg}" for p, lg in zip(d.pid, d.lg)]
    d = d[d.uid.isin(names)].reset_index(drop=True)
    fes = fes_scores(s.board)
    d["fes"] = pd.to_numeric(d.uid.map(fes))
    ch = chances(s)
    for c in ("npx", "nsh", "big"):
        d[c] = d.pid.map(ch.groupby("player_id")[c].sum()).fillna(0)
    M = match_rows(s).join(ch, on=["ev", "player_id"])
    M[["npx", "nsh", "big"]] = M[["npx", "nsh", "big"]].fillna(0)
    g = M.groupby("player_id")[["f", "ag", "minutes_played"]].sum()
    im = d.pid.map((g.f - g.ag) / (g.minutes_played / 90))
    o, w = score(d, IM=im, FES=d.fes, K=K)
    d["ALL"] = o.ALL

    moved, goals = _goals(s)
    C = _figures(d, w, im, moved)
    cols = list(C.columns)
    parts = [list(PARTS[a]) for a in SCORES]
    roles = []
    for r in ROLES:
        ww = {**{a: WEIGHTS[r].get(a, 0) for a in SCORES}, "TEA": 0}
        sm = sum(ww.values())
        roles.append(dict(id=r, name=ROLE_NAMES[r][0], many=ROLE_NAMES[r][1], one=ROLE_NAMES[r][2],
                          w=[round(ww[a] / sm, 3) for a in SCORES]))
    rows = _rows(d, o, C, names)
    under = few(s, table, d, w, M, fes, names, moved, K)
    through = max(e["event_date"] for _, e in s.events.values())[:10]
    head = dict(roles=roles, cols=cols, parts=parts, through=through, players=len(rows))

    # match by match: each match against every match played in that position
    roleof = dict(zip(d.pid, d.role))
    m = M[M.player_id.isin(roleof) & (M.minutes_played >= MATCH_MINUTES)].copy()
    m["role"] = m.player_id.map(roleof)
    R, k = m.role, 90 / m.minutes_played
    pa = 50 / (100 - m.p.clip(20, 80))
    sh = lambda a, b, q: (a + q * (a.sum() / max(1, b.sum()))) / (b + q)    # noqa: E731
    raw = dict(rec=m.ball_recovery * k * pa, tk=m.total_tackle * k * pa, int=m.interception * k * pa,
               clr=m.total_clearance * k * pa, blk=m.outfielder_block * k * pa,
               tack=sh(m.total_tackle, m.total_tackle + m.challenge_lost, 3),
               gwin=(m.total_tackle - m.challenge_lost) * k * pa, aer=sh(m.aerial_won, m.aerial_won + m.aerial_lost, 3),
               awin=m.aerial_won * k, comp=sh(m.accurate_pass, m.total_pass, 15),
               opp=sh(m.accurate_opposition_half_passes, m.total_opposition_half_passes, 10),
               longv=m.accurate_long_balls * k, crossv=m.accurate_cross * k, oppv=m.accurate_opposition_half_passes * k,
               pca=m.progressive_ball_carries_count * k, kp=m.key_pass * k, xa=m.expected_assists * k, a=m.goal_assist * k,
               npx=m.npx * k, nsh=m.nsh * k, big=m.big * k,
               DW=m.won_contest * k, DE=sh(m.won_contest, m.total_contest, 3), DA=m.total_contest * k,
               BR=-(m.dispossessed + m.unsuccessful_touch) / m.touches.clip(lower=1))
    q = {x: pct(v, R) for x, v in raw.items()}
    mm = pd.DataFrame(index=m.index)
    six = SCORES[:6]    # finishing is left out: one match says too little about it
    for a in six:
        mm[a] = pct(sum(q[x] * wt for x, wt in PARTS[a].items()), R)
    wr = pd.DataFrame([{a: WEIGHTS[r].get(a, 0) for a in six} for r in R], index=m.index)
    mm["ALL"] = pct((mm[six] * wr).sum(axis=1) / wr.sum(axis=1), R)
    spot = {}
    for kk, st in s.stats.items():
        for side in ("home", "away"):
            for z in ((st.get("average_positions") or {}).get(side) or []):
                spot[(kk, z["player_id"])] = (round(z["x"]), round(z["y"]))
    opps = sorted(set(s.teams.values()))
    oi = {t: i for i, t in enumerate(opps)}
    m = m.join(mm)
    recs = [dict(opps=opps, games=meetings(s, oi))]
    for pid, gp in m.sort_values("when").groupby("player_id"):
        games = []
        for x in gp.itertuples():
            e = s.events[x.ev][1]
            home = x.team_id == e["home_team_id"]
            games.append([x.when[5:10], oi[e["away_team"] if home else e["home_team"]], int(home), int(x.minutes_played),
                          *(spot.get((x.ev, pid)) or (None, None)),
                          *[int(round(100 * getattr(x, a))) for a in ["ALL"] + six], int(x.goals), int(x.goal_assist)])
        recs.append(dict(i=int(pid), m=games))

    # whole moves, of every length and for everyone in them: until 2026-12-15
    # they were kept for the leading players alone, and anyone else's goals
    # were counted but could not be drawn
    each = moves_by_player(goals)
    log(f"{len(rows)} players ({', '.join(f'{r} {(d.role == r).sum()}' for r in ROLES)}; "
        f"{int(d.guess.sum())} placed by where they play), {len(recs) - 1} with matches, "
        f"{len(goals)} goals, with a file of moves for {len(each)} players, "
        f"{len(under)} more players under {MIN_MINUTES} minutes, through {through}")
    return {"outfield": [head] + rows, "matches": recs,
            "goals": [goal_head(goals, moved, each)] + about_moves(goals), "moves": each, "scores": scorelines(s),
            "few": [dict(cols=cols, through=through, players=len(under), under=MIN_MINUTES)] + under,
            "moved": {int(p): list(v) for p, v in moved.items()},
            "season": s, "table": d, "M": M}


# ── the check before anything is saved ────────────────────────────────────

MIN_PLAYERS = 400           # four positions of a full season: about 1,200
MIN_PER_ROLE = 60
MAX_DROP = 0.10             # against the last scores that were saved
MAX_BARE = 0.05             # matches whose shots the feed has lost


def check(new: dict, previous: list | None = None) -> list:
    """What is wrong with a candidate, in words. Empty means it may be saved."""
    bad = []
    head, rows = new["outfield"][0], new["outfield"][1:]
    if len(rows) < MIN_PLAYERS:
        bad.append(f"only {len(rows)} players have {MIN_MINUTES} minutes (at least {MIN_PLAYERS} expected)")
    for i, r in enumerate(ROLES):
        k = sum(x["r"] == i for x in rows)
        if k < MIN_PER_ROLE:
            bad.append(f"only {k} {ROLE_NAMES[r][1]}")
    keys = [x["k"] for x in rows]
    if len(set(keys)) != len(keys):
        bad.append(f"{len(keys) - len(set(keys))} players are listed twice")
    for x in rows:
        if len(x["s"]) != len(SCORES) or len(x["c"]) != len(head["cols"]):
            bad.append(f"{x['k']}: a row of the wrong length")
            break
        out = [v for v in x["s"][:7] if v is not None and not (.2 <= v <= 9.8)]
        if out:
            bad.append(f"{x['k']}: a score outside 0.2 to 9.8 ({out[0]})")
            break
        if x["s"][7] is None or all(v is None for v in x["s"][:6]):
            bad.append(f"{x['k']}: no scores")
            break
    # everyone's goals must all be there: the app sets what it draws beside what it counts
    if "moves" in new:
        moves, moved = new["moves"], new.get("moved", {})
        short = [p for p in sorted(set(moved) | set(moves)) if len(moves.get(p, ())) != sum(moved.get(p, (0,)))]
        if short:
            bad.append(f"{len(short)} players are missing goal moves (first: {short[0]})")
        if sorted(moves) != new["goals"][0].get("who"):
            bad.append("goals.json does not list the players who have a file of moves")
    have = {x["i"] for x in rows}
    # whoever has too few minutes is beside the scored, never among them
    under = new.get("few", [{}])[1:]
    both = [x["k"] for x in under if x["i"] in have]
    if both:
        bad.append(f"{len(both)} players are both scored and under {MIN_MINUTES} minutes (first: {both[0]})")
    odd = [x["k"] for x in under if len(x["s"]) != len(SCORES) or len(x["c"]) != len(head["cols"])
           or any(v is not None and not (.2 <= v <= 9.8) for v in x["s"][:7])]
    if odd:
        bad.append(f"{len(odd)} players under {MIN_MINUTES} minutes have a row that cannot be read (first: {odd[0]})")
    extra = [g["i"] for g in new["matches"][1:] if g["i"] not in have]
    if extra:
        bad.append(f"{len(extra)} players have matches but no row")
    # each match once, between two clubs that are there, with nothing below nought
    top = new["matches"][0]
    clubs, games = len(top.get("opps", ())), top.get("games", ())
    odd = [g for g in games if len(g) != 9 or g[1] == g[2] or not (0 <= g[1] < clubs and 0 <= g[2] < clubs)
           or any(v is not None and v < 0 for v in g[3:])]
    if odd:
        bad.append(f"{len(odd)} matches cannot be read (first: {odd[0]})")
    if len({(g[1], g[2]) for g in games if len(g) == 9}) != len(games):
        bad.append("a match is listed twice")
    bare = sum(g[3] is None for g in games if len(g) == 9)
    if bare > MAX_BARE * max(1, len(games)):
        bad.append(f"{bare} of {len(games)} matches have no shots")
    if previous:
        was = len(previous) - 1
        if was and len(rows) < was * (1 - MAX_DROP):
            bad.append(f"{was} players last time, {len(rows)} now: more than {int(MAX_DROP * 100)}% gone")
        if previous[0].get("through", "") > head["through"]:
            bad.append(f"older than the scores already saved (through {previous[0]['through']})")
    return bad


def write(new: dict, folder: str = OUT) -> None:
    """Each file whole or not at all; outfield.json last, as the app reads it first."""
    os.makedirs(folder, exist_ok=True)
    J = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))   # noqa: E731

    def put(where: str, name: str, records: list) -> None:
        text = "[\n" + ",\n".join(J(x) for x in records) + "\n]"
        tmp = os.path.join(where, f".{name}.json.new")
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, os.path.join(where, f"{name}.json"))

    if "moves" in new:
        # the files before the list of them, and only then the ones nobody needs now
        own = os.path.join(folder, "goals")
        os.makedirs(own, exist_ok=True)
        for p, moves in new["moves"].items():
            put(own, str(p), moves)
    for name in ("few", "scores", "matches", "goals", "outfield"):
        if name in new:
            put(folder, name, new[name])
    if "moves" in new:
        for f in set(os.listdir(own)) - {f"{p}.json" for p in new["moves"]}:
            os.remove(os.path.join(own, f))


# ── how steady each measure is (by hand, on newer matches) ────────────────

def measure_steadiness(new: dict, log=print) -> dict:
    """Score each player's odd and even matches apart and see how far the two agree.
    A measure that agrees well is pulled toward the middle a little; one that
    agrees badly, a lot. Returns {measure: minutes of average added}."""
    import fes_engine
    s, d, M = new["season"], new["table"], new["M"]
    cols = [k for k in d.columns if k in M.columns and k not in ("pid", "team_id", "poss", "avg_rating")
            and pd.api.types.is_numeric_dtype(d[k])]
    base = d[["pid", "name", "team", "tid", "role", "lg"]].set_index("pid")

    def agg(sub):
        g = sub.groupby("player_id")
        t = g[list(dict.fromkeys(cols + ["f", "ag", "npx", "nsh", "big"]))].sum()
        t["minutes"], t["poss"] = g.minutes_played.sum(), g.p.mean()
        t = base.join(t, how="inner")
        t["minutes"] = t.minutes.clip(lower=1)
        t.index.name = "pid"
        return t.reset_index()

    def fes_half(half):
        rows = []
        for p, e in zip(half.player_id, half.ev):
            for x in shots_of(s, e):
                if x.get("player_id") == p:
                    rows.append(dict(pid=p, ev=e, xG=x.get("xg") or 0, g=x["type"] == "goal", sot=x["type"] in ("goal", "save")))
        q = pd.DataFrame(rows)
        q["big"] = q.xG >= .35
        t = q.groupby("pid").agg(Sh=("g", "size"), Gls=("g", "sum"), xG=("xG", "sum"), SoT=("sot", "sum"), Games=("ev", "nunique"))
        t["BC"] = q[q.big].groupby("pid").size()
        t["BC_Goals"] = q[q.big].groupby("pid").g.sum()
        t = t.fillna(0)
        t["BCM"] = t.BC - t.BC_Goals
        t = t[t.Sh >= 8].reset_index()
        t["League"], t["np:G-xG"] = "x", t.Gls - t.xG
        return fes_engine.calculate_efficiency(t).set_index("pid")["Finishing Efficiency"]

    halves = [M[M.n % 2 == k] for k in (0, 1)]
    h = [agg(x) for x in halves]
    both = sorted(set(h[0].pid) & set(h[1].pid))
    h = [x[x.pid.isin(both)].sort_values("pid").reset_index(drop=True) for x in h]
    ok = (h[0].minutes >= 200) & (h[1].minutes >= 200)
    h = [x[ok].reset_index(drop=True) for x in h]
    F = [fes_half(x) for x in halves]
    w = [measures(x, IM=(x.f - x.ag) / (x.minutes / 90), FES=x.pid.map(F[i])) for i, x in enumerate(h)]
    R = h[0].role
    mb = (h[0].minutes.mean() + h[1].minutes.mean()) / 2
    K = {}
    for c in MEASURES:
        r = pct(w[0][c], R).corr(pct(w[1][c], R), method="spearman")
        r = .03 if pd.isna(r) else max(r, .03)
        K[c] = float(mb * (1 - r) / r)
    log(f"{len(h[0])} players in both halves, {round(mb)} minutes a half on average")
    return K
