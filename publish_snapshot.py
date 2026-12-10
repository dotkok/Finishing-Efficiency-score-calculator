"""
Publish a new static snapshot ONLY if it passes validation.
===========================================================
    python publish_snapshot.py                # data.db -> staging -> validate -> live
    python publish_snapshot.py --dry-run      # validate the candidate, change nothing
    python publish_snapshot.py --season 2026  # the Bzzoiro cache -> web/public/data/2026/
    python publish_snapshot.py --season 2026-europe   # its European competitions

1. export_snapshot.export() writes the candidate to a staging folder.
2. validate_snapshot.validate() checks it against the LIVE snapshot (as the
   "previous") and the reviewed known-issues file.
3. On PASS the candidate's files replace the live ones. On FAIL nothing in
   web/public/data is touched, so the app keeps serving its last good data.

This is the rule the Dash app never had: its startup fetch wrote straight
into the data the site was serving, so a failed or partial fetch (or an
outage, like Understat's from November 2026) showed visitors an empty board.
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
import tempfile

import export_snapshot
import validate_snapshot

LIVE = validate_snapshot.LIVE_DIR

# Seasons with their own database and live folder. 2026/27 has no reviewed
# known-issues file: its builder reconciles by construction, so any finding
# is new.
SEASONS = {
    "2026": {"db": os.path.join(export_snapshot.BASE_DIR, "data", "bzzoiro", "bzzoiro.db"),
             "live": os.path.join(LIVE, "2026"), "baseline": None},
    "2026-europe": {"db": os.path.join(export_snapshot.BASE_DIR, "data", "bzzoiro", "europe.db"),
                    "live": os.path.join(LIVE, "2026-europe"), "baseline": None},
}


def _replace_dir(src: str, dst: str) -> None:
    """Swap a folder in: copy beside it, then rename, so a crash leaves one whole folder."""
    new, old = dst + ".new", dst + ".old"
    shutil.rmtree(new, ignore_errors=True)
    shutil.rmtree(old, ignore_errors=True)
    shutil.copytree(src, new)
    if os.path.exists(dst):
        os.replace(dst, old)
    os.replace(new, dst)
    shutil.rmtree(old, ignore_errors=True)


def publish(dry_run: bool = False, baseline_path: str | None = validate_snapshot.BASELINE,
            db_path: str = export_snapshot.DB_PATH, live: str = LIVE) -> int:
    stage = tempfile.mkdtemp(prefix="fes-stage-")
    try:
        res = export_snapshot.export(db_path=db_path, out_dir=stage)
        m = res["meta"]
        print(f"candidate: {m['seasonLabel']}, fetched {m['fetchedAt']}, "
              f"{m['counts']['players']} players, {m['counts']['shots']} shots")
        previous = live if os.path.exists(os.path.join(live, "meta.json")) else None
        rep = validate_snapshot.validate(stage, previous,
                                         validate_snapshot.load_baseline(baseline_path))
        print(rep.text())
        fails = rep.count("FAIL")
        if fails:
            print(f"NOT PUBLISHED: {fails} failing check(s). The live snapshot is unchanged.")
            return 1
        if dry_run:
            print("PASS (dry run): nothing was published.")
            return 0
        os.makedirs(live, exist_ok=True)
        # folders first (per-player shots), meta.json last: the app reads meta
        # first, so it never points at files that are not there yet
        names = sorted(os.listdir(stage), key=lambda n: (not os.path.isdir(os.path.join(stage, n)),
                                                          n == "meta.json", n))
        for name in names:
            if os.path.isdir(os.path.join(stage, name)):
                _replace_dir(os.path.join(stage, name), os.path.join(live, name))
                continue
            # copy to a temp name, then replace: a crash mid-way leaves either
            # the old file or the new one, never half of one
            tmp = os.path.join(live, f".{name}.new")
            shutil.copyfile(os.path.join(stage, name), tmp)
            os.replace(tmp, os.path.join(live, name))
        print(f"PUBLISHED {len(names)} entries to {live} "
              f"({rep.count('WARN')} warnings, listed above).")
        return 0
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Validate, then publish, a FES snapshot.")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--baseline", default=None,
                   help="known-issues file (default: the season's own; 2025/26 uses snapshot-known-issues.json)")
    p.add_argument("--season", choices=sorted(SEASONS), help="publish a season with its own database")
    args = p.parse_args(argv)
    if args.season:
        s = SEASONS[args.season]
        return publish(args.dry_run, args.baseline or s["baseline"], s["db"], s["live"])
    return publish(args.dry_run, args.baseline or validate_snapshot.BASELINE)


if __name__ == "__main__":
    sys.exit(main())
