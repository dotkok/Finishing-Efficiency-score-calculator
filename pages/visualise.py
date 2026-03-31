"""
Visualise page — /visualise
H–R Diagram hero + tabbed secondary charts (bubble, beeswarm, diverging bar,
efficiency scatter, shots vs goals, global ranking lollipop, league flow).
"""
from __future__ import annotations

import dash
from dash import html, dcc, Input, Output, State, callback, ALL
from components.section_header import section_header
from fes_engine import (
    store, ALL_LEAGUES, LEAGUE_DISPLAY_NAMES, POSITION_OPTIONS,
    DEFAULT_POSITIONS, _card_style, league_btn_style, pos_btn_style,
    calculate_efficiency, add_rank_and_percentile, DATA_SOURCES,
)

dash.register_page(__name__, path="/visualise", name="Visualise",
                   title="FES — Visualise")

_TABS = [
    ("tab-bubble",      "Bubble",       "d3-bubble"),
    ("tab-beeswarm",    "Beeswarm",     "d3-beeswarm"),
    ("tab-diverging",   "Diverging",    "d3-performance"),
    ("tab-efficiency",  "Efficiency",   "d3-efficiency-scatter"),
    ("tab-shots-goals", "Shots/Goals",  "d3-shots-goals"),
    ("tab-ranking",     "Ranking",      "d3-global-ranking"),
    ("tab-flow",        "League Flow",  "d3-league-flow"),
]

