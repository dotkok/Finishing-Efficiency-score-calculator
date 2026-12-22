# Finishing Efficiency Score (FES) Calculator

> A football analytics web application that quantifies how well attacking players convert their shooting opportunities, adjusting for chance quality, shot context, and league baseline — across the Premier League, La Liga, and Bundesliga.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Analytical Purpose](#2-analytical-purpose)
3. [Tech Stack](#3-tech-stack)
4. [Formula Architecture](#4-formula-architecture)
   - 4.1 [Original FE Formula](#41-original-fe-formula)
   - 4.2 [Contextual FES Formula](#42-contextual-fes-formula)
   - 4.3 [Component Definitions](#43-component-definitions)
   - 4.4 [Worked Example — Harry Kane](#44-worked-example--harry-kane)
5. [Data Sources & Pipeline](#5-data-sources--pipeline)
   - 5.1 [Sources](#51-sources)
   - 5.2 [DataProcessor Architecture](#52-dataprocessor-architecture)
   - 5.3 [Data Fields](#53-data-fields)
6. [Site Architecture — v2 Multi-page Design](#6-site-architecture--v2-multi-page-design)
   - 6.1 [Route Map](#61-route-map)
   - 6.2 [/ — Home](#62----home)
   - 6.3 [/rankings](#63-rankings)
   - 6.4 [/visualise](#64-visualise)
   - 6.5 [/calculator](#65-calculator)
7. [Visualisation Components](#7-visualisation-components)
   - 7.1 [H–R Diagram (primary — D3.js)](#71-hr-diagram-primary--d3js)
   - 7.2 [Bubble / Scatter Chart](#72-bubble--scatter-chart)
   - 7.3 [Beeswarm Chart](#73-beeswarm-chart)
   - 7.4 [Diverging Bar Chart](#74-diverging-bar-chart)
   - 7.5 [Shot Map](#75-shot-map)
8. [Component File Structure](#8-component-file-structure)
9. [Navigation & Layout System](#9-navigation--layout-system)
   - 9.1 [Desktop Nav](#91-desktop-nav)
   - 9.2 [Mobile Nav](#92-mobile-nav)
   - 9.3 [Section Pattern](#93-section-pattern)
   - 9.4 [CSS Breakpoints](#94-css-breakpoints)
10. [Design Language](#10-design-language)
11. [xDrib — Companion Model](#11-xdrib--companion-model)
12. [Validation Matrix](#12-validation-matrix)
13. [Git Strategy](#13-git-strategy)
14. [Deployment](#14-deployment)
15. [Glossary](#15-glossary)

---

## 1. Project Overview

The **Finishing Efficiency Score Calculator** is a self-initiated football analytics project that addresses a gap in mainstream forward evaluation: most public metrics either measure raw output (goals, assists) or expected output (xG), but not the quality and intelligence of a player's finishing behaviour relative to the chances they generate.

FES combines overperformance against xG, shot selection quality, conversion rate normalised to league baseline, and big-chance execution into a single contextually-adjusted score. The result is a number that rewards clinical finishers on difficult chances, penalises volume shooters with poor conversion, and accounts for the different baseline standards of the Premier League, La Liga, and Bundesliga.

The project is live at **https://finishing-efficiency-score-calculator.onrender.com/** and is deployed via Render.com from the main branch.

**Key facts:**

| Property | Value |
|---|---|
| Leagues covered | Premier League, La Liga, Bundesliga |
| Dataset size | 1,000+ player-season records |
| Score type | Per-season aggregate + per-90 normalised |
| Data granularity | Season-level aggregate and shot-level instance |
| Primary audience | Football analysts, data enthusiasts, scouts |

---

## 2. Analytical Purpose

The core analytical question FES answers is:

> *Is this player finishing better or worse than their chances deserve, and how intelligently are they selecting and executing those chances?*

The original Finishing Efficiency formula (`FE = (Gls − xG) + (xG / Sh)`) correctly captured goal overperformance and shot efficiency, but had a bias problem: it heavily rewarded players who happened to outscore their xG by chance rather than by genuine skill, and rankings shifted significantly once minimum-minutes and minimum-shots filters were applied.

The revised **FES** formula addresses this by:

- Weighting each scored goal inversely by its xG (a goal from a 0.05 xG shot is harder and worth more than one from a 0.70 xG shot)
- Measuring shot selection quality as a function of average xG per attempt combined with on-target accuracy
- Normalising conversion rate against the per-league average to account for xG inflation differences between leagues
- Measuring execution on big chances (xG > 0.45) with a penalty multiplier for big chances missed

---

## 3. Tech Stack

| Layer | Technology |
|---|---|
| Backend / app framework | Python, Dash (Plotly) |
| Primary visualisation | D3.js v7 |
| Secondary visualisation | Plotly (Python) |
| Data pipeline | Python (pandas, requests) |
| Deployment | Render.com |
| Asset bundling | Dash `assets/` folder |
| Clientside callbacks | JavaScript (Dash `ClientsideFunction`) |

The architecture is a **Python/Dash SPA** with D3.js charts injected via clientside callbacks into `html.Div` containers. Dash handles routing via `dcc.Location` and the `pages/` directory (v2 target). Plotly handles any chart components that do not require the full D3 rendering pipeline.

---

## 4. Formula Architecture

### 4.1 Original FE Formula

```
FE = (Gls − xG) + (xG / Sh)
```

| Variable | Definition |
|---|---|
| `Gls` | Goals scored |
| `xG` | Expected goals (sum of shot probabilities) |
| `Sh` | Total shots taken |

Higher values indicate overperformance relative to xG combined with shot efficiency. This formula is preserved in the codebase as `FE_original` for reference and comparison.

**Known limitation:** Heavily influenced by xG model variance. Players who are lucky over a short sample score misleadingly high. The formula does not account for chance quality, pressure context, or big-chance execution.

---

### 4.2 Contextual FES Formula

```
FES = w₁·WGP + w₂·SSQ + w₃·CE + w₄·BCC
```

Default weights:

| Weight | Component | Value |
|---|---|---|
| w₁ | Weighted Goal Performance | 0.35 |
| w₂ | Shot Selection Quality | 0.25 |
| w₃ | Conversion Efficiency | 0.25 |
| w₄ | Big Chance Conversion | 0.15 |

---

### 4.3 Component Definitions

#### Weighted Goal Performance (WGP)

```
WGP = Σ (weight_i × xG_i)  for each goal scored

where:
  weight_i = min_xG / xG_i     (inverse xG weighting)
  min_xG   = minimum xG threshold = 0.02
```

A goal scored from an xG of 0.05 receives a weight of `0.02 / 0.05 = 0.4`; a goal from 0.80 xG receives `0.02 / 0.80 = 0.025`. This rewards difficult finishes and prevents penalising clinical execution on genuinely easy chances.

**Edge case:** If `xG_i = 0`, weight defaults to `min_xG / 0.01` (floor applied).

---

#### Shot Selection Quality (SSQ)

```
SSQ = (avg_xG_per_shot) × (SoT / Sh)
```

| Variable | Definition |
|---|---|
| `avg_xG_per_shot` | Total xG / total shots |
| `SoT` | Shots on target |
| `Sh` | Total shots |

Rewards players who take high-xG shots from good positions and direct them on target. Penalises high shot volume from low-probability areas or poor accuracy.

---

#### Conversion Efficiency (CE)

```
CE = (Gls / Sh) × (1 + (CR − league_avg_CR) / league_avg_CR)
```

| Variable | Definition |
|---|---|
| `Gls / Sh` | Raw conversion rate |
| `CR` | Player conversion rate (same as `Gls / Sh`) |
| `league_avg_CR` | Per-league mean conversion rate (default fallback: 0.12) |

Normalises conversion rate against the league average so that a 15% conversion rate in the Bundesliga is interpreted differently than a 15% rate in La Liga, where xG models are calibrated differently.

---

#### Big Chance Conversion (BCC)

```
BCC = (Gls_from_BC / BC) × weight_BC

where:
  weight_BC = 1 − (BCM / BC)
```

| Variable | Definition |
|---|---|
| `BC` | Big chances received (xG > 0.45 per shot) |
| `BCM` | Big chances missed |
| `weight_BC` | Penalty multiplier: 0.0 (all missed) → 1.0 (none missed) |

If a player misses all their big chances, `weight_BC = 0` and `BCC = 0` regardless of goals scored from lower-quality attempts. This captures a clinical finishing dimension that WGP alone does not fully address.

**Edge case:** If `BC = 0`, BCC returns 0.0.

---

### 4.4 Worked Example — Harry Kane

```
Season: 2023/24 Premier League

Raw inputs:
  Goals (Gls)          = 36
  xG                   = 32.4
  Shots (Sh)           = 151
  Shots on Target (SoT)= 68
  Big Chances (BC)     = 28
  Big Chances Missed   = 8
  Minutes              = 2,821

Step 1: Original FE
  FE = (36 − 32.4) + (32.4 / 151)
     = 3.6 + 0.2146
     = 3.815  ← high but partially xG-model dependent

Step 2: Component calculation
  WGP = Σ(weight_i × xG_i) ≈ 2.10   (shot-level data required)
  SSQ = (32.4/151) × (68/151)
      = 0.2146 × 0.4503
      = 0.097
  CE  = (36/151) × (1 + (0.238 − 0.12) / 0.12)
      = 0.238 × (1 + 0.983)
      = 0.238 × 1.983
      = 0.472
  BCC = (20/28) × (1 − 8/28)
      = 0.714 × 0.714
      = 0.510

Step 3: FES aggregate
  FES = 0.35(2.10) + 0.25(0.097) + 0.25(0.472) + 0.15(0.510)
      = 0.735 + 0.024 + 0.118 + 0.077
      = 0.954

Step 4: Per-90 normalisation
  FES_per90 = 0.954 × (90 / 2821)
            = 0.954 × 0.0319
            = 0.030

Interpretation:
  FE of 3.815 overstates the performance due to xG model noise.
  FES of 0.954 is a more stable, contextually grounded score that
  reflects Kane's elite but empirically achievable finishing quality.
```

---

## 5. Data Sources & Pipeline

### 5.1 Sources

| Source | URL | Data provided |
|---|---|---|
| FBRef | fbref.com | Shooting stats, per-90 values, SoT%, league tables |
| Understat | understat.com | xG per shot, shot map coordinates, big chances |
| Api-football | api-football.com | Alternative / fallback stats source |

**Current state:** FBRef data is ingested as a manually updated CSV. Understat is accessed via API. Api-football is used as a fallback where Understat data is incomplete.

**Target state (v2):** All three sources run through a unified ETL pipeline that normalises, deduplicates, and validates before downstream calculation.

#### 2026/27: Bzzoiro Sports Data

Understat has been offline since November 2026, so the current season comes
from [Bzzoiro Sports Data](https://sports.bzzoiro.com) (decided 2026-12-08;
plan section 9.11). It provides per-shot xG for the five leagues, under a
licence that allows display in our own app. FBref is the backup and a
cross-check.

1. Register at sports.bzzoiro.com and verify your email.
2. Put the token in `.env` as `BZZOIRO_TOKEN=…`. The file is git-ignored, and
   the token is never printed.
3. `python fetch_bzzoiro.py --check` resolves the five leagues and their
   current seasons, in about 10 requests.
4. `python update_2026.py` runs the update: fetch → build → validate →
   publish to `web/public/data/2026/`. A first fetch is about 1,000 requests;
   a daily one is about 150. That folder is git-ignored, because this repo is
   public and the licence lets us display the data, not pass it on.
5. `cd web && npm run build`, then copy `web/dist` into the portfolio's
   `public/artifacts/inchstone/`.

On the portfolio nobody has to run this: a daily GitHub job in the site's
(private) repo runs `update_2026.py` and saves the season to the site's
database. The app reads that copy at `./live/2026/`, or the stored
`./data/2026/` if it is newer or the database does not answer
(`requirements-pipeline.txt` is all the job installs).

The raw cache (`data/bzzoiro/`) stays local: the licence forbids passing the
raw data on as a dataset. The app gets one small shot file per player, plus
league aggregates.

---

### 5.2 DataProcessor Architecture

```
Data Source Layer
├── FBRef (CSV → live API target)
├── Understat API
└── Api-football API
        ↓
Unified ETL Pipeline
├── Fetch & normalise per source
├── Deduplicate (player × season × league key)
├── Validate schema (required fields, type checking)
├── Calculate league-level averages (CR, avg_xG, etc.)
├── Run FES component calculations
└── Emit JSON / in-memory DataFrame
        ↓
Dash dcc.Store (client-side state)
        ↓
Page callbacks → chart renders
```

The `DataProcessor` class is the single source of truth for all player data. It exposes:
- `get_all_players(season, league, position_filter)` → list of `PlayerData` objects
- `get_player_by_id(player_id)` → single `PlayerData` with shot-level breakdown
- `get_league_averages(season, league)` → dict of normalisation denominators

---

### 5.3 Data Fields

Every `PlayerData` record exposes:

| Field | Type | Source |
|---|---|---|
| `player_id` | str | Composite key |
| `name` | str | FBRef |
| `club` | str | FBRef |
| `league` | str | Metadata |
| `season` | str | Metadata |
| `position` | str | FBRef (ST / W / AM / CM / Other) |
| `minutes` | int | FBRef |
| `goals` | int | FBRef |
| `xg` | float | Understat |
| `shots` | int | FBRef |
| `shots_on_target` | int | FBRef |
| `big_chances` | int | Understat |
| `big_chances_missed` | int | Understat |
| `conversion_rate` | float | Derived |
| `avg_xg_per_shot` | float | Derived |
| `shot_map` | list[ShotEvent] | Understat |
| `fe_original` | float | Calculated |
| `fes` | float | Calculated |
| `fes_per90` | float | Calculated |
| `wgp` | float | Calculated |
| `ssq` | float | Calculated |
| `ce` | float | Calculated |
| `bcc` | float | Calculated |

Each `ShotEvent` in `shot_map` contains: `x`, `y` (pitch coordinates), `xg`, `outcome` (Goal / Shot / Blocked / Missed), `body_part`, `situation`.

---

## 6. Site Architecture — v2 Multi-page Design

### 6.1 Route Map

```
app.py   (use_pages=True)
│
├── /                → pages/home.py
├── /rankings        → pages/rankings.py
├── /visualise       → pages/visualise.py
└── /calculator      → pages/calculator.py
```

All pages share a single `navbar_layout()` from `components/navbar.py`. Page content is injected by `dash.page_container`.

---

### 6.2 / — Home

**Purpose:** Orient a first-time visitor in a single viewport. No scroll required on desktop or mobile.

**Sections:**

1. **Hero block** — App name, tagline ("Measuring who actually converts their chances"), two CTAs: "Explore Rankings" → `/rankings`, "Calculate a Score" → `/calculator`.
2. **What is FES?** — Single paragraph (≤ 4 sentences) explaining the metric. Links to `/calculator` for formula detail.
3. **Formula pill** — Visual card showing the four FES components as labelled chips: `WGP · SSQ · CE · BCC`. Non-interactive. Rendered as `fes_formula_card.py`.
4. **Footer strip** — Version tag, data source credit, GitHub link.

---

### 6.3 /rankings

**Purpose:** Browse and search the full FES leaderboard.

**Layout:**

```
[Stat strip: 4 metric cards — Top FES · Avg FES · Player count · Shot count]
[Sticky filter bar: Season ▾  League ▾  Search player…]
[Paginated data table — 25 rows per page]
  Columns: Rank · Player · Club · Season · Goals · xG · FES · Context Score
  FES column: inline sparkbar
  Row click → Player Card Drawer
[Player Card Drawer (html.Aside, right-side on desktop)]
  - Player name + club badge + season badge
  - Shot map (existing component)
  - Four stat chips: Goals / xG / FES / Context Score
  - Dumbbell chart: player vs league average
[Export CSV button]
```

**Mobile adaptation:**
- Rows become cards (player name, club, FES score, sparkbar)
- Drawer becomes a bottom sheet
- Filter bar collapses to a "Filter" chip → modal panel
- Sort: dropdown of column choices

---

### 6.4 /visualise

**Purpose:** Explore FES data spatially across all players.

**Layout:**

```
[Sticky filter strip: Position (All / ST / W / AM / CM) · Season ▾  League ▾]
[H–R Diagram — full width (primary chart)]
[Chart tabs: H–R Diagram · Beeswarm · Diverging Bar]
  — Tab-switched, not separate routes
  — All tabs share the filter strip state
[Download SVG button — top-right of active chart]
```

**Tooltip on H–R Diagram dots:**
- Player name + club
- FES score (large)
- Three-chip row: xG / Goals / Context Score
- Miniature shot map inset (80×60px SVG)

**Mobile adaptation:**
- H–R canvas is a scrollable, pinch-zoomable container (`touch-action: pan-x pinch-zoom`)
- Dot tap → bottom sheet (same content as tooltip)
- Chart tabs → horizontal scroll chip strip
- Minimum dot tap target: 44×44px (via Voronoi overlay)

---

### 6.5 /calculator

**Purpose:** Live FES score calculation from user-supplied statistics.

**Input form fields:**

| Field | Type | Notes |
|---|---|---|
| Goals scored | Integer | min 0 |
| Shots taken | Integer | min 1 |
| Total xG | Float | 2 decimal places |
| Avg shot zone | Dropdown | Six-yard box / Penalty area / Outside box |
| Avg body part | Dropdown | Right foot / Left foot / Header / Other |
| Pressure index | Slider 0–10 | Contextual scoring, default 5 |
| Season | Dropdown | For dataset comparison |

**Output panel:**
- Large FES score badge (live via clientside callback)
- Three labelled progress bars: Raw efficiency / Context adjustment / Baseline delta
- Dumbbell chart: player score vs dataset mean
- Share result URL (query-param encoding of all inputs, clipboard copy button)

**Callback architecture:** All calculation runs in a single clientside callback reading from `dcc.Store`. The FES formula is reproduced in JavaScript to avoid server round-trips.

```python
app.clientside_callback(
    ClientsideFunction(namespace="fes", function_name="calculate"),
    Output("fes-score-store", "data"),
    Input("goals-input", "value"),
    Input("shots-input", "value"),
    Input("xg-input", "value"),
    Input("zone-dropdown", "value"),
    Input("bodypart-dropdown", "value"),
    Input("pressure-slider", "value"),
)
```

---

## 7. Visualisation Components

### 7.1 H–R Diagram (primary — D3.js)

The H–R Diagram replaces the legacy 3D Plotly scatter and is the primary chart on `/visualise`. The metaphor maps finishing data to the structure of a Hertzsprung–Russell stellar classification chart, where distinct player archetypes cluster into readable bands.

**Axis mapping:**

| Axis / encoding | FES data field | Scale |
|---|---|---|
| X axis | xG per 90 | Linear, 0.1 → 1.2 |
| Y axis | FES Score | Linear, 0.0 → 2.0 (clipped) |
| Dot radius | Goals scored | sqrt scale, 4px → 18px |
| Dot colour | Position (ST / W / AM / CM / Other) | Discrete ordinal, 5 colours |
| Opacity | Default 0.75, hover 1.0, filtered-out 0.2 | |

**Quadrant archetypes:**

| Quadrant | Archetype |
|---|---|
| Top-right (high xG/90, high FES) | "Elite striker zone" — high volume, high efficiency |
| Top-left (low xG/90, high FES) | "Clinical finisher" — few chances, exceptional conversion |
| Bottom-right (high xG/90, low FES) | "Volume shooter" — many shots, poor conversion |
| Bottom-left (low xG/90, low FES) | "Wasted chances" — low involvement, low return |

**D3 implementation notes:**
- Voronoi overlay for hover target expansion (prevents miss-clicks on small dots)
- `clipPath` on plot area to prevent dot overflow on zoom/pan
- Custom `<g>` tooltip (not native HTML) to allow shot map SVG inset
- Dash wrapper: `hr_diagram.py` + `assets/hr_diagram.js`

**`assets/hr_diagram.js` scaffold:**

```javascript
window.fes = window.fes || {};

fes.renderHR = function(containerId, data, filters) {
  const W = 900, H = 600;
  const margin = { top: 40, right: 160, bottom: 60, left: 60 };

  d3.select(`#${containerId}`).selectAll("*").remove();

  const svg = d3.select(`#${containerId}`)
    .append("svg")
    .attr("viewBox", `0 0 ${W} ${H}`)
    .attr("width", "100%");

  const xScale = d3.scaleLinear().domain([0.1, 1.2]).range([margin.left, W - margin.right]);
  const yScale = d3.scaleLinear().domain([0.0, 2.0]).range([H - margin.bottom, margin.top]);
  const rScale = d3.scaleSqrt()
    .domain([0, d3.max(data, d => d.goals)])
    .range([4, 18]);
  const cScale = d3.scaleOrdinal()
    .domain(["ST", "W", "AM", "CM", "Other"])
    .range(["#16A34A", "#D97706", "#7C3AED", "#0D9488", "#6B7280"]);

  // Quadrant guide lines, dots, Voronoi, tooltip, axes, legend
};
```

---

### 7.2 Bubble / Scatter Chart

**Function:** `_FE.renderBubble(id, players, theme)`

- X: xG
- Y: Goals scored
- Dot size: total shots taken
- Dot colour: FES score (continuous colour ramp)
- Hover tooltip: full player stat card

---

### 7.3 Beeswarm Chart

**Function:** `_FE.renderBeeswarm(id, players, theme)`

- X: FES score
- Layout: force-beeswarm simulation, grouped per league
- Dot colour: position
- Hover tooltip: player name + FES + league
- Animates on entry (D3 transition)

---

### 7.4 Diverging Bar Chart

**Function:** `_FE.renderPerformance(id, players, theme)`

- Bars: Goals − xG differential (positive = overperformance, negative = underperformance)
- Sorted by absolute differential
- Colour: green (positive) / red (negative)
- Hover: full stat breakdown

---

### 7.5 Shot Map

**Component:** `components/shot_map.py`

Renders a half-pitch SVG with each shot plotted at its (x, y) coordinate. Used:
- In the player card drawer on `/rankings`
- As a miniature inset (80×60px) inside the H–R Diagram tooltip
- As the primary visual on the player card

Dot colour encoding:
- Green: Goal
- Yellow: Shot on target (saved)
- Grey: Off target
- White outline: Big chance

---

## 8. Component File Structure

```
fes/
├── app.py                       # Dash bootstrap (use_pages=True)
│
├── pages/
│   ├── home.py                  # dash.register_page("/", name="Home")
│   ├── rankings.py              # dash.register_page("/rankings")
│   ├── visualise.py             # dash.register_page("/visualise")
│   └── calculator.py            # dash.register_page("/calculator")
│
├── components/
│   ├── navbar.py                # Shared top bar + mobile bottom tab bar
│   ├── player_card.py           # Drawer / bottom sheet: shot map + stats
│   ├── shot_map.py              # Half-pitch SVG shot plotter
│   ├── hr_diagram.py            # Dash wrapper for D3 H–R component
│   └── fes_formula_card.py      # Formula pill (Home page)
│
├── data/
│   ├── processor.py             # DataProcessor class + ETL pipeline
│   ├── fes_calculator.py        # FESCalculator + FESComponents classes
│   ├── fbref_source.py          # FBRef ingestion (CSV → live target)
│   ├── understat_source.py      # Understat API client
│   └── cache/                   # Processed JSON cache
│
├── assets/
│   ├── hr_diagram.js            # D3 H–R chart render function
│   ├── fes_calculate.js         # Clientside FES formula (calculator page)
│   └── styles.css               # Global styles + responsive breakpoints
│
└── requirements.txt
```

**Files to retire from v1:**
- Any monolithic single-page layout div in `app.py` — replaced by `dash.page_container`
- The 3D Plotly `Scatter3d` component — retired and replaced by the H–R Diagram

---

## 9. Navigation & Layout System

### 9.1 Desktop Nav

- Fixed top bar, height 48px
- Logo (`FES ⚽`) left-aligned, routes to `/`
- Four text links: Home · Rankings · Visualise · Calculator
- Active state: `font-weight: 500` (vs 400 for inactive). No colour change, no underline
- Dark/light toggle far right, separated by a 1px vertical divider
- `backdrop-filter: blur()` with semi-transparent background on scroll

### 9.2 Mobile Nav

- Fixed bottom tab bar, height 56px, `position: fixed; bottom: 0`
- Four icon + label tabs (same four routes)
- Active: filled icon + label in accent colour
- Inactive: outline icon + muted label
- `padding-bottom: env(safe-area-inset-bottom)` for notched devices
- No hamburger menu at any breakpoint

### 9.3 Section Pattern

Every content section on every page follows the three-line entry gate pattern:

```html
<div class="section">
  <div class="eyebrow">
    <!-- 9px uppercase label, accent colour, letter-spacing 0.12em -->
    leaderboard · 2024–25 season
  </div>
  <h2 class="section-title">Top finishing scorers</h2>
  <p class="section-sub">
    One or two lines of framing prose. Max ~440px wide.
  </p>
  <!-- content follows -->
</div>
```

### 9.4 CSS Breakpoints

| Breakpoint | Rules |
|---|---|
| `< 768px` | Bottom tab bar active. Table → card stack. Drawer → bottom sheet. Charts → scrollable+zoomable containers. Filter bar → chip + modal. |
| `768px–1024px` | Top nav visible. Single-column layout. Full-width drawer. |
| `> 1024px` | Full desktop layout. Chart tabs beside H–R. Right-side player drawer. |

---

## 10. Design Language

The FES site follows the **Linear / Raycast aesthetic**: dark-mode primary, monochromatic base, accent-driven highlights, typography-led hierarchy.

| Token | Value |
|---|---|
| Background base | `#0A0A0F` |
| Surface | `#111118` |
| Surface hover | `#16161F` |
| Text primary | `#E8E8F0` |
| Text muted | `#6B6B80` |
| Accent (FES green) | `#22C55E` |
| Accent 2 (purple) | `#7C3AED` |
| Accent 3 (teal) | `#0D9488` |
| Border subtle | `rgba(255,255,255,0.07)` |
| Border bright | `rgba(255,255,255,0.13)` |
| Border radius | 8px (components), 12px (cards) |
| Font (sans) | DM Sans / Geist |
| Font (mono) | Geist Mono |

**Rules:**
- No gradients, no skeuomorphism, no drop shadows
- Dark mode is the primary mode; light mode is a toggle option
- All interactive elements move one surface step on hover (`#111118` → `#16161F`)
- Tables use 0.5px borders only — no heavy grid lines
- Animations via CSS `@keyframes` on `transform` and `opacity` only

---

## 11. xDrib — Companion Model

**xDrib** (Expected Dribble Success) is a conceptually designed companion metric intended to model the probability of a successful dribble at the point of initiation — analogous to how xG models shot probability.

**Designed variable layers:**

**Layer 1 — The dribble event:**
- Pitch zone (final third / middle third / defensive third)
- Ball reception context (pass to feet / aerial / loose ball / back to goal)
- Body orientation at initiation (facing goal / back to goal / sideways)
- Defender pressure: count within 2m and 5m radius, angle of approach
- Speed differential: dribbler velocity vs nearest defender velocity

**Layer 2 — Player-level features:**
- Historical dribble success rate (zone-weighted, rolling windows: last 10, 20, 50)
- Dribble volume per 90
- Preferred foot and tendency (inside cut / outside cut / speed burst)
- Historical performance under pressure vs no-pressure contexts

**Layer 3 — Defender-level features:**
- Defending player's 1v1 historical concession rate
- Recovery speed
- Positional discipline under pressure

**Layer 4 — Situational context:**
- Match minute and score state (winning / drawing / losing)
- Fatigue proxy (minutes since last sprint event)
- Transition vs set-piece context

**Output:** `xDrib` score (0.0 → 1.0) per dribble attempt, plus a player-level `xDrib_per90` aggregation. Players who consistently outperform their `xDrib` baseline are identified as elite dribblers beyond raw volume.

**Implementation target:** Python scikit-learn pipeline (logistic regression baseline → gradient boosted trees). Requires event-level tracking data (StatsBomb open data as development dataset).

---

## 12. Validation Matrix

All items must pass before any feature branch is merged to `main`.

| ID | Test | Pass criteria |
|---|---|---|
| V-01 | `dcc.Location` routes to all 4 pages without 404 | All routes resolve |
| V-02 | Navbar active state reflects current route | Active tab font-weight 500 |
| V-03 | Home page fits one viewport (no scroll) at 375px | No vertical overflow |
| V-04 | Rankings table loads with default data | Rows visible < 2s |
| V-05 | Player card drawer opens on row click | Drawer visible, shot map rendered |
| V-06 | Season/league filter updates table | Rows change on filter change |
| V-07 | H–R Diagram renders all data points | No clipped dots |
| V-08 | H–R hover tooltip shows player name + shot map inset | Tooltip visible on hover |
| V-09 | H–R position filter dims non-matching dots to 0.2 opacity | Visual filter correct |
| V-10 | Calculator FES output updates on every input change | Score updates < 100ms |
| V-11 | Share URL decodes all inputs correctly | Prefilled form matches URL params |
| V-12 | Bottom tab bar visible at 375px | Nav present, links functional |
| V-13 | H–R chart scrollable/zoomable on mobile | Pinch zoom works |
| V-14 | Rankings card stack renders at 375px | No overflow, tap opens bottom sheet |
| V-15 | Dark/light toggle persists across page navigation | Theme retained via localStorage |
| V-16 | No mixed-content CSP warnings in console | Zero CSP errors |
| V-17 | Live Render.com URL accessible after deploy | All pages load, no 500s |

**Formula validation:**

- [ ] All FES components calculate correctly for sampled players
- [ ] Edge cases handled: 0 goals, 0 shots, 0 big chances
- [ ] Shot-level data aligns with aggregate totals
- [ ] League averages computed accurately per season
- [ ] FES_per90 normalisation correct at boundary minutes (< 90, > 3000)

---

## 13. Git Strategy

### Branch structure

```
main                              # production (Render.com auto-deploy)
└── develop                       # integration branch
    ├── feat/multipage-routing    # Phase 1
    ├── feat/home-page            # Phase 2
    ├── feat/rankings-page        # Phase 3
    ├── feat/visualise-page       # Phase 4
    ├── feat/calculator-page      # Phase 5
    ├── feat/hr-diagram           # Phase 6
    └── feat/mobile-layout        # Phase 7
```

### Commit convention (Conventional Commits)

```
feat(routing): add Dash use_pages multipage scaffold
feat(rankings): add paginated data table with FES sparkbars
feat(hr-diagram): implement D3 axis, dot render, Voronoi targets
feat(mobile): add bottom tab bar with active state
fix(hr-diagram): clip dots to plot area on zoom
refactor(components): extract player_card into shared component
style(calculator): tighten input form spacing at 375px
test(validation): add V-01 to V-17 smoke test stubs
chore(deps): update D3.js to v7.9
```

### Merge order

Phases must merge in dependency order:

1. `feat/multipage-routing` — all other page branches depend on this
2. `feat/home-page`
3. `feat/hr-diagram` — must precede `feat/visualise-page`
4. `feat/rankings-page`
5. `feat/visualise-page`
6. `feat/calculator-page`
7. `feat/mobile-layout`

### Pre-merge checklist

- All V-0x items pass for the scope of that phase
- No console errors at 375px, 768px, and 1280px
- Render.com preview URL tested on a real mobile device
- No direct commits to `main` — all changes via PR from `develop`

---

## 14. Deployment

| Property | Value |
|---|---|
| Host | Render.com |
| Deploy trigger | Push to `main` branch |
| Live URL | https://finishing-efficiency-score-calculator.onrender.com/ |
| Build command | `pip install -r requirements.txt` |
| Start command | `python app.py` |
| Environment | Python 3.11+ |
| Cold start | ~30s (free tier spin-up) |

---

## 15. Glossary

| Term | Definition |
|---|---|
| FE | Finishing Efficiency — original formula: `(Gls − xG) + (xG / Sh)` |
| FES | Finishing Efficiency Score — contextual four-component formula |
| WGP | Weighted Goal Performance — inverse-xG weighted sum of goals |
| SSQ | Shot Selection Quality — avg xG per shot × on-target rate |
| CE | Conversion Efficiency — conversion rate normalised to league average |
| BCC | Big Chance Conversion — big chance execution with missed-chance penalty |
| xG | Expected Goals — sum of per-shot goal probabilities |
| xDrib | Expected Dribble Success — companion model (conceptual design phase) |
| BC | Big Chance — a shot with xG > 0.45 |
| BCM | Big Chances Missed |
| SoT | Shots on Target |
| CR | Conversion Rate (Goals / Shots) |
| FES_per90 | FES score normalised per 90 minutes played |
| H–R Diagram | Hertzsprung–Russell style scatter chart adapted for FES data |
| Voronoi overlay | Transparent hit-target mesh over H–R dots to improve touch accuracy |
| DataProcessor | Python class responsible for all ETL, normalisation, and FES calculation |
| FESCalculator | Python class that orchestrates the four-component FES formula |

---

*Last updated: April 2026 — v2 architecture target (multi-page Dash + D3 H–R Diagram)*
