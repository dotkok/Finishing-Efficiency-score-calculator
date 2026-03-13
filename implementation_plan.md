# Goal Description
The purpose of this update is to integrate advanced D3.js visualization components into the existing Plotly Dash application ([app.py](file:///c:/Users/user/Documents/Finishing%20Efficiency%20score%20calculator/app.py)). These visualizations will provide performant, custom-animated interactive charts addressing the user's explicit goals: mapping High goals vs Finishing Efficiency (3D Scatter), Shots vs Goals (Animated Bubble), individual metrics (Dumbbell/Radar), Performance vs xG (Dumbbell plot colored by efficiency), and ranking (Interactive Beeswarm plot).

## User Review Required
> [!IMPORTANT]
> Because the current application is built with Plotly Dash, which usually manages its own React lifecycle, injecting custom D3.js requires either:
> 1. Writing custom Dash components in React.
> 2. Using `dash_extensions` or Dash's `clientside_callback` with injected CDN links to manipulate raw HTML `Div` components on the client side.
>
> The proposed plan assumes approach 2 is preferred for rapid standalone integration without needing a node/npm build pipeline. Please review this architectural decision.

## Proposed Changes

### Configuration and Setup
#### [MODIFY] [app.py](file:///c:/Users/user/Documents/Finishing%20Efficiency%20score%20calculator/app.py)
- Update `app.index_string` or add an `assets/` folder to include the `d3.v7.min.js` and `d3-3d` libraries via CDN.
- Update the layout to include target placeholder `html.Div(id='d3-container-scatter')`, `html.Div(id='d3-container-bubble')`, etc.
- Add `clientside_callback` functions that listen to data store updates (e.g., dropdown changes or the main [Store](file:///c:/Users/user/Documents/Finishing%20Efficiency%20score%20calculator/app.py#139-240) component) and trigger Javascript functions that render the D3.js charts in the newly added `Div` elements.

### Javascript D3 Logic
#### [NEW] [assets/d3_visuals.js](file:///c:/Users/user/Documents/Finishing%20Efficiency%20score%20calculator/assets/d3_visuals.js)
Create a new Javascript frontend file placed in the `assets/` directory (Dash automatically serves files in this directory). This file will contain functions to render each required D3 chart:
- `render3DScatter(data, target_id)`: Implements goal i. Maps Goals to X, Finishing Efficiency to Y, and xG to Size.
- `renderBubbleShotsVsGoals(data, target_id)`: Implements goal ii. Maps Shots to X and Goals to Y with animations on initial load.
- `renderDumbbellPlot(data, target_id)`: Implements goals iii & iv. A visual dumbbell connecting xG to Goals, color-coded based on positive/negative Finishing Efficiency.
- `renderBeeswarmRankings(data, target_id)`: Implements goals v & vi. A force-directed layout grouping players grouped by League on the Y-Axis and ranked along the X-Axis.

## Verification Plan

### Automated Tests
Currently, there are no robust testing frameworks like pytest in the repository. We will rely on manual visual testing and data validation via the data pipeline.

### Manual Verification
1. Run the server `python app.py --debug`.
2. Open the browser at `http://127.0.0.1:8050`.
3. Verify that the new D3.js charts load correctly in the designated layout areas.
4. Interact with the dropdowns (e.g., League Filter, Club Filter). Verify that the `clientside_callback` successfully passes newly filtered JSON data to the D3.js functions, triggering the enter/exit/update animation lifecycle smoothly.
5. Hover over individual nodes on the Beeswarm plots and Dumbbell charts to ensure tooltips render with accurate player details (Goals, xG, Finishing Efficiency, Rank).
6. Verify Dark mode and Light mode visually matches the colors injected via the custom CSS variables on the page `#pw` element.
