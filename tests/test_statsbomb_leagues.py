"""
The published StatsBomb 2015/16 league analysis: aggregates only, and fresh.
===========================================================================
    python tests/test_statsbomb_leagues.py     # or: pytest

Part 1 runs anywhere, on the committed web/public/data/sb-2015-16-leagues.json:
  * the licence boundary (plan §5.000 item 20): every published figure covers
    at least minShots (25) shots; the only text is the exporter's own
    category labels and league names, so no player, team or match is named;
    no field outside the schema;
  * the figures add up: per league, zones + far + penalties never exceed the
    shot total, goals never exceed shots, the four leagues sum to "all".
Part 2 runs where the git-ignored database exists: a fresh export equals the
committed file byte for byte.
"""

from __future__ import annotations

import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import export_statsbomb_leagues as exp  # noqa: E402
import import_statsbomb  # noqa: E402

PUBLISHED = os.path.join(ROOT, "web", "public", "data", "sb-2015-16-leagues.json")
AGG_KEYS = {"matches", "all", "nonPenalty", "penalties", "bigChances", "headers", "zones", "far", "mouth", "by"}
LABELS = (set(exp.SITUATION) | set(exp.BODY) | set(exp.DISTANCE) | set(exp.PATTERN.values())
          | set(exp.TECHNIQUE.values()) | {"Other", "Under pressure", "Not under pressure", "First time",
                                           "After a touch", "One-on-one", "Not one-on-one"})


def run() -> list[str]:
    out, ok = [], True

    def check(name, cond, detail=""):
        nonlocal ok
        ok &= bool(cond)
        out.append(f"  [{'ok' if cond else 'FAIL'}] {name}{(' - ' + str(detail)) if detail != '' else ''}")

    doc = json.load(open(PUBLISHED, encoding="utf-8"))
    m = doc["minShots"]
    check("the floor is 25 shots", m == 25 == exp.MIN_SHOTS, m)
    check("four leagues and their total", set(doc["agg"]) == set(exp.LEAGUES) | {"all"}, sorted(doc["agg"]))

    small, bad_keys, bad_text, bad_sums = [], [], [], []
    for lg, a in doc["agg"].items():
        if set(a) != AGG_KEYS:
            bad_keys.append(lg)
        triples = [a["all"], a["nonPenalty"], a["headers"]] + [t for t in (a["penalties"], a["bigChances"], a["far"]) if t]
        triples += [z[2:] for z in a["zones"]]
        cells = [c[2:] for c in a["mouth"]]
        for d in a["by"]:
            for r in d["rows"]:
                if r[0] not in LABELS:
                    bad_text.append(r[0])
                triples.append(r[1:])
        for t in triples + cells:
            if t[0] < m or t[1] > t[0]:
                small.append((lg, t))
        zone_shots = sum(z[2] for z in a["zones"]) + (a["far"][0] if a["far"] else 0)
        if zone_shots > a["nonPenalty"][0] or a["nonPenalty"][0] + (a["penalties"] or [0])[0] != a["all"][0]:
            bad_sums.append(lg)
    check("every figure covers at least 25 shots (goals never exceed shots)", not small, small[:3])
    check("only the exporter's category labels appear (no names)", not bad_text, bad_text[:5])
    check("no field outside the schema", not bad_keys, bad_keys)
    check("zones, penalties and totals add up", not bad_sums, bad_sums)
    total = [sum(doc["agg"][lg]["all"][k] for lg in exp.LEAGUES) for k in (0, 1)]
    check("the four leagues sum to the total", total == doc["agg"]["all"]["all"][:2], total)
    check("the StatsBomb logo ships with it", os.path.exists(os.path.join(ROOT, "web", "public", doc["logo"])))

    if os.path.exists(import_statsbomb.DB_PATH):
        tmp = os.path.join(tempfile.mkdtemp(prefix="fes-sbl-"), "sb.json")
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
    print("StatsBomb 2015/16 published league analysis")
    print("\n".join(lines))
    return 0 if lines[-1] == "PASS" else 1


def test_statsbomb_leagues():
    assert main() == 0


if __name__ == "__main__":
    sys.exit(main())
