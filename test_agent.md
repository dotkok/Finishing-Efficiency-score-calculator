# D3.js Visualization Agent Execution Guide

You are an AI programming agent tasked with implementing modern D3.js data visualizations for the "Finishing Efficiency Score Calculator" web app. The app is currently built using Plotly Dash in Python (`app.py`).

## Objective
Migrate static or basic Plotly visualization elements to performant, animated, and cinematic D3.js components to fulfill the following data narrative goals:
1. Show that high goal scorers have high finishing efficiency.
2. Show that a high number of shots taken correlates to higher goals.
3. Show at a glance a player's Goals, xG, and Finishing efficiency.
4. Highlight players underperforming or overperforming their xG in correlation to their efficiency.
5. Display global ranking across the database.
6. Display local ranking within a league.

## Reference Materials
Please consult the following resources for D3 integration and design conventions:
- [D3.js Official Docs](https://d3js.org/)
- [D3 Data Visualizations Repo](https://github.com/perossing/d3-data-visualizations)
- [D3 Graph Gallery](https://d3-graph-gallery.com/)
- [Observable D3 Gallery](https://observablehq.com/@d3/gallery)

## Execution Steps

### 1. App Environment Setup
- Modify `app.py` to ensure it serves static assets from an `assets/` folder.
- Create the `assets/` folder in the root directory.
- Download or link (via CDN in `app.index_string`) `d3.v7.min.js`.

### 2. D3 Visualization Implementations
Inside `assets/custom_d3.js`, implement the following rendering functions:

- **Animated 3D/2D Scatterplot** (`renderEfficiencyScatter`):
  X-Axis = Goals, Y-Axis = Finishing Efficiency, Size/Z-Axis = xG. Highlights elite performers (Goal 1).

- **Correlational Bubble Chart** (`renderShotsGoalsBubble`):
  X-Axis = Shots, Y-Axis = Goals. Must feature entry animations to visualize the correlation (Goal 2).

- **Dumbbell Plot** (`renderPerformanceDumbbell`):
  Each row is a player. A horizontal line connects two dots: `xG` and `Goals`. The connecting line color is determined by the `Finishing Efficiency` score (Green for overperformance, Red for underperformance) (Goals 3 & 4).

- **Interactive Beeswarm Plot** (`renderRankingBeeswarm`):
  Force-directed graph. Y-Axis = League (or global), X-Axis = Rank/Score. Nodes represent players. Must include D3 tooltips with Name, Goals, xG, FE score (Goals 5 & 6).

### 3. Dash-D3 Bridge
- In `app.py`, replace existing Plotly `dcc.Graph` components with target `html.Div(id='d3-container-*')`.
- Add a Dash `dcc.Store` component to hold the current filtered `pd.DataFrame` as JSON.
- Implement `clientside_callback` functions. These callbacks must trigger whenever the `dcc.Store` data changes, passing the new JSON data into the Javascript functions in `assets/custom_d3.js`.
- Ensure D3 lifecycle methods handles data updates utilizing standard Enter/Update/Exit routines for smooth transitions.

### 4. Aesthetics and Theming
- The app features a CSS-variable driven theme toggle (Dark/Light). Make sure the D3 charts utilize CSS variables (e.g. `var(--text)`, `var(--surface2)`) for axes, text, and strokes so they automatically shift style with the rest of the app. 

### 5. Final Checklist
- [ ] Dash app loads without errors.
- [ ] D3 scripts are executing in the browser console.
- [ ] Visualizations render on screen matching the app's aesthetic.
- [ ] Data updates trigger smooth D3 transitions (no full-page reloads).
