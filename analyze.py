"""
Finishing Efficiency Score Calculator
=====================================
Analyzes FBRef shooting data to rank forwards by Finishing Efficiency.

Usage:
    python analyze.py                                  # All leagues, default settings
    python analyze.py --league premier_league          # Single league
    python analyze.py --league la_liga --club Barcelona # Filter by club
    python analyze.py --min-shots 10 --top 30          # Minimum 10 shots, show top 30
    python analyze.py --no-charts                      # Skip chart display, export only
"""

import sys
import argparse
import pandas as pd
import matplotlib.pyplot as plt

# === Available leagues and their CSV files ===
LEAGUE_FILES = {
    "premier_league": "premier_league_scoring_data.csv",
    "la_liga": "la_liga_scoring_data.csv",
    "bundesliga": "bundesliga_scoring_data.csv",
}

LEAGUE_DISPLAY_NAMES = {
    "premier_league": "Premier League",
    "la_liga": "La Liga",
    "bundesliga": "Bundesliga",
}

NUMERIC_COLS = [
    "Age", "Born", "90s", "Gls", "Sh", "SoT", "SoT%",
    "Sh/90", "SoT/90", "G/Sh", "G/SoT", "Dist",
    "FK", "PK", "PKatt", "xG", "npxG", "npxG/Sh",
    "G-xG", "np:G-xG",
]


# ─── Data loading and cleaning ───────────────────────────────────────────────


def load_and_clean(csv_path):
    """Load a FBRef CSV and convert stat columns to numeric types."""
    df = pd.read_csv(
        csv_path,
        sep=",",
        header=0,
        encoding="utf-8",
        na_values=["NA", "N/A", ""],
    )
    for col in NUMERIC_COLS:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")
    df.reset_index(drop=True, inplace=True)
    return df


# ─── Filtering ────────────────────────────────────────────────────────────────


def filter_forwards(df, club=None, min_shots=0):
    """
    Filter to forwards with valid shooting stats.

    Parameters:
        df: Cleaned DataFrame from load_and_clean.
        club: Optional club name to restrict results (e.g. "Barcelona").
        min_shots: Minimum total shots required (filters out small-sample players).
    """
    fw = df[df["Pos"].str.contains("FW", na=False)].copy()

    if club:
        fw = fw[fw["Squad"] == club]

    fw = fw[
        (fw["xG"].notna())
        & (fw["90s"].notna())
        & (fw["npxG/Sh"].notna())
        & (fw["Sh"].notna())
        & (fw["Gls"].notna())
        & (fw["90s"] > 0)
        & (fw["Sh"] > min_shots)
    ]
    return fw


# ─── Finishing Efficiency calculation ─────────────────────────────────────────


def calculate_efficiency(df):
    """Add Finishing Efficiency column and return sorted DataFrame."""
    df = df.copy()
    df["Finishing Efficiency"] = (df["Gls"] - df["xG"]) + (df["xG"] / df["Sh"])
    ranked = df.sort_values(by="Finishing Efficiency", ascending=False)
    return ranked


def add_rank_and_percentile(df):
    """Add Rank and Percentile columns to a ranked DataFrame."""
    df = df.copy()
    df["Rank"] = range(1, len(df) + 1)
    if len(df) > 1:
        df["Percentile"] = 100 * (1 - (df["Rank"] - 1) / (len(df) - 1))
    else:
        df["Percentile"] = 100.0
    return df


# ─── Visualization ────────────────────────────────────────────────────────────

DISPLAY_COLS = ["Rank", "Player", "Squad", "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile"]


def plot_bar_chart(ranked_df, title, num_players=30):
    """Horizontal bar chart of top N forwards by Finishing Efficiency."""
    top = ranked_df.head(num_players)

    plt.figure(figsize=(12, 8))
    bars = plt.barh(
        top["Player"],
        top["Finishing Efficiency"],
        color="skyblue",
        edgecolor="black",
    )
    plt.xlabel("Finishing Efficiency Score")
    plt.title(title)

    for bar, gls, xg, sh in zip(bars, top["Gls"], top["xG"], top["Sh"]):
        plt.text(
            bar.get_width(),
            bar.get_y() + bar.get_height() / 2,
            f"Gls: {int(gls)}, xG: {xg:.2f}, Sh: {int(sh)}",
            va="center",
            ha="left",
            fontsize=8,
        )

    plt.gca().invert_yaxis()
    plt.tight_layout()
    plt.show()


