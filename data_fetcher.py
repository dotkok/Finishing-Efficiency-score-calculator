from __future__ import annotations

"""
Dual-Source Data Fetcher
========================
Fetches player shooting stats from Understat (primary) and API-Football
(validation), merges them, and writes the result to a persistent SQLite
database (data.db) that the Dash app reads.

Usage:
    # One-off fetch (requires API_FOOTBALL_KEY env var for dual-source)
    python data_fetcher.py

    # Understat-only mode (no API key needed)
    python data_fetcher.py --understat-only
"""

import os
import sys
import asyncio
import sqlite3
import logging
import argparse
from datetime import datetime
from difflib import SequenceMatcher
from unicodedata import normalize

import aiohttp
import pandas as pd

# ─── Configuration ────────────────────────────────────────────────────────────

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "data.db")

# Mapping: internal key → (display name, Understat key, API-Football league ID)
LEAGUES = {
    "premier_league": ("Premier League", "epl",        39),
    "la_liga":        ("La Liga",        "La_Liga",    140),
    "bundesliga":     ("Bundesliga",     "Bundesliga",  78),
    "serie_a":        ("Serie A",        "Serie_A",    135),
    "ligue_1":        ("Ligue 1",        "Ligue_1",     61),
}

API_FOOTBALL_BASE = "https://v3.football.api-sports.io"

log = logging.getLogger("data_fetcher")


# ─── Helpers ──────────────────────────────────────────────────────────────────


def current_season() -> int:
    """Return the Understat season year (e.g. 2025 for the 2025/26 season)."""
    now = datetime.utcnow()
    return now.year if now.month >= 8 else now.year - 1


def _normalise_name(name: str) -> str:
    """Lowercase, strip accents, collapse whitespace for fuzzy matching."""
    nfkd = normalize("NFKD", name)
    ascii_only = nfkd.encode("ascii", "ignore").decode("ascii")
    return " ".join(ascii_only.lower().split())


