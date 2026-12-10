"""
Bzzoiro Sports Data: the 2026/27 source (S3, decided 2026-12-08).
=================================================================
The API client, the raw cache and league resolution. fetch_bzzoiro.py drives
a fetch; build_bzzoiro_season.py turns the cache into the `players` and
`player_shots` tables FES scores (plan section 9.11).

Terms. Bzzoiro's licence, section 2 (pasted by the user on 2026-12-08), allows
storing the data and displaying it in our own app and website. Section 4
forbids passing the raw data on "as a standalone dataset, feed, database or
API". So the cache lives in a git-ignored database (data/bzzoiro/), and only
derived numbers and small per-player display files are published.

Manners. One request a second (their limit is 25), Retry-After obeyed, a daily
budget well under the free 7,500, every response cached so a re-run costs
nothing, and a generic User-Agent. The token comes from BZZOIRO_TOKEN in .env
and is sent only in the Authorization header: never printed, logged, cached or
put in a URL.
"""

from __future__ import annotations

import json
import os
import re
import sqlite3
import time
import unicodedata
from datetime import datetime, timezone

BASE = "https://sports.bzzoiro.com/api/v2/"
USER_AGENT = "fes-pipeline/1.0 (daily batch for a finishing-efficiency board)"
MIN_INTERVAL = 1.0      # seconds between requests
DAILY_BUDGET = 6000     # of the 7,500 free requests a day (reset 00:00 UTC)
RESERVE = 300           # stop when the server says fewer than this remain
PAGE = 200              # the API's maximum page size

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE_PATH = os.path.join(BASE_DIR, "data", "bzzoiro", "bzzoiro.db")

# Our five leagues: (key, display name, ?country= value, Bzzoiro names we accept).
# A name outside the set stops the run rather than picking a wrong league.
LEAGUES = [
    ("premier_league", "Premier League", "England", {"premier league"}),
    ("la_liga", "La Liga", "Spain", {"laliga", "la liga", "laliga ea sports", "primera division"}),
    ("bundesliga", "Bundesliga", "Germany", {"bundesliga"}),
    ("serie_a", "Serie A", "Italy", {"serie a", "serie a enilive"}),
    ("ligue_1", "Ligue 1", "France", {"ligue 1", "ligue 1 mcdonald's"}),
]

# The European competitions, a season of their own: scored among themselves,
# kept in their own cache and published to their own folder (plan section 9.15).
EUROPE_CACHE_PATH = os.path.join(BASE_DIR, "data", "bzzoiro", "europe.db")
EUROPE = [
    ("champions_league", "Champions League", "Europe", {"champions league", "uefa champions league"}),
    ("europa_league", "Europa League", "Europe", {"europa league", "uefa europa league"}),
    ("conference_league", "Conference League", "Europe", {"conference league", "uefa conference league"}),
]


class BzzoiroError(RuntimeError):
    pass


class BudgetExhausted(BzzoiroError):
    """Today's request budget is spent. The cache keeps what was fetched."""


# ── the raw cache ─────────────────────────────────────────────────────────

_SCHEMA = """
CREATE TABLE IF NOT EXISTS bz_raw (
    kind TEXT NOT NULL, key TEXT NOT NULL, fetched_at TEXT NOT NULL, body TEXT NOT NULL,
    PRIMARY KEY (kind, key));
CREATE TABLE IF NOT EXISTS bz_budget (day TEXT PRIMARY KEY, used INTEGER NOT NULL);
"""


def open_cache(path: str = CACHE_PATH) -> sqlite3.Connection:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    con = sqlite3.connect(path)
    con.executescript(_SCHEMA)
    return con


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def stamp(t: datetime) -> str:
    return t.astimezone(timezone.utc).replace(microsecond=0).isoformat()


def put_raw(con: sqlite3.Connection, kind: str, key, body, fetched_at: str) -> None:
    with con:
        con.execute("INSERT OR REPLACE INTO bz_raw VALUES (?, ?, ?, ?)",
                    (kind, str(key), fetched_at, json.dumps(body, ensure_ascii=False)))