def plot_efficiency_distribution(ranked_df, title):
    """Histogram of Finishing Efficiency scores."""
    plt.figure(figsize=(8, 5))
    plt.hist(
        ranked_df["Finishing Efficiency"],
        bins=15,
        color="purple",
        edgecolor="black",
    )
    plt.title(title)
    plt.xlabel("Finishing Efficiency Score")
    plt.ylabel("Number of Players")
    plt.tight_layout()
    plt.show()


def show_ranked_table(ranked_df, num_players=None):
    """Display a matplotlib table of ranked players with percentile ranks."""
    df = add_rank_and_percentile(ranked_df)
    if num_players is not None:
        df = df.head(num_players)

    table = df[DISPLAY_COLS]

    fig, ax = plt.subplots(figsize=(14, min(1 + 0.4 * len(table), 20)))
    ax.axis("off")
    mpl_table = ax.table(
        cellText=table.values,
        colLabels=table.columns,
        cellLoc="center",
        loc="center",
    )
    mpl_table.auto_set_font_size(False)
    mpl_table.set_fontsize(10)
    mpl_table.auto_set_column_width(col=list(range(len(table.columns))))
    plt.title(f"Ranked Forwards (Top {len(table)} Players)")
    plt.tight_layout()
    plt.show()

    print(table.to_string(index=False))


# ─── Export ───────────────────────────────────────────────────────────────────


def export_to_excel(ranked_df, filename, num_players=None):
    """Export ranked table to Excel with conditional color formatting."""
    df = add_rank_and_percentile(ranked_df)
    if num_players is not None:
        df = df.head(num_players)

    table = df[DISPLAY_COLS]

    with pd.ExcelWriter(filename, engine="xlsxwriter") as writer:
        table.to_excel(writer, index=False, sheet_name="Ranked Forwards")
        worksheet = writer.sheets["Ranked Forwards"]
        fe_col = DISPLAY_COLS.index("Finishing Efficiency") + 1
        perc_col = DISPLAY_COLS.index("Percentile") + 1
        worksheet.conditional_format(
            1, fe_col, len(table), fe_col, {"type": "3_color_scale"}
        )
        worksheet.conditional_format(
            1, perc_col, len(table), perc_col, {"type": "3_color_scale"}
        )
    print(f"Exported to {filename}")


def export_to_html(ranked_df, filename, num_players=None):
    """Export ranked table to styled HTML."""
    df = add_rank_and_percentile(ranked_df)
    if num_players is not None:
        df = df.head(num_players)

    table = df[DISPLAY_COLS]

    styled = table.style.background_gradient(
        subset=["Finishing Efficiency", "Percentile"], cmap="YlGnBu"
    ).format({"Finishing Efficiency": "{:.2f}", "xG": "{:.2f}", "Percentile": "{:.1f}"})
    styled.to_html(filename)
    print(f"Exported to {filename}")


# ─── Single-league pipeline ──────────────────────────────────────────────────


def run_league(league, club=None, min_shots=0, top_n=50, show_charts=True):
    """Full analysis pipeline for one league. Returns the ranked DataFrame."""
    csv_path = LEAGUE_FILES[league]
    display_name = LEAGUE_DISPLAY_NAMES[league]
    print(f"\n{'='*60}")
    print(f"  {display_name}")
    print(f"{'='*60}")

    df = load_and_clean(csv_path)
    forwards = filter_forwards(df, club=club, min_shots=min_shots)
    ranked = calculate_efficiency(forwards)

    print(f"\nForwards after filtering: {len(ranked)}")
    print(ranked[["Player", "Squad", "Gls", "xG", "Sh", "Finishing Efficiency"]].head(top_n).to_string(index=False))

    if show_charts:
        plot_bar_chart(ranked, f"Top {min(top_n, len(ranked))} Forwards — {display_name}", num_players=top_n)
        plot_efficiency_distribution(ranked, f"Finishing Efficiency Distribution — {display_name}")
        show_ranked_table(ranked, num_players=top_n)

    # Export with league-specific filenames
    export_to_excel(ranked, f"ranked_forwards_{league}.xlsx", num_players=top_n)
    export_to_html(ranked, f"ranked_forwards_{league}.html", num_players=top_n)

    return ranked


# ─── Multi-league comparison ─────────────────────────────────────────────────