def _similarity(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio()


# ─── Understat fetcher ────────────────────────────────────────────────────────


async def _fetch_understat_league(session, us_key: str, season: int) -> list[dict]:
    """Fetch all players for one league/season from Understat."""
    from understat import Understat

    understat = Understat(session)
    players = await understat.get_league_players(us_key, season)
    return players


async def fetch_understat(season: int) -> pd.DataFrame:
    """Fetch all three leagues from Understat and return a unified DataFrame."""
    rows = []
    async with aiohttp.ClientSession() as session:
        for key, (display, us_key, _) in LEAGUES.items():
            log.info("Understat: fetching %s (season %d)…", display, season)
            try:
                players = await _fetch_understat_league(session, us_key, season)
            except Exception as exc:
                log.error("Understat %s failed: %s", display, exc)
                continue

            for p in players:
                rows.append({
                    "Player":      p.get("player_name", ""),
                    "Squad":       p.get("team_title", ""),
                    "League":      display,
                    "Pos":         p.get("position", ""),
                    "Gls":         int(p.get("goals", 0)),
                    "xG":          float(p.get("xG", 0)),
                    "Sh":          int(p.get("shots", 0)),
                    "npxG":        float(p.get("npxG", 0)),
                    "npg":         int(p.get("npg", 0)),
                    "Games":       int(p.get("games", 0)),
                    "Time":        int(p.get("time", 0)),
                    "xA":          float(p.get("xA", 0)),
                    "_us_id":      str(p.get("id", "")),
                    "_source":     "understat",
                    "_league_key": key,
                    "_norm_name":  _normalise_name(p.get("player_name", "")),
                    "_norm_team":  _normalise_name(p.get("team_title", "")),
                })
            log.info("  → %d players", len(players))

    return pd.DataFrame(rows)


# ─── Shot-level enrichment (SoT, Big Chances from Understat) ──────────────────

BIG_CHANCE_XG_THRESHOLD = 0.35   # shots with xG above this are "big chances"
MAX_CONCURRENT_SHOTS    = 8      # parallel requests to Understat


async def _fetch_player_shots(session, us: "Understat", player_id: str,
                              season: int) -> tuple:
    """Fetch a single player's shots. Returns (aggregates_dict, raw_shots_list)."""
    try:
        shots = await us.get_player_shots(
            player_id, {"season": str(season)}
        )
    except Exception:
        return ({"_us_id": player_id}, [])

    sot = 0
    bc = 0     # big chances (xG >= threshold)
    bc_goals = 0  # goals from big chances
    bcm = 0    # big chances missed
    raw_rows = []

    for s in shots:
        result = s.get("result", "")
        # An own goal is listed in the SCORER'S shot list (result "OwnGoal",
        # xG 0, at his own goal line) but is not one of his attempts and is not
        # in his season "shots" total. It used to fall through the outcome map
        # below as a "miss", so 84 players' shot lists ran one longer than their
        # season row and every shot map drew the own goal as a miss at the
        # wrong end (found 2026-11-23 by reconciling shots against season rows).
        if result == "OwnGoal":
            continue
        xg = float(s.get("xG", 0))

        # Shots on target: Goal or SavedShot
        if result in ("Goal", "SavedShot"):
            sot += 1

        # Big chance classification
        if xg >= BIG_CHANCE_XG_THRESHOLD:
            bc += 1
            if result == "Goal":
                bc_goals += 1
            else:
                bcm += 1

        # Map Understat result to simplified outcome
        outcome_map = {"Goal": "goal", "SavedShot": "saved",
                       "MissedShots": "miss", "BlockedShot": "blocked",
                       "ShotOnPost": "post"}
        if result not in outcome_map:
            # never silently relabel an outcome we do not recognise
            log.warning("Unknown Understat shot result %r for player %s; stored as 'miss'",
                        result, player_id)

        raw_rows.append({
            "player_id": player_id,
            "shot_id":   s.get("id", ""),
            "x":         float(s.get("X", 0)),
            "y":         float(s.get("Y", 0)),
            "xG":        xg,
            "outcome":   outcome_map.get(result, "miss"),
            "on_target":  1 if result in ("Goal", "SavedShot") else 0,
            "minute":    int(s.get("minute", 0)),
            "situation": s.get("situation", ""),
            "shot_type": s.get("shotType", ""),
            "match_id":  s.get("match_id", ""),
            "date":      s.get("date", ""),
        })

    agg = {
        "_us_id":    player_id,
        "SoT":       sot,
        "BC":        bc,
        "BC_Goals":  bc_goals,
        "BCM":       bcm,
    }
    return (agg, raw_rows)


async def enrich_with_shots(df: pd.DataFrame, season: int) -> tuple:
    """Enrich the player DataFrame with shot-level stats (SoT, BC, BCM).

    Returns (enriched_df, all_raw_shots_list).
    Only fetches for players with Sh > 0 and non-GK positions.
    Uses a semaphore to limit concurrent requests.
    """
    from understat import Understat

    eligible = df[(df["Sh"] > 0) & (~df["Pos"].str.contains("GK", na=False))]
    player_ids = eligible["_us_id"].dropna().unique().tolist()

    if not player_ids:
        log.info("No players eligible for shot enrichment.")
        return df, []

    log.info("Shot enrichment: fetching %d players (concurrency=%d)…",
             len(player_ids), MAX_CONCURRENT_SHOTS)

    sem = asyncio.Semaphore(MAX_CONCURRENT_SHOTS)
    agg_results = []
    all_raw_shots = []

    async def _limited(session, us, pid):
        async with sem:
            return await _fetch_player_shots(session, us, pid, season)

    async with aiohttp.ClientSession() as session:
        us = Understat(session)
        tasks = [_limited(session, us, pid) for pid in player_ids]

        done = 0
        for coro in asyncio.as_completed(tasks):
            agg, raw = await coro
            agg_results.append(agg)
            all_raw_shots.extend(raw)
            done += 1
            if done % 100 == 0:
                log.info("  → %d / %d players fetched", done, len(player_ids))

    log.info("Shot enrichment complete: %d players, %d total shots.",
             len(agg_results), len(all_raw_shots))

    # Merge aggregates back into the DataFrame
    shot_df = pd.DataFrame(agg_results)
    if shot_df.empty:
        return df, all_raw_shots

    # Drop any existing shot columns to avoid conflicts
    for col in ["SoT", "BC", "BC_Goals", "BCM"]:
        if col in df.columns:
            df = df.drop(columns=[col])

    df = df.merge(shot_df, on="_us_id", how="left")
    return df, all_raw_shots


# ─── API-Football fetcher ─────────────────────────────────────────────────────


def _apif_headers() -> dict:
    key = os.environ.get("API_FOOTBALL_KEY", "")
    if not key:
        raise EnvironmentError("API_FOOTBALL_KEY env var is not set")
    return {"x-apisports-key": key}


def _apif_get(endpoint: str, params: dict) -> dict:
    """Make a single GET request to API-Football."""
    import requests

    url = f"{API_FOOTBALL_BASE}/{endpoint}"
    resp = requests.get(url, headers=_apif_headers(), params=params, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    if data.get("errors"):
        log.warning("API-Football errors: %s", data["errors"])
    return data


def fetch_apif_league(league_id: int, season: int, display: str) -> list[dict]:
    """Fetch player stats for one league from API-Football.

    Uses the /players endpoint with pagination.  Free tier allows 100
    requests/day — 3 leagues × ~10-15 pages each ≈ 30-45 requests, well
    within limits.
    """
    rows = []
    page = 1
    total_pages = 1

    while page <= total_pages:
        log.info("API-Football: %s page %d/%d…", display, page, total_pages)
        data = _apif_get("players", {
            "league": league_id,
            "season": season,
            "page":   page,
        })

        paging = data.get("paging", {})
        total_pages = paging.get("total", 1)

        for entry in data.get("response", []):
            player = entry.get("player", {})
            stats_list = entry.get("statistics", [])
            if not stats_list:
                continue
            stats = stats_list[0]  # first stat block is for the queried league

            goals_data = stats.get("goals", {})
            shots_data = stats.get("shots", {})
            games_data = stats.get("games", {})

            rows.append({
                "Player":   player.get("name", ""),
                "Squad":    (stats.get("team") or {}).get("name", ""),
                "Pos":      (games_data.get("position") or "")[:2].upper(),
                "Gls":      int(goals_data.get("total") or 0),
                "Sh":       int(shots_data.get("total") or 0),
                "SoT":      int(shots_data.get("on") or 0),
                "Minutes":  int(games_data.get("minutes") or 0),
                "League":   display,
            })

        page += 1

    return rows


def fetch_api_football(season: int) -> pd.DataFrame:
    """Fetch all three leagues from API-Football."""
    rows = []
    for key, (display, _, league_id) in LEAGUES.items():
        try:
            league_rows = fetch_apif_league(league_id, season, display)
            for r in league_rows:
                r["_league_key"] = key
                r["_norm_name"] = _normalise_name(r["Player"])
                r["_norm_team"] = _normalise_name(r["Squad"])
            rows.extend(league_rows)
            log.info("  → %d players from API-Football %s", len(league_rows), display)
        except EnvironmentError:
            raise
        except Exception as exc:
            log.error("API-Football %s failed: %s", display, exc)

    return pd.DataFrame(rows)


# ─── Merge / reconciliation ──────────────────────────────────────────────────


def merge_sources(us_df: pd.DataFrame, apif_df: pd.DataFrame) -> pd.DataFrame:
    """Merge Understat (primary) with API-Football (validation).

    For each Understat player, attempt to find the matching API-Football
    row by normalised name + team similarity.  Log warnings when goals or
    shots diverge significantly.
    """
    if apif_df.empty:
        log.info("No API-Football data — using Understat only.")
        return us_df

    # Build lookup: (norm_name, league_key) → apif row
    apif_lookup: dict[tuple, dict] = {}
    for _, row in apif_df.iterrows():
        k = (row["_norm_name"], row["_league_key"])
        apif_lookup[k] = row.to_dict()

    match_count = 0
    mismatch_goals = 0
    mismatch_shots = 0

    apif_gls_col = []
    apif_sh_col = []
    apif_sot_col = []

    for _, us_row in us_df.iterrows():
        us_key = (us_row["_norm_name"], us_row["_league_key"])

        # Exact name match first
        apif_row = apif_lookup.get(us_key)

        # Fuzzy fallback: try matching within same league by name similarity
        if apif_row is None:
            best_sim = 0.0
            best_row = None
            for (aname, aleague), arow in apif_lookup.items():
                if aleague != us_row["_league_key"]:
                    continue
                sim = _similarity(us_row["_norm_name"], aname)
                team_sim = _similarity(us_row["_norm_team"], arow["_norm_team"])
                combined = 0.7 * sim + 0.3 * team_sim
                if combined > best_sim and combined > 0.75:
                    best_sim = combined
                    best_row = arow
            apif_row = best_row

        if apif_row is not None:
            match_count += 1
            apif_gls_col.append(apif_row.get("Gls", None))
            apif_sh_col.append(apif_row.get("Sh", None))
            apif_sot_col.append(apif_row.get("SoT", None))

            # Check divergence
            gls_diff = abs(us_row["Gls"] - (apif_row.get("Gls") or 0))
            sh_diff = abs(us_row["Sh"] - (apif_row.get("Sh") or 0))
            if gls_diff > 2:
                mismatch_goals += 1
                log.warning(
                    "Goals mismatch: %s (%s) — Understat: %d, API-Football: %d",
                    us_row["Player"], us_row["Squad"], us_row["Gls"],
                    apif_row.get("Gls", 0),
                )
            if sh_diff > 5:
                mismatch_shots += 1
                log.warning(
                    "Shots mismatch: %s (%s) — Understat: %d, API-Football: %d",
                    us_row["Player"], us_row["Squad"], us_row["Sh"],
                    apif_row.get("Sh", 0),
                )
        else:
            apif_gls_col.append(None)
            apif_sh_col.append(None)
            apif_sot_col.append(None)

    merged = us_df.copy()
    merged["apif_Gls"] = apif_gls_col
    merged["apif_Sh"] = apif_sh_col
    merged["SoT"] = apif_sot_col  # Understat doesn't have SoT, take from APIF

    log.info(
        "Merge complete: %d/%d matched, %d goal mismatches, %d shot mismatches",
        match_count, len(us_df), mismatch_goals, mismatch_shots,
    )
    return merged


# ─── Database writer ──────────────────────────────────────────────────────────

# Columns to persist (superset of what app.py needs)
DB_COLUMNS = [
    "Player", "Squad", "League", "Pos", "Gls", "xG", "Sh", "npxG", "npg",
    "Games", "Time", "xA", "SoT", "BC", "BC_Goals", "BCM",
    "apif_Gls", "apif_Sh", "_league_key", "_us_id",
]


def write_to_db(df: pd.DataFrame, raw_shots: list = None, db_path: str = DB_PATH):
    """Write the merged DataFrame + raw shots to a persistent SQLite database."""
    out = df[[c for c in DB_COLUMNS if c in df.columns]].copy()

    # Per-90 base
    out["90s"] = (out["Time"] / 90.0).round(2) if "Time" in out.columns else 0.0

    # Shooting ratios
    out["npxG/Sh"] = out.apply(
        lambda r: round(r["npxG"] / r["Sh"], 4) if r["Sh"] > 0 else 0.0, axis=1)
    out["G-xG"]    = (out["Gls"] - out["xG"]).round(3)
    out["G/Sh"]    = out.apply(
        lambda r: round(r["Gls"] / r["Sh"], 4) if r["Sh"] > 0 else 0.0, axis=1)
    out["Sh/90"]   = out.apply(
        lambda r: round(r["Sh"]  / r["90s"], 2) if r["90s"] > 0 else 0.0, axis=1)

    # Columns that need SoT (from API-Football merge)
    if "SoT" in out.columns:
        out["SoT%"]   = out.apply(
            lambda r: round(r["SoT"] / r["Sh"] * 100, 1)
            if (r["Sh"] > 0 and pd.notna(r["SoT"])) else None, axis=1)
        out["G/SoT"]  = out.apply(
            lambda r: round(r["Gls"] / r["SoT"], 4)
            if (r["SoT"] and r["SoT"] > 0 and pd.notna(r["SoT"])) else None, axis=1)
        out["SoT/90"] = out.apply(
            lambda r: round(r["SoT"] / r["90s"], 2)
            if (r["90s"] > 0 and pd.notna(r["SoT"])) else None, axis=1)

    # Non-penalty goal differential
    if "npg" in out.columns and "npxG" in out.columns:
        out["np:G-xG"] = (out["npg"] - out["npxG"]).round(3)

    # Track when data was last updated
    out["_updated_at"] = datetime.utcnow().isoformat()

    conn = sqlite3.connect(db_path)
    out.to_sql("players", conn, if_exists="replace", index=False)

    # Write raw shot-level data for shot maps
    if raw_shots:
        shots_df = pd.DataFrame(raw_shots)
        shots_df.to_sql("player_shots", conn, if_exists="replace", index=False)
        log.info("Wrote %d shot records to player_shots table", len(shots_df))

    # Indexes for fast filtering
    cur = conn.cursor()
    cur.execute("CREATE INDEX IF NOT EXISTS idx_pos ON players(Pos)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_league ON players(League)")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_squad ON players(Squad)")
    if raw_shots:
        cur.execute("CREATE INDEX IF NOT EXISTS idx_shots_pid ON player_shots(player_id)")
    conn.commit()
    conn.close()

    log.info("Wrote %d rows to %s", len(out), db_path)


# ─── Main pipeline ────────────────────────────────────────────────────────────


def _run_async(coro):
    """Run a coroutine safely from any thread on any platform."""
    # Always create a fresh event loop — avoids Windows ProactorEventLoop
    # issues when called from a non-main thread (e.g. background refresh).
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


def run_fetch(understat_only: bool = False):
    """Execute the full fetch-merge-write pipeline."""
    season = current_season()
    log.info("Starting data fetch for %d/%d season…", season, season + 1)

    # 1. Fetch from Understat (always)
    us_df = _run_async(fetch_understat(season))
    log.info("Understat total: %d players", len(us_df))

    if us_df.empty:
        log.error("No data from Understat — aborting.")
        return False

    # 2. Fetch from API-Football (if key is available and not --understat-only)
    apif_df = pd.DataFrame()
    if not understat_only:
        api_key = os.environ.get("API_FOOTBALL_KEY", "")
        if api_key:
            try:
                apif_df = fetch_api_football(season)
                log.info("API-Football total: %d players", len(apif_df))
            except EnvironmentError:
                log.warning("API_FOOTBALL_KEY not set — skipping API-Football.")
            except Exception as exc:
                log.error("API-Football fetch failed: %s", exc)
        else:
            log.info("No API_FOOTBALL_KEY — running Understat-only mode.")

    # 3. Merge
    merged = merge_sources(us_df, apif_df)

    # 4. Enrich with shot-level data (SoT, Big Chances, raw shots for maps)
    merged, raw_shots = _run_async(enrich_with_shots(merged, season))

    # 5. Write to DB (players table + player_shots table)
    write_to_db(merged, raw_shots=raw_shots)

    log.info("✓ Data fetch complete.")
    return True


# ─── CLI ──────────────────────────────────────────────────────────────────────


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
        datefmt="%H:%M:%S",
    )

    parser = argparse.ArgumentParser(description="Fetch scoring data from Understat + API-Football.")
    parser.add_argument("--understat-only", action="store_true",
                        help="Skip API-Football (no API key needed).")
    args = parser.parse_args()

    success = run_fetch(understat_only=args.understat_only)
    sys.exit(0 if success else 1)
