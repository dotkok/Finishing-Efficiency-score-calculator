#loading the data from fbref
import pandas as pd
# === Step 1: Load the CSV ===
df = pd.read_csv(
    "la_liga_scoring_data.csv",
    sep=",",              
    header=0,             
    encoding="utf-8",     
    na_values=["NA", "N/A", ""]
)

# === Step 2: Drop duplicate header rows (if they slipped in) ===
#df = df[df["Rk"] != "Rk"]  # remove any repeated header lines inside body

# === Step 3: Convert numeric/statistical columns ===
numeric_cols = [
    "Age", "Born", "90s", "Gls", "Sh", "SoT", "SoT%", 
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




#basic filtering of the data by club and positions ( FW, MF)


#advanced filerting of the data by stats, xG per match, xG per shot, shots attempted and goals scored
#ranking and comparison of the stats 
