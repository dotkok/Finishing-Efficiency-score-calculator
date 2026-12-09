"""
The 2026/27 update, in one command (plan sections 9.11 and 9.12).
====================================================================
    python update_2026.py            # fetch -> build -> validate -> publish
    python update_2026.py --dry-run  # everything but the publish

On the portfolio this runs every day by itself (.github/workflows/fes-daily.yml
in the site's repo), which saves the season to the site's database. By hand:

1. fetch_bzzoiro.py tops up the raw cache (about 150 requests a day).
2. build_bzzoiro_season.py rebuilds the season tables and prints its report.
3. publish_snapshot.py --season 2026 exports, validates and, only on a pass,
   replaces web/public/data/2026/. A failing candidate changes nothing.
   That folder is git-ignored: this repo is public, and the source's licence
   lets us display its data, not pass it on.

Then rebuild the app (cd web && npm run build) and copy web/dist into the
portfolio's public/artifacts/fes/, as for every release.
"""

from __future__ import annotations

import argparse
import sys

import build_bzzoiro_season
import fetch_bzzoiro
import publish_snapshot


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Fetch, build, validate and publish 2026/27")
    ap.add_argument("--dry-run", action="store_true", help="validate the candidate, publish nothing")
    a = ap.parse_args(argv)
    code = fetch_bzzoiro.main([])
    if code == 2:
        print("The fetch stopped at the daily budget; publishing nothing until it completes.")
        return 2
    if code:
        return code
    print()
    if build_bzzoiro_season.main([]):
        return 1
    print()
    return publish_snapshot.main(["--season", "2026"] + (["--dry-run"] if a.dry_run else []))


if __name__ == "__main__":
    sys.exit(main())
