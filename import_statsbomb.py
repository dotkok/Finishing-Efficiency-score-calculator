"""
Import the StatsBomb 2015/16 open data: shots and appearances only.
===================================================================
    python import_statsbomb.py            # import what is missing (resumable)
    python import_statsbomb.py --limit 3  # at most 3 matches
    python import_statsbomb.py --status   # what is in the database

Source: github.com/statsbomb/open-data, the release StatsBomb publishes for
this purpose. Credit: StatsBomb, with the logo, wherever analysis is shown.

LICENCE (StatsBomb Public Data User Agreement, read 2026-11-23):
  1.2.1 no providing the data to third parties; 1.2.2 no commercial use;
  1.4 published analysis carries the StatsBomb logo; 2.2 register.
So the database lands in data/statsbomb/, which is git-ignored, carries a
`licence` table, and export_snapshot.py refuses to export any database that
has one.

Politeness (source policy S1): one request at a time, at least 2 s apart,
gzipped, generic user agent, every match fetched once. A refusal (403/429) is
never worked around: the run stops, and the next run is blocked until
Retry-After, or 30 min / 3 h / 12 h for the 1st / 2nd / 3rd refusal. After a
third refusal nothing runs until a person passes --reviewed.

A match is stored in ONE transaction, and only if its goals (shots + own
goals) equal the final score, both teams have 11 starters and every shooter
appeared; otherwise it is recorded as rejected with the reason.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import http.client
import json
import os
import sqlite3
import sys
import time
import zlib
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from sources.statsbomb import StatsBombFormatError, parse_match

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "data", "statsbomb", "statsbomb-2015-16.db")
RAW = "https://raw.githubusercontent.com/statsbomb/open-data/master/data"
SEASON_ID = 27  # 2015/2016
COMPETITIONS = {2: "Premier League", 11: "La Liga", 12: "Serie A", 7: "Ligue 1", 9: "Bundesliga"}
MIN_GAP_S = 2.0
TIMEOUT_S = 60
# dropped connections, DNS failures, 5xx: ~18 min of growing waits. The first full
# run died on a lost connection (getaddrinfo failed) after 1,113 matches.
NET_RETRIES = (5, 15, 45, 120, 300, 600)
REFUSAL_WAITS = (30 * 60, 3 * 3600, 12 * 3600)  # S1's spacing
USER_AGENT = "fes-open-data-importer/1.0"

LICENCE = ("StatsBomb Public Data User Agreement: do not distribute or provide this data to third "
           "parties (1.2.1); no commercial use (1.2.2); published analysis carries the StatsBomb "
           "logo (1.4).")

SCHEMA = """
CREATE TABLE IF NOT EXISTS licence (text TEXT, redistributable INTEGER, source TEXT);
CREATE TABLE IF NOT EXISTS matches (
  match_id INTEGER PRIMARY KEY, league TEXT, date TEXT, match_week INTEGER,
  home_id INTEGER, home TEXT, away_id INTEGER, away TEXT,
  home_score INTEGER, away_score INTEGER,
  status TEXT DEFAULT 'pending',   -- pending | ok | rejected
  reason TEXT, events_sha256 TEXT, n_events INTEGER, imported_at TEXT);
CREATE TABLE IF NOT EXISTS sb_shots (
  shot_id TEXT PRIMARY KEY, match_id INTEGER, date TEXT, period INTEGER, minute INTEGER,
  second INTEGER, team_id INTEGER, team TEXT, player_id INTEGER, player TEXT, position TEXT,
  play_pattern TEXT, x REAL, y REAL, end_x REAL, end_y REAL, end_z REAL, xG REAL,
  sb_outcome TEXT, outcome TEXT, on_target INTEGER, shot_type TEXT, body_part TEXT,
  technique TEXT, first_time INTEGER, one_on_one INTEGER, open_goal INTEGER,
  deflected INTEGER, under_pressure INTEGER, assist_player_id INTEGER, assist_player TEXT,
  raw BLOB);                        -- zlib(JSON) of the shot event, so no re-download
