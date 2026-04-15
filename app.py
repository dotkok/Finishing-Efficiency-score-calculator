"""
Finishing Efficiency Score Calculator — Web App v4 (Multi-page)
===============================================================
Multi-page Dash application with four routes:
  /           — Home (hero, formula pill, CTAs)
  /rankings   — Leaderboard (filters, table, player drawer, comparison)
  /visualise  — Charts (H–R Diagram + tabbed secondary charts)
  /calculator — Interactive FES calculator

Run:
    python app.py               # port 8050
    python app.py --debug
    python app.py --port 8080
"""

from __future__ import annotations

import os
import logging
import threading
import argparse

import dash
from dash import Dash, html, dcc, clientside_callback, Input, Output, State

from components.navbar import navbar_layout
from fes_engine import store, PERSISTENT_DB, HAS_APIF, DATA_SOURCES

log = logging.getLogger("app")

# ─── Bootstrap ────────────────────────────────────────────────────────────────

try:
    from dotenv import load_dotenv
    _base = os.path.dirname(os.path.abspath(__file__))
    if not load_dotenv(os.path.join(_base, ".env")):
        load_dotenv(os.path.join(_base, ".env.example"))
except ImportError:
    pass

try:
    from scheduler import start_scheduler
    start_scheduler()
except Exception as exc:
    log.warning("Could not start scheduler: %s", exc)


def _run_fetch():
    log.info("Data fetch starting (%s)…", DATA_SOURCES)
    try:
        from data_fetcher import run_fetch
        run_fetch(understat_only=not HAS_APIF)
        log.info("Data fetch complete.")
    except ImportError as exc:
        log.warning("Missing dependency: %s", exc)
    except Exception as exc:
        log.warning("Data fetch failed: %s", exc)


if not os.path.exists(PERSISTENT_DB):
    log.info("No data.db — launching startup fetch.")
    threading.Thread(target=_run_fetch, daemon=True).start()


# ─── Dash app ─────────────────────────────────────────────────────────────────

app = Dash(
    __name__,
    use_pages=True,
    suppress_callback_exceptions=True,
    meta_tags=[{"name": "viewport",
                "content": "width=device-width, initial-scale=1, maximum-scale=1"}],
)
app.title = "Finishing Efficiency"
server = app.server  # Expose Flask server for gunicorn / Render

# Inject D3 + simple-statistics via custom index (CSS is in assets/styles.css)
app.index_string = r"""<!DOCTYPE html>
<html>
<head>
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
    {%metas%}
    <title>{%title%}</title>
    {%favicon%}
    {%css%}
    <script src="https://d3js.org/d3.v7.min.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/simple-statistics/7.8.3/simple-statistics.min.js"></script>
</head>
<body>
{%app_entry%}
<footer>{%config%}{%scripts%}{%renderer%}</footer>
</body>
</html>"""

# ─── Layout ───────────────────────────────────────────────────────────────────

app.layout = html.Div(
    id="pw",
    style={
        "fontFamily": "Syne, system-ui, sans-serif",
        "backgroundColor": "var(--bg)",
        "minHeight": "100vh",
        "color": "var(--text)",
    },
    children=[
        navbar_layout(),
        dash.page_container,
        # Global stores
        dcc.Store(id="theme-store", data="dark"),
        dcc.Store(id="skin-store", data="default"),
    ],
)


# ─── Global callbacks ────────────────────────────────────────────────────────

# Theme toggle — clientside for instant response
clientside_callback(
    """
    function(n, current) {
        var next = current === 'dark' ? 'light' : 'dark';
        var pw = document.getElementById('pw');
        pw.className = next === 'light' ? 'light' : '';
        return [next, next === 'light' ? '🌙' : '☀️'];
    }
    """,
    Output("theme-store", "data"),
    Output("theme-btn",   "children"),
    Input("theme-btn",    "n_clicks"),
    State("theme-store",  "data"),
    prevent_initial_call=True,
)


# Skin toggle — clientside for instant response
clientside_callback(
    """
    function(n, current) {
        var next = current === 'default' ? 'chromatic' : 'default';
        var pw = document.getElementById('pw');
        if (next === 'chromatic') {
            pw.setAttribute('data-skin', 'chromatic');
        } else {
            pw.removeAttribute('data-skin');
        }
        return [next, next === 'chromatic' ? '◇' : '◈'];
    }
    """,
    Output("skin-store", "data"),
    Output("skin-btn",   "children"),
    Input("skin-btn",    "n_clicks"),
    State("skin-store",  "data"),
    prevent_initial_call=True,
)


