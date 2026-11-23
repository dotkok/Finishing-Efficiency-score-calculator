"""
Derived columns of the `players` table, defined once.
=====================================================
data_fetcher.write_to_db and merge_sources.py both call add_derived(), so a
merged row's ratios are computed exactly as a fetched row's are. (These
formulas used to live only inside write_to_db; a second copy in the merge
is how the two would drift.)
"""

from __future__ import annotations

import pandas as pd


def add_derived(out: pd.DataFrame) -> pd.DataFrame:
    """Adds 90s, npxG/Sh, G-xG, G/Sh, Sh/90, SoT%, G/SoT, SoT/90, np:G-xG in place."""
    out["90s"] = (out["Time"] / 90.0).round(2) if "Time" in out.columns else 0.0

    out["npxG/Sh"] = out.apply(
        lambda r: round(r["npxG"] / r["Sh"], 4) if r["Sh"] > 0 else 0.0, axis=1)
    out["G-xG"] = (out["Gls"] - out["xG"]).round(3)
    out["G/Sh"] = out.apply(
        lambda r: round(r["Gls"] / r["Sh"], 4) if r["Sh"] > 0 else 0.0, axis=1)
    out["Sh/90"] = out.apply(
        lambda r: round(r["Sh"] / r["90s"], 2) if r["90s"] > 0 else 0.0, axis=1)

    if "SoT" in out.columns:
        out["SoT%"] = out.apply(
            lambda r: round(r["SoT"] / r["Sh"] * 100, 1)
            if (r["Sh"] > 0 and pd.notna(r["SoT"])) else None, axis=1)
        out["G/SoT"] = out.apply(
            lambda r: round(r["Gls"] / r["SoT"], 4)
            if (r["SoT"] and r["SoT"] > 0 and pd.notna(r["SoT"])) else None, axis=1)
        out["SoT/90"] = out.apply(
            lambda r: round(r["SoT"] / r["90s"], 2)
            if (r["90s"] > 0 and pd.notna(r["SoT"])) else None, axis=1)

    if "npg" in out.columns and "npxG" in out.columns:
        out["np:G-xG"] = (out["npg"] - out["npxG"]).round(3)
    return out
