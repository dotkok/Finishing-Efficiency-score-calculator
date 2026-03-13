"""
Data Fetch Scheduler
====================
Runs the dual-source data fetcher daily at 06:00 UTC.

Usage:
    # Standalone — runs the scheduler in the foreground
    python scheduler.py

    # Manual one-off fetch
    python scheduler.py --now

    # Importable — call start_scheduler() from app.py
"""

from __future__ import annotations

import os
import sys
import logging
import argparse

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

log = logging.getLogger("scheduler")

# ─── Fetch wrapper ────────────────────────────────────────────────────────────


def _run_fetch_job():
    """Import and execute the data fetcher pipeline."""
    try:
        from data_fetcher import run_fetch
        run_fetch()
    except Exception as exc:
        log.error("Scheduled fetch failed: %s", exc, exc_info=True)


# ─── Public API ───────────────────────────────────────────────────────────────

_scheduler: BackgroundScheduler | None = None


def start_scheduler() -> BackgroundScheduler:
    """Start the background scheduler (idempotent — safe to call multiple times)."""
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        return _scheduler

    _scheduler = BackgroundScheduler(daemon=True)
    _scheduler.add_job(
        _run_fetch_job,
        trigger=CronTrigger(hour=6, minute=0, timezone="UTC"),
        id="daily_fetch",
        name="Daily data fetch (06:00 UTC)",
        replace_existing=True,
    )
    _scheduler.start()
    log.info("Scheduler started — next fetch at 06:00 UTC daily.")
    return _scheduler


def run_now():
    """Trigger an immediate fetch (blocking)."""
    log.info("Manual fetch triggered.")
    _run_fetch_job()


# ─── CLI ──────────────────────────────────────────────────────────────────────


if __name__ == "__main__":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
        datefmt="%H:%M:%S",
    )

    parser = argparse.ArgumentParser(description="Schedule or trigger data fetches.")
    parser.add_argument("--now", action="store_true",
                        help="Run a fetch immediately and exit.")
    args = parser.parse_args()

    if args.now:
        run_now()
        sys.exit(0)

    # Foreground mode: start scheduler and block
    print("\n  Scheduler running — fetches daily at 06:00 UTC.")
    print("  Press Ctrl+C to stop.\n")
    sched = start_scheduler()

    try:
        # Keep the main thread alive
        import time
        while True:
            time.sleep(60)
    except (KeyboardInterrupt, SystemExit):
        sched.shutdown()
        print("Scheduler stopped.")