def run_all_leagues(club=None, min_shots=0, top_n=50, show_charts=True):
    """Run analysis for all leagues and produce a cross-league comparison."""
    all_ranked = []

    for league in LEAGUE_FILES:
        try:
            ranked = run_league(league, club=club, min_shots=min_shots, top_n=top_n, show_charts=show_charts)
            ranked = ranked.copy()
            ranked["League"] = LEAGUE_DISPLAY_NAMES[league]
            all_ranked.append(ranked)
        except FileNotFoundError:
            print(f"Warning: {LEAGUE_FILES[league]} not found, skipping {league}")

    if not all_ranked:
        print("No league data found.")
        return

    combined = pd.concat(all_ranked, ignore_index=True)
    combined = combined.sort_values(by="Finishing Efficiency", ascending=False)

    print(f"\n{'='*60}")
    print(f"  Cross-League Comparison (Top {top_n})")
    print(f"{'='*60}")
    print(combined[["Player", "Squad", "League", "Gls", "xG", "Sh", "Finishing Efficiency"]].head(top_n).to_string(index=False))

    if show_charts:
        # Cross-league bar chart
        top = combined.head(min(top_n, len(combined)))
        league_colors = {
            "Premier League": "#3d195b",
            "La Liga": "#ee8707",
            "Bundesliga": "#d20515",
        }
        colors = [league_colors.get(l, "skyblue") for l in top["League"]]

        plt.figure(figsize=(14, 10))
        bars = plt.barh(
            top["Player"] + " (" + top["Squad"] + ")",
            top["Finishing Efficiency"],
            color=colors,
            edgecolor="black",
        )
        plt.xlabel("Finishing Efficiency Score")
        plt.title(f"Top {len(top)} Forwards Across All Leagues")

        # Legend
        from matplotlib.patches import Patch
        legend_elements = [Patch(facecolor=c, edgecolor="black", label=l) for l, c in league_colors.items()]
        plt.legend(handles=legend_elements, loc="lower right")

        plt.gca().invert_yaxis()
        plt.tight_layout()
        plt.show()

    # Export combined results
    combined_ranked = add_rank_and_percentile(combined)
    combined_display = ["Rank", "Player", "Squad", "League", "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile"]
    table = combined_ranked[combined_display].head(top_n)

    with pd.ExcelWriter("ranked_forwards_all_leagues.xlsx", engine="xlsxwriter") as writer:
        table.to_excel(writer, index=False, sheet_name="All Leagues")
        worksheet = writer.sheets["All Leagues"]
        fe_col = combined_display.index("Finishing Efficiency") + 1
        perc_col = combined_display.index("Percentile") + 1
        worksheet.conditional_format(1, fe_col, len(table), fe_col, {"type": "3_color_scale"})
        worksheet.conditional_format(1, perc_col, len(table), perc_col, {"type": "3_color_scale"})
    print("Exported to ranked_forwards_all_leagues.xlsx")

    styled = table.style.background_gradient(
        subset=["Finishing Efficiency", "Percentile"], cmap="YlGnBu"
    ).format({"Finishing Efficiency": "{:.2f}", "xG": "{:.2f}", "Percentile": "{:.1f}"})
    styled.to_html("ranked_forwards_all_leagues.html")
    print("Exported to ranked_forwards_all_leagues.html")


# ─── CLI ──────────────────────────────────────────────────────────────────────


def parse_args():
    parser = argparse.ArgumentParser(
        description="Finishing Efficiency Score Calculator for football forwards."
    )
    parser.add_argument(
        "--league",
        choices=list(LEAGUE_FILES.keys()),
        default=None,
        help="Analyze a single league. Omit to analyze all leagues.",
    )
    parser.add_argument(
        "--club",
        default=None,
        help="Filter to a specific club (e.g. 'Barcelona', 'Arsenal').",
    )
    parser.add_argument(
        "--min-shots",
        type=int,
        default=0,
        help="Minimum total shots required to include a player (default: 0).",
    )
    parser.add_argument(
        "--top",
        type=int,
        default=50,
        help="Number of top players to display and export (default: 50).",
    )
    parser.add_argument(
        "--no-charts",
        action="store_true",
        help="Skip interactive chart display (still exports files).",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    show_charts = not args.no_charts

    if args.league:
        run_league(
            args.league,
            club=args.club,
            min_shots=args.min_shots,
            top_n=args.top,
            show_charts=show_charts,
        )
    else:
        run_all_leagues(
            club=args.club,
            min_shots=args.min_shots,
            top_n=args.top,
            show_charts=show_charts,
        )