def get_raw(con: sqlite3.Connection, kind: str, key):
    """(fetched_at, body) or None."""
    r = con.execute("SELECT fetched_at, body FROM bz_raw WHERE kind=? AND key=?",
                    (kind, str(key))).fetchone()
    return (r[0], json.loads(r[1])) if r else None


def raw_items(con: sqlite3.Connection, kind: str) -> list:
    return [(k, f, json.loads(b)) for k, f, b in
            con.execute("SELECT key, fetched_at, body FROM bz_raw WHERE kind=? ORDER BY key", (kind,))]


# ── reading fields the docs name but do not fully spell out ──────────────

_MISSING = object()


def pick(d: dict, *paths, default=_MISSING):
    """The first present path ("a" or "a.b"). Without a default, a miss raises
    and lists the keys that were there, so a renamed field fails loudly."""
    for p in paths:
        cur = d
        for part in p.split("."):
            if isinstance(cur, dict) and part in cur:
                cur = cur[part]
            else:
                break
        else:
            return cur
    if default is _MISSING:
        raise BzzoiroError(f"none of {list(paths)} in a response with keys {sorted(d)[:30]}")
    return default


def results(body) -> list:
    """A list endpoint's rows, whether paginated ({results: [...]}) or bare."""
    if isinstance(body, list):
        return body
    for k in ("results", "players", "player_stats", "data"):
        if isinstance(body, dict) and isinstance(body.get(k), list):
            return body[k]
    raise BzzoiroError(f"not a list response: keys {sorted(body)[:20] if isinstance(body, dict) else type(body)}")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().lower()


# ── the client ────────────────────────────────────────────────────────────

NO_REPLY = 0            # a "status" for a dropped connection or a reply that is not JSON: worth a retry
_session = None


def _requests_transport(url: str, params: dict, headers: dict):
    global _session
    import requests
    _session = _session or requests.Session()       # one connection, reused
    try:
        r = _session.get(url, params=params, headers=headers, timeout=30)
    except requests.exceptions.RequestException as e:
        return NO_REPLY, {}, {"detail": type(e).__name__}
    try:
        body = r.json()
    except ValueError:
        return (NO_REPLY if r.status_code == 200 else r.status_code), dict(r.headers), {"detail": r.text[:200]}
    return r.status_code, dict(r.headers), body


class Client:
    def __init__(self, token: str, con: sqlite3.Connection, *, transport=None,
                 sleep=time.sleep, clock=time.monotonic, budget: int = DAILY_BUDGET,
                 min_interval: float = MIN_INTERVAL):
        if not token:
            raise BzzoiroError("BZZOIRO_TOKEN is not set: register at sports.bzzoiro.com, "
                               "then put the token in the FES .env file")
        self._auth = {"Authorization": f"Token {token}", "User-Agent": USER_AGENT,
                      "Accept": "application/json"}
        self.con = con
        self.transport = transport or _requests_transport
        self.sleep, self.clock = sleep, clock
        self.budget, self.min_interval = budget, min_interval
        self._last = None
        self.made = 0
        self.remaining = None   # the server's own count, when it sends one

    def __repr__(self) -> str:      # never show the token
        return f"<bzzoiro.Client made={self.made} remaining={self.remaining}>"

    def _used_today(self) -> int:
        day = utcnow().date().isoformat()
        r = self.con.execute("SELECT used FROM bz_budget WHERE day=?", (day,)).fetchone()
        return r[0] if r else 0

    def _count(self) -> None:
        day = utcnow().date().isoformat()
        with self.con:
            self.con.execute("INSERT INTO bz_budget VALUES (?, 1) ON CONFLICT(day) "
                             "DO UPDATE SET used = used + 1", (day,))
        self.made += 1

    def get(self, path: str, params: dict | None = None):
        params = dict(params or {})
        for attempt in range(5):
            if self._used_today() >= self.budget:
                raise BudgetExhausted(f"today's budget of {self.budget} requests is spent")
            if self.remaining is not None and self.remaining < RESERVE:
                raise BudgetExhausted(f"the server reports {self.remaining} requests left today")
            if self._last is not None:
                wait = self.min_interval - (self.clock() - self._last)
                if wait > 0:
                    self.sleep(wait)
            self._last = self.clock()
            status, headers, body = self.transport(BASE + path, params, self._auth)
            self._count()
            m = re.search(r"\br=(\d+)", headers.get("RateLimit", "") or headers.get("ratelimit", ""))
            if m:
                self.remaining = int(m.group(1))
            if status == 200:
                return body
            detail = body.get("detail") if isinstance(body, dict) else None
            if status == 429:
                if isinstance(body, dict) and body.get("code") == "taster_exhausted":
                    raise BudgetExhausted("Bzzoiro's daily quota is used up (it resets at 00:00 UTC)")
                self.sleep(float(headers.get("Retry-After", 1) or 1))
                continue
            if status in (NO_REPLY, 500, 502, 503, 504):
                self.sleep(5 * 2 ** attempt)
                continue
            if status == 401:
                raise BzzoiroError("401: the token was refused; check BZZOIRO_TOKEN in .env")
            raise BzzoiroError(f"{status} for {path} {params}: {detail}")
        raise BzzoiroError(f"gave up on {path} after 5 attempts")

    def pages(self, path: str, params: dict | None = None) -> list:
        params = dict(params or {}, limit=PAGE, offset=0)
        out = []
        while True:
            body = self.get(path, params)
            out += results(body)
            if not (isinstance(body, dict) and body.get("next")):
                return out
            params["offset"] += PAGE


