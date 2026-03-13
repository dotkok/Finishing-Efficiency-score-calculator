# AGENTS.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

## Project Overview

This is a Python data analysis project that calculates a **Finishing Efficiency** score for football (soccer) forwards using shooting statistics sourced from FBRef. It covers three leagues: Premier League, La Liga, and Bundesliga.

## Data Pipeline

1. **Raw data** lives in `.docx` files (one per league, scraped/copied from FBRef).
2. `doc to csv.py` converts `.docx` → `.csv` by parsing tab-separated lines from Word paragraphs. It accepts the docx path as a CLI argument and auto-generates the output CSV name.
3. `analyze.py` is the main analysis script. It handles all three leagues via CLI arguments.

## Scripts

- `analyze.py` — **Main script.** Unified pipeline for all leagues: data cleaning → forward filtering → Finishing Efficiency calculation → charts + ranked table + Excel/HTML export. Supports single-league or cross-league comparison mode.
- `doc to csv.py` — Converts `.docx` source files to CSV. Takes the docx path as an argument.
- `script.py`, `script_v2.py`, `script_v3.py` — Legacy scripts (superseded by `analyze.py`).

## Finishing Efficiency Formula

```
Finishing Efficiency = (Gls - xG) + (xG / Sh)
```

- `Gls` = goals scored
- `xG` = expected goals
- `Sh` = total shots

Higher values indicate a player who outperforms their expected goals while being efficient with shot volume.

## CSV Column Schema (FBRef format)

All CSV files share the same columns:
`Rk, Player, Nation, Pos, Squad, Age, Born, 90s, Gls, Sh, SoT, SoT%, Sh/90, SoT/90, G/Sh, G/SoT, Dist, FK, PK, PKatt, xG, npxG, npxG/Sh, G-xG, np:G-xG, Matches`

## Dependencies

All listed in `requirements.txt`. Install with `pip install -r requirements.txt`.

## Running

```powershell
# Analyze all leagues with cross-league comparison
python analyze.py

# Single league
python analyze.py --league premier_league

# Filter by club, require minimum 10 shots, show top 30
python analyze.py --league la_liga --club Barcelona --min-shots 10 --top 30

# Export only (no interactive charts)
python analyze.py --no-charts

# Convert a .docx to .csv
python "doc to csv.py" "Premier league scoring data.docx"
python "doc to csv.py" "la liga scoring data.docx" -o la_liga_scoring_data.csv
```

## Output Files

Output filenames include the league name to avoid collisions:
- `ranked_forwards_premier_league.xlsx` / `.html`
- `ranked_forwards_la_liga.xlsx` / `.html`
- `ranked_forwards_bundesliga.xlsx` / `.html`
- `ranked_forwards_all_leagues.xlsx` / `.html` — cross-league comparison

## Architecture (analyze.py)

The script is organized into composable functions:
- `load_and_clean(csv_path)` — loads CSV + numeric conversion
- `filter_forwards(df, club, min_shots)` — position + stat filtering
- `calculate_efficiency(df)` — adds Finishing Efficiency column, sorts
- `run_league(league, ...)` — full single-league pipeline
- `run_all_leagues(...)` — runs all leagues + cross-league comparison

## Known Issue (Legacy Scripts)

`script_v2.py` and `script_v3.py` have a missing comma bug in `numeric_cols` (line 18). This is fixed in `analyze.py`.
