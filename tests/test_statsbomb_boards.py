"""
The published StatsBomb 2015/16 boards: analysis only, and correct.
===================================================================
    python tests/test_statsbomb_boards.py     # or: pytest

Part 1 runs anywhere, on the committed web/public/data/sb-2015-16.json:
the licence boundary (only the analysis columns; every value a score, a rank
or a 0-1 component, never a count), ranks 1..n in order, the logo present.
Part 2 runs where the git-ignored database exists: a fresh export equals the
committed file byte for byte, so a stale publish fails here.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import export_statsbomb_boards as exp  # noqa: E402
import import_statsbomb  # noqa: E402

PUBLISHED = os.path.join(ROOT, "web", "public", "data", "sb-2015-16.json")
FORBIDDEN = {"Gls", "xG", "Sh", "npxG", "npg", "Games", "Time", "xA", "SoT", "BC", "BC_Goals", "BCM",
             "np:G-xG", "x", "y", "_us_id"}


def run() -> list[str]:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + str(detail)) if detail != '' else ''}")

    doc = json.load(open(PUBLISHED, encoding="utf-8"))
    cols = doc["cols"]
    check("only analysis columns are published", set(cols) == exp.ALLOWED and not (set(cols) & FORBIDDEN), cols)
    i = {c: k for k, c in enumerate(cols)}
    bad_values, bad_ranks = 0, []
    for key, b in doc["boards"].items():
        ranks = [r[i["Rank"]] for r in b["rows"]]
        if ranks != list(range(1, len(ranks) + 1)) or b["n"] != len(ranks):
            bad_ranks.append(key)
        for r in b["rows"]:
            fes, pct = r[i["FES"]], r[i["Percentile"]]
            comps = [r[i[c]] for c in ("WGP", "SSQ", "CE", "BCC")]
            if not (0 <= fes <= 10 and 0 <= pct <= 100 and all(0 <= c <= 1 for c in comps)):
                bad_values += 1
    check("every value is a score, a percentile or a 0-1 component", bad_values == 0, bad_values)
    check("each board ranks 1..n", not bad_ranks, bad_ranks)
    check("the StatsBomb logo ships with it",
          os.path.exists(os.path.join(ROOT, "web", "public", doc["logo"])), doc["logo"])
    check("ten boards: forwards and all outfield, all leagues and each", len(doc["boards"]) == 10)

    if os.path.exists(import_statsbomb.DB_PATH):
        tmp = os.path.join(tempfile.mkdtemp(prefix="fes-sbb-"), "sb.json")
        keep, exp.OUT = exp.OUT, tmp
        try:
            exp.main()
        finally:
            exp.OUT = keep
        check("a fresh export equals the published file", open(tmp, "rb").read() == open(PUBLISHED, "rb").read())
    else:
        out.append("  [skip] no local StatsBomb database: the freshness check needs it")

    out.append("PASS" if ok else "FAIL")
    return out


def main() -> int:
    import contextlib
    import io
    with contextlib.redirect_stdout(io.StringIO()):
        lines = run()
    print("StatsBomb 2015/16 published boards")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_statsbomb_boards():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
