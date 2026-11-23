"""
Publish a new static snapshot ONLY if it passes validation.
===========================================================
    python publish_snapshot.py            # data.db -> staging -> validate -> live
    python publish_snapshot.py --dry-run  # validate the candidate, change nothing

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


def publish(dry_run: bool = False, baseline_path: str = validate_snapshot.BASELINE) -> int:
    stage = tempfile.mkdtemp(prefix="fes-stage-")
    try:
        res = export_snapshot.export(out_dir=stage)
        m = res["meta"]
        print(f"candidate: {m['seasonLabel']}, fetched {m['fetchedAt']}, "
              f"{m['counts']['players']} players, {m['counts']['shots']} shots")
        previous = LIVE if os.path.exists(os.path.join(LIVE, "meta.json")) else None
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
        os.makedirs(LIVE, exist_ok=True)
        names = sorted(os.listdir(stage))
        for name in names:
            # copy to a temp name, then replace: a crash mid-way leaves either
            # the old file or the new one, never half of one
            tmp = os.path.join(LIVE, f".{name}.new")
            shutil.copyfile(os.path.join(stage, name), tmp)
            os.replace(tmp, os.path.join(LIVE, name))
        print(f"PUBLISHED {len(names)} files to {LIVE} "
              f"({rep.count('WARN')} warnings, listed above).")
        return 0
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Validate, then publish, a FES snapshot.")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--baseline", default=validate_snapshot.BASELINE)
    args = p.parse_args(argv)
    return publish(args.dry_run, args.baseline)


if __name__ == "__main__":
    sys.exit(main())