# ─── Visualise page: D3 clientside rendering ────────────────────────────────
# These must live in app.py so they're registered on the app object directly.

# Render H-R diagram when vis-chart-store data changes
clientside_callback(
    """
    function(chartData, theme, skin) {
        if (!chartData || !chartData.players || !chartData.players.length) return window.dash_clientside.no_update;
        var t = theme || 'dark';
        requestAnimationFrame(function() {
            requestAnimationFrame(function() {
                setTimeout(function() {
                    if (window._FE && window._FE.renderHRDiagram) {
                        window._FE.renderHRDiagram('hr-diagram-container', chartData.players, t, skin);
                    }
                }, 80);
            });
        });
        return window.dash_clientside.no_update;
    }
    """,
    Output("vis-hr-dummy", "data"),
    Input("vis-chart-store", "data"),
    State("theme-store", "data"),
    State("skin-store", "data"),
)

# Render active secondary chart when data or active tab changes
clientside_callback(
    """
    function(chartData, activeTab, theme, skin) {
        if (!chartData || !chartData.players || !chartData.players.length) return window.dash_clientside.no_update;
        var p = chartData.players;
        var t = theme || 'dark';
        var FE = window._FE;
        if (!FE) return window.dash_clientside.no_update;

        requestAnimationFrame(function() {
            requestAnimationFrame(function() {
                setTimeout(function() {
                    var tab = activeTab || 'd3-bubble';
                    var map = {
                        'd3-bubble':             'renderBubble',
                        'd3-beeswarm':           'renderBeeswarm',
                        'd3-performance':        'renderPerformance',
                        'd3-efficiency-scatter': 'renderEfficiencyScatter',
                        'd3-shots-goals':        'renderShotsGoals',
                        'd3-global-ranking':     'renderGlobalRanking',
                        'd3-league-flow':        'renderLeagueFlow',
                    };
                    var fn = map[tab];
                    if (fn && FE[fn]) {
                        FE[fn](tab, p, t, skin);
                    }
                }, 80);
            });
        });
        return window.dash_clientside.no_update;
    }
    """,
    Output("vis-render-dummy", "data"),
    Input("vis-chart-store", "data"),
    Input("vis-active-tab", "data"),
    State("theme-store", "data"),
    State("skin-store", "data"),
)

# Re-render visualise charts on theme or skin toggle
clientside_callback(
    """
    function(theme, skin, chartData, activeTab) {
        if (!chartData || !chartData.players || !chartData.players.length) return window.dash_clientside.no_update;
        var p = chartData.players;
        var t = theme || 'dark';
        var FE = window._FE;
        if (!FE) return window.dash_clientside.no_update;

        requestAnimationFrame(function() {
            setTimeout(function() {
                if (FE.renderHRDiagram) {
                    FE.renderHRDiagram('hr-diagram-container', p, t, skin);
                }
                var tab = activeTab || 'd3-bubble';
                var map = {
                    'd3-bubble':             'renderBubble',
                    'd3-beeswarm':           'renderBeeswarm',
                    'd3-performance':        'renderPerformance',
                    'd3-efficiency-scatter': 'renderEfficiencyScatter',
                    'd3-shots-goals':        'renderShotsGoals',
                    'd3-global-ranking':     'renderGlobalRanking',
                    'd3-league-flow':        'renderLeagueFlow',
                };
                var fn = map[tab];
                if (fn && FE[fn]) {
                    FE[fn](tab, p, t, skin);
                }
            }, 80);
        });
        return window.dash_clientside.no_update;
    }
    """,
    Output("vis-theme-dummy", "data"),
    Input("theme-store", "data"),
    Input("skin-store", "data"),
    State("vis-chart-store", "data"),
    State("vis-active-tab", "data"),
    prevent_initial_call=True,
)


# ─── CLI ──────────────────────────────────────────────────────────────────────

def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--debug", action="store_true")
    p.add_argument("--port",  type=int, default=8050)
    p.add_argument("--host",  default="127.0.0.1")
    return p.parse_args()


if __name__ == "__main__":
    args = parse_args()
    print(f"\n  Finishing Efficiency Calculator  ->  http://{args.host}:{args.port}\n")
    app.run(debug=args.debug, host=args.host, port=args.port, threaded=True)