layout = html.Div(
    className="page-container",
    children=[
        section_header(
            "DATA VISUALISATION",
            "Explore Finishing Patterns",
            "Interactive charts mapping efficiency, volume, and output across Europe's top leagues.",
        ),

        # ── Filter bar (compact) ────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "14px 20px", "marginBottom": "18px",
                   "display": "flex", "gap": "18px",
                   "flexWrap": "wrap", "alignItems": "center"},
            children=[
                html.Div([
                    html.Label("Leagues", style={
                        "display": "block", "marginBottom": "6px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    html.Div(
                        id="vis-league-btn-row",
                        style={"display": "flex", "gap": "6px", "flexWrap": "wrap"},
                        children=[
                            html.Button(
                                lg, n_clicks=0,
                                id={"type": "vis-lg-btn", "index": lg},
                                style=league_btn_style(lg, active=True),
                            )
                            for lg in ALL_LEAGUES
                        ],
                    ),
                    dcc.Store(id="vis-selected-leagues", data=ALL_LEAGUES),
                ]),
                html.Div([
                    html.Label("Min. Shots", style={
                        "display": "block", "marginBottom": "6px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    dcc.Slider(id="vis-min-shots", min=0, max=80, step=5, value=5,
                               marks=None, tooltip={"placement": "bottom"}),
                ], style={"minWidth": "120px", "flex": "0 0 120px"}),
            ],
        ),

        # ── H–R Diagram (hero) ──────────────────────────────────────
        html.Div(
            id="hr-diagram-container",
            className="card-hover chart-card",
            style={**_card_style(), "minHeight": "460px", "overflow": "hidden",
                   "marginBottom": "18px", "padding": "20px"},
        ),

        # ── Segmented control for secondary charts ───────────────────
        html.Div(
            className="seg-control", id="chart-tabs",
            children=[
                html.Button(label, id=tab_id, n_clicks=(1 if i == 0 else 0),
                            className=("active" if i == 0 else ""))
                for i, (tab_id, label, _) in enumerate(_TABS)
            ],
        ),

        # ── Secondary chart containers ───────────────────────────────
        html.Div(id="d3-bubble", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "400px", "overflow": "hidden",
                        "marginBottom": "14px"}),
        html.Div(id="d3-beeswarm", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "400px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),
        html.Div(id="d3-performance", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "300px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),
        html.Div(id="d3-efficiency-scatter", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "400px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),
        html.Div(id="d3-shots-goals", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "400px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),
        html.Div(id="d3-global-ranking", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "300px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),
        html.Div(id="d3-league-flow", className="card-hover chart-card",
                 style={**_card_style(), "minHeight": "200px", "overflow": "hidden",
                        "marginBottom": "14px", "display": "none"}),

        # Stores
        dcc.Store(id="vis-chart-store"),
        dcc.Store(id="vis-render-dummy"),
        dcc.Store(id="vis-theme-dummy"),
        dcc.Store(id="vis-hr-dummy"),
        dcc.Store(id="vis-active-tab", data="d3-bubble"),
        # One-shot interval to re-trigger rendering after initial load
        dcc.Interval(id="vis-init-interval", interval=500, n_intervals=0, max_intervals=1),
    ],
)


# ─── Callbacks ───────────────────────────────────────────────────────────────

# League filter toggle
@callback(
    Output("vis-selected-leagues", "data"),
    Output({"type": "vis-lg-btn", "index": ALL}, "style"),
    Input({"type": "vis-lg-btn",  "index": ALL}, "n_clicks"),
    State("vis-selected-leagues", "data"),
    State("theme-store", "data"),
    prevent_initial_call=True,
)
def vis_toggle_league(clicks, current, theme):
    if not dash.ctx.triggered_id:
        return dash.no_update, dash.no_update
    lg = dash.ctx.triggered_id["index"]
    sel = list(current or ALL_LEAGUES)
    if lg in sel:
        if len(sel) > 1:
            sel.remove(lg)
    else:
        sel.append(lg)
    return sel, [league_btn_style(l, l in sel, theme) for l in ALL_LEAGUES]


# Main data pipeline for visualise page
@callback(
    Output("vis-chart-store", "data"),
    Input("vis-selected-leagues", "data"),
    Input("vis-min-shots",        "value"),
    Input("vis-init-interval",    "n_intervals"),
    State("theme-store",          "data"),
)
def vis_update_data(leagues, min_shots, _n, theme):
    store.refresh_if_stale()
    if not store.has_data():
        return None

    forwards = store.query_players(
        positions=["F", "M", "D"],
        leagues=leagues or list(LEAGUE_DISPLAY_NAMES.values()),
        min_shots=int(min_shots or 0),
    )
    if forwards.empty:
        return None

    ranked = calculate_efficiency(forwards)
    ranked = add_rank_and_percentile(ranked)

    d3_cols = ["Player", "Squad", "League", "Gls", "xG", "Sh",
               "Finishing Efficiency", "Percentile", "Rank",
               "WGP", "SSQ", "CE", "BCC"]
    available = [c for c in d3_cols if c in ranked.columns]
    return {"players": ranked[available].to_dict("records")}


# Tab switching
@callback(
    Output("vis-active-tab", "data"),
    [Input(tab_id, "n_clicks") for tab_id, _, _ in _TABS],
    prevent_initial_call=True,
)
def vis_switch_tab(*clicks):
    tid = dash.ctx.triggered_id
    if not tid:
        return dash.no_update
    for tab_id, _, container_id in _TABS:
        if tid == tab_id:
            return container_id
    return dash.no_update


# Show/hide chart containers + highlight active tab
@callback(
    [Output(container_id, "style") for _, _, container_id in _TABS],
    [Output(tab_id, "className") for tab_id, _, _ in _TABS],
    Input("vis-active-tab", "data"),
)
def vis_show_hide_charts(active_tab):
    styles = []
    classes = []
    for tab_id, _, container_id in _TABS:
        base = {**_card_style(), "overflow": "hidden", "marginBottom": "14px"}
        if container_id == active_tab:
            base["minHeight"] = "400px" if "flow" not in container_id else "200px"
            styles.append(base)
            classes.append("active")
        else:
            base["display"] = "none"
            styles.append(base)
            classes.append("")
    return styles + classes


# D3 clientside rendering callbacks are registered in app.py
# (clientside_callback in page modules doesn't fire reliably in multi-page apps)
