"""
FBref season tables, from CSV files exported BY HAND.
=====================================================
FBref answers every automated request (even robots.txt) with a Cloudflare
challenge (probed 2026-11-23), and the policy never gets past a bot check.
FBref itself documents the human route: on any stats table, "Export Data ->
Get table as CSV". Its terms welcome reuse of data from individual pages
with credit to Sports Reference. So: export the tables in a browser, save
them into a folder with a manifest, and this module reads them.

FBref has had no xG since January 2026; it supplies the COUNTS: matches,
minutes, goals, shots, shots on target, penalties.

Folder layout (one folder per export):

    data/fbref/<label>/manifest.json
    data/fbref/<label>/<any>.csv

manifest.json:
    {
      "season": 2025,                 # season start year (2025 = 2025/26)
      "asOf": "2026-03-15",           # the day the tables were exported
      "credit": "Sports Reference / FBref.com",
      "files": [
        {"file": "big5-standard.csv", "table": "standard"},
        {"file": "big5-shooting.csv", "table": "shooting"},
        {"file": "pl-shooting.csv", "table": "shooting", "league": "Premier League"}
      ]
    }

"league" is only needed for a single-league table (the Big 5 tables carry a
Comp column). The parser finds columns by NAME, takes the first column of a
repeated name (FBref repeats Gls, PK... under "Per 90"; the counts come
first), and skips the header rows FBref repeats inside long tables.

⚠ Written against FBref's documented export before a real file was seen
(automated access is blocked). The first real export is the test: a column
the parser cannot find is a hard error naming it, never a silent zero.
"""

from __future__ import annotations

import csv
import io
import json
import os
from datetime import date

from sources.names import league_from_comp, norm

# FBref column -> our field, per table kind. First occurrence of each name.
COLUMNS = {
    "standard": {"MP": "games", "Min": "minutes", "Gls": "gls", "PK": "pk", "PKatt": "pkatt"},
    "shooting": {"Gls": "gls", "Sh": "sh", "SoT": "sot", "PK": "pk", "PKatt": "pkatt"},
}
ID_COLUMNS = ["Player", "Squad", "Pos", "Born", "Comp"]


class FbrefFormatError(ValueError):
    pass


def _int(v: str | None) -> int | None:
    v = (v or "").strip().replace(",", "")
    if v == "":
        return None
    try:
        return int(float(v))
    except ValueError:
        return None


def read_table(path: str, table: str | None = None, league: str | None = None) -> list[dict]:
    """One exported CSV -> rows of {player, squad, league, pos, born, <fields>}."""
    with open(path, encoding="utf-8-sig", newline="") as fh:
        lines = [ln for ln in fh.read().splitlines()
                 if ln.strip() and not ln.lstrip().startswith(("---", "#"))]
    rows = list(csv.reader(io.StringIO("\n".join(lines))))
    head_i = next((i for i, r in enumerate(rows)
                   if "Player" in [c.strip() for c in r] and "Squad" in [c.strip() for c in r]), None)
    if head_i is None:
        raise FbrefFormatError(f"{os.path.basename(path)}: no header row with Player and Squad")
    header = [c.strip() for c in rows[head_i]]
    first: dict[str, int] = {}
    for j, name in enumerate(header):
        first.setdefault(name, j)

    kind = table or ("shooting" if "Sh" in first else "standard" if "MP" in first else None)
    if kind not in COLUMNS:
        raise FbrefFormatError(f"{os.path.basename(path)}: cannot tell the table kind; "
                               f"set 'table' in the manifest")
    missing = [c for c in COLUMNS[kind] if c not in first]
    if missing:
        raise FbrefFormatError(f"{os.path.basename(path)}: {kind} table lacks columns {missing}")
    if "Comp" not in first and not league:
        raise FbrefFormatError(f"{os.path.basename(path)}: no Comp column; set 'league' in the manifest")

    out = []
    for r in rows[head_i + 1:]:
        cell = lambda name: (r[first[name]].strip() if name in first and first[name] < len(r) else "")  # noqa: E731
        player = cell("Player")
        if not player or player == "Player" or cell("Rk") == "Rk":
            continue  # blank or one of FBref's repeated in-table header rows
        lg = league_from_comp(cell("Comp")) if "Comp" in first else league
        if lg is None:
            continue  # a competition outside the five
        row = {"player": player, "squad": cell("Squad"), "league": lg,
               "pos": cell("Pos"), "born": cell("Born"), "kind": kind,
               "file": os.path.basename(path)}
        for col, field in COLUMNS[kind].items():
            row[field] = _int(cell(col))
        out.append(row)
    return out


def load_export(folder: str) -> tuple[dict, list[dict]]:
    """Reads a manifest folder; joins its standard and shooting rows per player-squad."""
    with open(os.path.join(folder, "manifest.json"), encoding="utf-8") as fh:
        manifest = json.load(fh)
    for key in ("season", "asOf", "files"):
        if key not in manifest:
            raise FbrefFormatError(f"manifest lacks '{key}'")
    date.fromisoformat(manifest["asOf"])  # raises on a malformed date

    joined: dict[tuple, dict] = {}
    conflicts = []
    for f in manifest["files"]:
        for row in read_table(os.path.join(folder, f["file"]), f.get("table"), f.get("league")):
            key = (norm(row["player"]), row["squad"], row["league"], row["born"])
            have = joined.setdefault(key, {k: row[k] for k in ("player", "squad", "league", "pos", "born")})
            for field in ("games", "minutes", "gls", "sh", "sot", "pk", "pkatt"):
                if field not in row or row[field] is None:
                    continue
                if have.get(field) is not None and have[field] != row[field]:
                    conflicts.append(f"{row['player']} ({row['squad']}): {field} "
                                     f"{have[field]} vs {row[field]} in {row['file']}")
                    continue  # first table wins; the conflict is reported
                have[field] = row[field]
    manifest["_conflicts"] = conflicts
    return manifest, list(joined.values())
