"""
StatsBomb 2015/16 -> ready-made boards for the public app (analysis only).
=========================================================================
    python export_statsbomb_boards.py      # writes web/public/data/sb-2015-16.json

S2, decided by the user 2026-12-03 ("Add it to the app"): the app shows the
2015/16 season as SCORES AND RANKS only, with the StatsBomb logo. The
StatsBomb Public Data User Agreement forbids providing the data itself to
third parties (1.2.1) and allows publishing analysis with the logo (1.4), for
non-commercial use (1.2.2).

So the boards carry, per player: name, club, league, rank, FES, percentile
and the four normalised components (WGP, SSQ, CE, BCC, each 0-1 within its
board). No goals, xG, shots, minutes or shot locations ever leave the local
database, and the export refuses to write if a column outside ALLOWED appears.

Every FES score is relative to its population, and the app cannot re-score
2015/16 (it has no totals), so the populations are fixed here: forwards, and
all outfield players, with more than 20 shots (D4), across the four complete
leagues and in each league. Scored by fes_engine, the code the Understat
season uses.
"""

from __future__ import annotations

import json
import logging
import os
import sys
import warnings

import import_statsbomb

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(BASE_DIR, "web", "public", "data", "sb-2015-16.json")
FLOOR = 20
COLS = ["Player", "Squad", "League", "Rank", "FES", "Percentile", "WGP", "SSQ", "CE", "BCC"]
ALLOWED = set(COLS)
POSITIONS = {"F": ["F"], "FMD": ["F", "M", "D"]}
POS_LABEL = {"F": "Forwards", "FMD": "All outfield players"}


def boards(db_path: str = import_statsbomb.DB_PATH) -> dict:
    logging.disable(logging.CRITICAL)
    warnings.filterwarnings("ignore")
    import fes_engine
    keep, fes_engine.PERSISTENT_DB = fes_engine.PERSISTENT_DB, db_path
    try:
        store = fes_engine.DataStore()
    finally:
        fes_engine.PERSISTENT_DB = keep
    leagues = sorted(store.all_leagues())
    out = {}
    for pk, positions in POSITIONS.items():
        for lg in [None] + leagues:
            df = store.query_players(positions=positions, leagues=[lg] if lg else None, min_shots=FLOOR)
            b = fes_engine.add_rank_and_percentile(fes_engine.calculate_efficiency(df))
            rows = []
            for _, r in b.iterrows():
                rows.append([r["Player"], r["Squad"], r["League"], int(r["Rank"]),
                             round(float(r["Finishing Efficiency"]), 2), round(float(r["Percentile"]), 1),
                             *[round(float(r[c]), 3) for c in ("WGP", "SSQ", "CE", "BCC")]])
            key = f"{pk}|{lg or 'all'}"
            out[key] = {"positions": pk, "league": lg, "label": f"{POS_LABEL[pk]}, {lg or 'all four leagues'}",
                        "n": len(rows), "rows": rows}
    return {"leagues": leagues, "boards": out}


def main() -> int:
    if not os.path.exists(import_statsbomb.DB_PATH):
        print(f"no StatsBomb database at {import_statsbomb.DB_PATH}; run import_statsbomb.py and "
              "build_statsbomb_season.py first")
        return 1
    b = boards()
    if set(COLS) - ALLOWED or len(COLS) != len(ALLOWED):
        raise SystemExit("refusing: a column outside the analysis-only set")
    doc = {
        "schema": 1,
        "season": 2015,
        "seasonLabel": "2015/16",
        "source": "StatsBomb",
        "credit": "Data: StatsBomb (open data). Analysis by Dotkok.",
        "logo": "brand/statsbomb-logo-640.png",
        "licence": ("Analysis only, under the StatsBomb Public Data User Agreement: scores and ranks are "
                    "published, the underlying data is not (1.2.1); non-commercial (1.2.2)."),
        "floor": FLOOR,
        "notes": ["The Bundesliga is not here: the release holds only Leverkusen's 34 matches.",
                  "Ligue 1 is 377 of its 380 matches.",
                  "StatsBomb's xG sees the keeper and defenders, so 2015/16 scores are not comparable "
                  "with 2025/26 (Understat) scores."],
        "cols": COLS,
        **b,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, separators=(",", ":"))
    sizes = ", ".join(f"{k} {v['n']}" for k, v in b["boards"].items())
    print(f"wrote {OUT}: {len(b['boards'])} boards ({sizes})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
