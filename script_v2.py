#loading the data from fbref

import pandas as pd
# === Step 1: Load the CSV ===
df = pd.read_csv(
    "premier_league_scoring_data.csv",
    sep=",",              
    header=0,             
    encoding="utf-8",     
    na_values=["NA", "N/A", ""]
)

# === Step 2: Drop duplicate header rows (if they slipped in) ===
#df = df[df["Rk"] != "Rk"]  # remove any repeated header lines inside body

# === Step 3: Convert numeric/statistical columns ===
numeric_cols = [
    "Age", "Born", "90s", "Gls", "Sh", "SoT", "SoT%" 
    "Sh/90", "SoT/90", "G/Sh", "G/SoT", "Dist", 
    "FK", "PK", "PKatt", "xG", "npxG", "npxG/Sh", 
    "G-xG", "np:G-xG"
]

for col in numeric_cols:
    if col in df.columns:
        df[col] = pd.to_numeric(df[col], errors="coerce")

# === Step 4: Reset index for cleanliness ===
df.reset_index(drop=True, inplace=True)

# Preview cleaned dataset
print(df.head(100))
print(df.columns.tolist())

# === Basic filtering: by club (Squad) and position (FW: Forward) ===
position_code = "FW"  # Forward

# Option 1: Get all forwards for all teams
fw_all_teams = df[df["Pos"].str.contains(position_code, na=False)]
print("\nAll forwards in the dataset:")
print(fw_all_teams[["Player", "Squad", "Pos", "Gls", "Sh", "xG"]])

# Option 2: If you want to filter forwards for a specific club, set club_name
club_name = None  # Set to a club name like "Barcelona" to filter, or None for all clubs

if club_name:
    fw_for_club = fw_all_teams[fw_all_teams["Squad"] == club_name]
    print(f"\nForwards from {club_name}:")
    print(fw_for_club[["Player", "Squad", "Pos", "Gls", "Sh", "xG"]])
else:
    fw_for_club = fw_all_teams

# === Advanced filtering: by stats ===

# Only keep rows where all required stats are present and greater than zero to avoid division errors
filtered_fw = fw_for_club[
    (fw_for_club["xG"].notna()) & (fw_for_club["90s"].notna()) & (fw_for_club["npxG/Sh"].notna()) &
    (fw_for_club["Sh"].notna()) & (fw_for_club["Gls"].notna()) &
    (fw_for_club["90s"] > 0) & (fw_for_club["Sh"] > 0)
]

print("\nFiltered Forwards (advanced stats):")
print(filtered_fw[["Player", "Gls", "Sh", "xG", "npxG/Sh", "xG", "90s"]])

# === Ranking and comparison ===

# Calculate Finishing Efficiency score for each filtered forward
filtered_fw = filtered_fw.copy()  # Avoid SettingWithCopyWarning
filtered_fw["Finishing Efficiency"] = (filtered_fw["Gls"] - filtered_fw["xG"]) + (filtered_fw["xG"] ) / filtered_fw["Sh"]

# Rank forwards by Finishing Efficiency score (highest first)
ranked_fw = filtered_fw.sort_values(by="Finishing Efficiency", ascending=False)

print("\nRanked Forwards by Finishing Efficiency score:")
print(ranked_fw[["Player", "Gls", "xG", "Sh", "Finishing Efficiency"]])

# === sorting and presentation ===

import matplotlib.pyplot as plt

# Select top 30 ranked players
top_30 = ranked_fw.head(30)

# Set up the plot
plt.figure(figsize=(12, 8))
bars = plt.barh(
    top_30["Player"], 
    top_30["Finishing Efficiency"], 
    color='skyblue', 
    edgecolor='black'
)

plt.xlabel("Finishing Efficiency Score")
plt.title("Top 30 Forwards by Finishing Efficiency Score")

# Annotate each bar with Gls, xG, and Sh
for i, (bar, gls, xg, sh) in enumerate(zip(bars, top_30["Gls"], top_30["xG"], top_30["Sh"])):
    plt.text(
        bar.get_width(), 
        bar.get_y() + bar.get_height()/2, 
        f"Gls: {int(gls)}, xG: {xg:.2f}, Sh: {int(sh)}", 
        va='center', 
        ha='left', 
        fontsize=8
    )

plt.gca().invert_yaxis()  # Highest score at the top
plt.tight_layout()
plt.show()

# === Alternative presentation: Visualised table with percentile ranks ===

import matplotlib.pyplot as plt
import seaborn as sns