# ── league and season resolution ─────────────────────────────────────────

def resolve_leagues(client: Client, wanted: list | None = None) -> list[dict]:
    """Our five leagues (or `wanted`), by country, checked by name, with their current season.
    The docs ask clients to resolve the season through the API rather than
    hard-code ids; a league whose name is not on our list stops the run."""
    out = []
    for key, name, country, accepted in LEAGUES if wanted is None else wanted:
        rows = client.pages("leagues/", {"country": country})
        found = [r for r in rows if norm(pick(r, "name", default="")) in accepted
                 and not pick(r, "is_women", default=False)]
        if len(found) != 1:
            raise BzzoiroError(f"{country}: expected one league named {sorted(accepted)}, found "
                               f"{[pick(r, 'name', default='?') for r in rows][:25]}")
        lid = pick(found[0], "id")
        body = client.get(f"leagues/{lid}/season/")
        season = pick(body, "season", default=None) or body     # {"league_id": .., "season": {..}}
        out.append({"key": key, "name": name, "league_id": lid, "bz_name": pick(found[0], "name"),
                    "season_id": pick(season, "id"), "season_name": pick(season, "name", default=""),
                    "year": pick(season, "year", default=None),
                    "start_date": pick(season, "start_date", default=None),
                    "end_date": pick(season, "end_date", default=None)})
    return out


# ── positions ──────────────────────────────────────────────────────────────

def positions_known(con) -> dict:
    """player id -> position, from season rows, squads and profiles."""
    pos = {}
    for kind in ("squad", "player"):
        for _, _, body in raw_items(con, kind):
            for r in (body if isinstance(body, list) else [body]):
                p = pick(r, "position", default=None)
                if p:
                    pos[pick(r, "id")] = p
    for _, _, rows in raw_items(con, "team_stats"):
        for r in rows:
            p = pick(r, "position", "player.position", default=None)
            if p:
                pos[pick(r, "player_id", "player.id", "id")] = p
    return pos


def names_known(con) -> dict:
    """player id -> (name, short name), from squads and profiles."""
    out = {}
    for kind in ("player", "squad"):
        for _, _, body in raw_items(con, kind):
            for r in (body if isinstance(body, list) else [body]):
                name = pick(r, "name", default=None)
                if name:
                    out[pick(r, "id")] = (name, pick(r, "short_name", default="") or "")
    return out


def missing_positions(con) -> list:
    known = positions_known(con)
    ids = set()
    for _, _, rows in raw_items(con, "team_stats"):
        for r in rows:
            pid = pick(r, "player_id", "player.id", "id")
            if pid not in known:
                ids.add(pid)
    return sorted(ids)


def token_from_env() -> str:
    try:
        from dotenv import load_dotenv
        load_dotenv(os.path.join(BASE_DIR, ".env"))
    except ImportError:
        pass
    return os.environ.get("BZZOIRO_TOKEN", "").strip()