CREATE TABLE IF NOT EXISTS sb_appearances (
  match_id INTEGER, team_id INTEGER, team TEXT, player_id INTEGER, player TEXT,
  started INTEGER, start_position TEXT, start_formation TEXT, sub_position TEXT,
  on_min INTEGER, off_min INTEGER, minutes INTEGER, red_card INTEGER,
  PRIMARY KEY (match_id, player_id));
CREATE TABLE IF NOT EXISTS sb_own_goals (
  match_id INTEGER, team_id INTEGER, team TEXT, period INTEGER, minute INTEGER);
CREATE TABLE IF NOT EXISTS sb_names (player_id INTEGER PRIMARY KEY, name TEXT, nickname TEXT);
CREATE TABLE IF NOT EXISTS refusals (at TEXT, status INTEGER, url TEXT, not_before TEXT);
CREATE INDEX IF NOT EXISTS idx_sb_shots_player ON sb_shots(player_id);
CREATE INDEX IF NOT EXISTS idx_sb_shots_match ON sb_shots(match_id);
"""


class Refused(Exception):
    def __init__(self, status, url, retry_after):
        super().__init__(f"HTTP {status} from {url}")
        self.status, self.url, self.retry_after = status, url, retry_after


class NetworkLost(Exception):
    """No answer after every NET_RETRIES wait. Not a refusal: safe to resume any time."""


class Fetcher:
    """One request at a time, >= MIN_GAP_S apart, gzip, one kept-alive connection.

    Reusing the connection is both kinder to the server and what makes the run
    finish: a new TLS handshake per file cost 3-30 s here, a reused one 0.6-2.6 s.
    """

    def __init__(self, gap: float = MIN_GAP_S):
        self.gap, self._last, self.requests, self.bytes = gap, 0.0, 0, 0
        self._con: http.client.HTTPSConnection | None = None

    def _close(self) -> None:
        if self._con is not None:
            self._con.close()
            self._con = None

    def _once(self, url: str) -> tuple[int, dict, bytes]:
        parts = urlsplit(url)
        if self._con is None or self._con.host != parts.hostname:
            self._close()
            self._con = http.client.HTTPSConnection(parts.hostname, timeout=TIMEOUT_S)
        self._con.request("GET", parts.path, headers={"User-Agent": USER_AGENT,
                                                      "Accept-Encoding": "gzip"})
        r = self._con.getresponse()
        body = r.read()  # IncompleteRead on a truncated body
        self.bytes += len(body)
        headers = {k.lower(): v for k, v in r.getheaders()}
        if headers.get("content-encoding") == "gzip":
            body = gzip.decompress(body)
        return r.status, headers, body

    def get(self, url: str) -> bytes:
        err: Exception | None = None
        for wait in (0,) + NET_RETRIES:
            if wait:
                time.sleep(wait)
            pause = self.gap - (time.monotonic() - self._last)
            if pause > 0:
                time.sleep(pause)
            self._last = time.monotonic()
            self.requests += 1
            try:
                status_, headers, body = self._once(url)
            except (http.client.HTTPException, OSError, EOFError, zlib.error) as e:
                err = e  # dropped or truncated connection: reconnect and retry
                self._close()
                continue
            if status_ == 200:
                return body
            if status_ in (403, 429):
                ra = headers.get("retry-after", "")
                raise Refused(status_, url, int(ra) if ra.isdigit() else None)
            err = RuntimeError(f"HTTP {status_} from {url}")
            if status_ < 500:
                raise err
            self._close()
        raise NetworkLost(f"{type(err).__name__}: {err}")


def connect(db_path: str) -> sqlite3.Connection:
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    con = sqlite3.connect(db_path)
    con.executescript(SCHEMA)
    if not con.execute("SELECT 1 FROM licence").fetchone():
        con.execute("INSERT INTO licence VALUES (?, 0, ?)",
                    (LICENCE, "StatsBomb open data, github.com/statsbomb/open-data"))
    con.commit()
    return con


def blocked_until(con, reviewed: bool) -> str | None:
    rows = con.execute("SELECT not_before FROM refusals ORDER BY at").fetchall()
    if not rows or reviewed:
        return None
    if len(rows) >= 1 + len(REFUSAL_WAITS):
        return "a person reviews the refusals and passes --reviewed"
    nb = rows[-1][0]
    return nb if datetime.utcnow().isoformat() < nb else None


def load_fixtures(con, fetch: Fetcher) -> None:
    for comp, league in COMPETITIONS.items():
        if con.execute("SELECT 1 FROM matches WHERE league = ?", (league,)).fetchone():
            continue
        rows = json.loads(fetch.get(f"{RAW}/matches/{comp}/{SEASON_ID}.json"))
        con.executemany(
            "INSERT INTO matches (match_id, league, date, match_week, home_id, home, away_id, away,"
            " home_score, away_score) VALUES (?,?,?,?,?,?,?,?,?,?)",
            [(m["match_id"], league, m["match_date"], m.get("match_week"),
              m["home_team"]["home_team_id"], m["home_team"]["home_team_name"],
              m["away_team"]["away_team_id"], m["away_team"]["away_team_name"],
              m["home_score"], m["away_score"]) for m in rows])
        con.commit()
        print(f"fixtures: {league} {len(rows)}", flush=True)


def _insert(con, table: str, rows: list[dict]) -> None:
    if rows:
        cols = list(rows[0])
        con.executemany(f"INSERT INTO {table} ({', '.join(cols)}) "
                        f"VALUES ({', '.join(':' + c for c in cols)})", rows)


def store_match(con, row: dict, body: bytes) -> str:
    """Parse and store one match atomically. Returns 'ok' or the rejection reason."""
    reason, parsed, events = None, None, []
    try:
        events = json.loads(body)
        parsed = parse_match(row, events)
        if parsed["problems"]:
            reason = "; ".join(parsed["problems"])
    except (StatsBombFormatError, KeyError, TypeError, ValueError) as e:
        reason = f"{type(e).__name__}: {e}"
    with con:
        if reason is None:
            raw = {e["id"]: e for e in events if e["type"]["name"] == "Shot"}
            for s in parsed["shots"]:
                s["raw"] = zlib.compress(json.dumps(raw[s["shot_id"]], separators=(",", ":"),
                                                    ensure_ascii=False).encode("utf-8"), 9)
            _insert(con, "sb_shots", parsed["shots"])
            _insert(con, "sb_appearances", parsed["appearances"])
            _insert(con, "sb_own_goals", parsed["own_goals"])
        con.execute("UPDATE matches SET status=?, reason=?, events_sha256=?, n_events=?, imported_at=?"
                    " WHERE match_id=?",
                    ("ok" if reason is None else "rejected", reason, hashlib.sha256(body).hexdigest(),
                     len(events), datetime.utcnow().isoformat(timespec="seconds"), row["match_id"]))
    return reason or "ok"


def load_names(con, fetch: Fetcher) -> None:
    """Event files carry full legal names; line-up files add the known name
    ("Luis Alberto Suarez Diaz" -> "Luis Suarez"). Fetch the fewest line-ups
    (greedy set cover, a few KB each) that name everyone who took a shot."""
    squads: dict[int, set] = {}
    for mid, pid in con.execute("SELECT a.match_id, a.player_id FROM sb_appearances a WHERE a.player_id "
                                "IN (SELECT player_id FROM sb_shots)"):
        squads.setdefault(mid, set()).add(pid)
    todo = set().union(*squads.values()) if squads else set()
    todo -= {r[0] for r in con.execute("SELECT player_id FROM sb_names")}
    n0, files = len(todo), 0
    while todo:
        mid = max(squads, key=lambda m: (len(squads[m] & todo), -m))
        if not squads[mid] & todo:
            break
        rows = [(p["player_id"], p["player_name"], p.get("player_nickname"))
                for team in json.loads(fetch.get(f"{RAW}/lineups/{mid}.json")) for p in team["lineup"]]
        with con:
            con.executemany("INSERT OR IGNORE INTO sb_names VALUES (?,?,?)", rows)
        todo -= {r[0] for r in rows}
        squads.pop(mid)
        files += 1
    print(f"names: {n0 - len(todo)} of {n0} shooters named from {files} line-ups", flush=True)


def run(db_path: str = DB_PATH, limit: int | None = None, reviewed: bool = False,
        retry_rejected: bool = False, fetch: Fetcher | None = None, names: bool = True) -> int:
    con = connect(db_path)
    until = blocked_until(con, reviewed)
    if until:
        print(f"Refused earlier; not fetching until {until}")
        return 3
    if reviewed:
        con.execute("DELETE FROM refusals")
        con.commit()
    fetch = fetch or Fetcher()
    try:
        load_fixtures(con, fetch)
        wanted = "('pending','rejected')" if retry_rejected else "('pending')"
        # by date, so an interrupted run leaves every league equally advanced
        cur = con.execute(
            "SELECT match_id, league, date, home_id, away_id, home, away, home_score, away_score "
            f"FROM matches WHERE status IN {wanted} ORDER BY date, match_id")
        cols = [d[0] for d in cur.description]
        todo = [dict(zip(cols, r)) for r in cur.fetchall()]
        if limit is not None:
            todo = todo[:limit]
        t0 = time.monotonic()
        for i, m in enumerate(todo, start=1):
            res = store_match(con, m, fetch.get(f"{RAW}/events/{m['match_id']}.json"))
            if res != "ok":
                print(f"REJECTED {m['match_id']} {m['league']} {m['date']} "
                      f"{m['home']}-{m['away']}: {res}", flush=True)
            if i % 50 == 0 or i == len(todo):
                el = time.monotonic() - t0
                print(f"{i}/{len(todo)} matches, {fetch.bytes / 1e6:.0f} MB, {el / 60:.1f} min, "
                      f"~{el / i * (len(todo) - i) / 60:.0f} min left", flush=True)
        if names and not con.execute("SELECT 1 FROM matches WHERE status='pending'").fetchone():
            load_names(con, fetch)
    except Refused as e:
        n = con.execute("SELECT count(*) FROM refusals").fetchone()[0]
        wait = max(e.retry_after or 0, REFUSAL_WAITS[min(n, len(REFUSAL_WAITS) - 1)])
        nb = (datetime.utcnow() + timedelta(seconds=wait)).isoformat(timespec="seconds")
        con.execute("INSERT INTO refusals VALUES (?,?,?,?)",
                    (datetime.utcnow().isoformat(timespec="seconds"), e.status, e.url, nb))
        con.commit()
        print(f"REFUSED: {e}. Refusal {n + 1}; next try not before {nb} UTC.")
        return 3
    except NetworkLost as e:
        print(f"NETWORK LOST: {e}. Nothing is lost; run again to resume.")
        return 4
    finally:
        status(con)
        con.close()
    return 0


def status(con) -> None:
    print(f"{'league':16}{'ok':>6}{'rejected':>10}{'pending':>9}{'shots':>8}{'goals':>7}{'own':>5}")
    for lg, ok, rej, pend in con.execute(
            "SELECT league, sum(status='ok'), sum(status='rejected'), sum(status='pending') "
            "FROM matches GROUP BY league ORDER BY league").fetchall():
        sh, g = con.execute("SELECT count(*), coalesce(sum(outcome='goal'),0) FROM sb_shots "
                            "JOIN matches USING (match_id) WHERE league=?", (lg,)).fetchone()
        og = con.execute("SELECT count(*) FROM sb_own_goals JOIN matches USING (match_id) "
                         "WHERE league=?", (lg,)).fetchone()[0]
        print(f"{lg:16}{ok:>6}{rej:>10}{pend:>9}{sh:>8}{g:>7}{og:>5}")


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Import StatsBomb 2015/16 shots (local use only)")
    ap.add_argument("--db", default=DB_PATH)
    ap.add_argument("--limit", type=int)
    ap.add_argument("--status", action="store_true")
    ap.add_argument("--retry-rejected", action="store_true")
    ap.add_argument("--reviewed", action="store_true", help="a person has reviewed past refusals")
    a = ap.parse_args(argv)
    if a.status:
        con = connect(a.db)
        status(con)
        con.close()
        return 0
    return run(a.db, a.limit, a.reviewed, a.retry_rejected)


if __name__ == "__main__":
    sys.exit(main())