def show_ranked_table(ranked_df, num_players=None):
    
    df = ranked_df.copy()
    df["Rank"] = range(1, len(df) + 1)
    # Percentile: 100 = best, 0 = worst
    df["Percentile"] = 100 * (1 - (df["Rank"] - 1) / (len(df) - 1)) if len(df) > 1 else 100

    # Optionally limit number of players shown
    if num_players is not None:
        df = df.head(num_players)

    # Select columns to display
    display_cols = ["Rank", "Player", "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile"]
    table = df[display_cols]

    # Plot as a table using matplotlib
    fig, ax = plt.subplots(figsize=(14, min(1 + 0.4 * len(table), 20)))
    ax.axis('off')
    mpl_table = ax.table(
        cellText=table.values,
        colLabels=table.columns,
        cellLoc='center',
        loc='center'
    )
    mpl_table.auto_set_font_size(False)
    mpl_table.set_fontsize(10)
    mpl_table.auto_set_column_width(col=list(range(len(table.columns))))
    plt.title(f"Ranked Forwards Table (Top {len(table)} Players)")
    plt.tight_layout()
    plt.show()

    # Also print the table in text for reference
    print(table.to_string(index=False))

# Usage:
# To show all players:
show_ranked_table(ranked_fw, num_players=50)

# To show top N players, e.g., top 50:
# show_ranked_table(ranked_fw, num_players=50)

import pandas as pd

def export_ranked_to_excel(ranked_df, filename="ranked_forwards.xlsx", num_players=None):
    df = ranked_df.copy()
    df["Rank"] = range(1, len(df) + 1)
    df["Percentile"] = 100 * (1 - (df["Rank"] - 1) / (len(df) - 1)) if len(df) > 1 else 100
    if num_players is not None:
        df = df.head(num_players)
    display_cols = ["Rank", "Player", "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile"]
    table = df[display_cols]
    # Write to Excel with conditional formatting
    with pd.ExcelWriter(filename, engine='xlsxwriter') as writer:
        table.to_excel(writer, index=False, sheet_name='Ranked Forwards')
        workbook = writer.book
        worksheet = writer.sheets['Ranked Forwards']
        # Apply color scale to Finishing Efficiency and Percentile columns
        fe_col = display_cols.index("Finishing Efficiency") + 1
        perc_col = display_cols.index("Percentile") + 1
        worksheet.conditional_format(1, fe_col, len(table), fe_col, {'type': '3_color_scale'})
        worksheet.conditional_format(1, perc_col, len(table), perc_col, {'type': '3_color_scale'})
    print(f"Exported ranked table to {filename}")

# Usage:
export_ranked_to_excel(ranked_fw, filename="ranked_forwards.xlsx")

def export_ranked_to_html(ranked_df, filename="ranked_forwards.html", num_players=None):
    df = ranked_df.copy()
    df["Rank"] = range(1, len(df) + 1)
    df["Percentile"] = 100 * (1 - (df["Rank"] - 1) / (len(df) - 1)) if len(df) > 1 else 100
    if num_players is not None:
        df = df.head(num_players)
    display_cols = ["Rank", "Player", "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile"]
    table = df[display_cols]
    # Style the table
    styled = table.style.background_gradient(subset=["Finishing Efficiency", "Percentile"], cmap="YlGnBu") \
        .format({"Finishing Efficiency": "{:.2f}", "xG": "{:.2f}", "Percentile": "{:.1f}"})
    styled.to_html(filename)
    print(f"Exported ranked table to {filename}")

# Usage:
export_ranked_to_html(ranked_fw, filename="ranked_forwards.html")

import matplotlib.pyplot as plt

# Basic filtering: forwards per team
forwards_per_team = fw_all_teams["Squad"].value_counts().sort_values(ascending=False)

plt.figure(figsize=(12, 6))
forwards_per_team.plot(kind='bar', color='skyblue', edgecolor='black')
plt.title("Number of Forwards per Team")
plt.xlabel("Team (Squad)")
plt.ylabel("Number of Forwards")
plt.tight_layout()
plt.show()

# Visualize number of players before and after advanced filtering
counts = [len(fw_all_teams), len(filtered_fw)]
labels = ['All Forwards', 'After Advanced Filtering']

plt.figure(figsize=(6, 5))
plt.bar(labels, counts, color=['orange', 'green'])
plt.title("Players Before and After Advanced Filtering")
plt.ylabel("Number of Players")
plt.tight_layout()
plt.show()

# Optional: Distribution of Finishing Efficiency after filtering
if "Finishing_Efficiency" in filtered_fw.columns:
    plt.figure(figsize=(8, 5))
    plt.hist(filtered_fw["Finishing_Efficiency"], bins=15, color='purple', edgecolor='black')
    plt.title("Distribution of Finishing Efficiency (Filtered Forwards)")
    plt.xlabel("Finishing Efficiency Score")
    plt.ylabel("Number of Players")
    plt.tight_layout()
    plt.show()

