"""
Rankings page — /rankings
Filters, paginated table, player drawer, player comparison.
"""
from __future__ import annotations

import dash
from dash import html, dcc, dash_table, Input, Output, State, no_update, ctx, ALL, clientside_callback, callback
import pandas as pd
from datetime import datetime
import os
import threading
import logging

from components.section_header import section_header
from fes_engine import (
    store, ALL_LEAGUES, LEAGUE_DISPLAY_NAMES, POSITION_OPTIONS,
    DEFAULT_POSITIONS, TABLE_COLS, _card_style, kpi_card, mini_stat,
    league_btn_style, pos_btn_style, _rgba, _t, _lc, _chart_layout,
    _dark_legend, LEAGUE_COLORS, DATA_SOURCES, PERSISTENT_DB,
    calculate_efficiency, add_rank_and_percentile,
)

log = logging.getLogger("rankings")

dash.register_page(__name__, path="/rankings", name="Rankings",
                   title="FES — Rankings")

import plotly.graph_objects as go
_MONO = "IBM Plex Mono, Space Mono, monospace"
_SANS = "Syne, system-ui, sans-serif"


# ─── Layout ──────────────────────────────────────────────────────────────────

layout = html.Div(
    className="page-container",
    children=[
        section_header(
            "LEADERBOARD",
            "Player Rankings",
            "Filter by league, position, and club to explore finishing efficiency across Europe's top 5 leagues.",
        ),

        # ── Filter bar ────────────────────────────────────────────────
        html.Div(
            className="filter-bar",
            style={**_card_style(), "padding": "18px 24px", "marginBottom": "18px",
                   "display": "flex", "gap": "24px",
                   "flexWrap": "wrap", "alignItems": "flex-end"},
            children=[
                # League toggles
                html.Div([
                    html.Label("Leagues", style={
                        "display": "block", "marginBottom": "10px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    html.Div(
                        id="league-btn-row",
                        style={"display": "flex", "gap": "6px", "flexWrap": "wrap"},
                        children=[
                            html.Button(
                                lg, n_clicks=0,
                                id={"type": "lg-btn", "index": lg},
                                style=league_btn_style(lg, active=True),
                            )
                            for lg in ALL_LEAGUES
                        ],
                    ),
                    dcc.Store(id="selected-leagues", data=ALL_LEAGUES),
                ]),

                # Position toggles
                html.Div([
                    html.Label("Positions", style={
                        "display": "block", "marginBottom": "10px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    html.Div(
                        id="pos-btn-row",
                        style={"display": "flex", "gap": "6px", "flexWrap": "wrap"},
                        children=[
                            html.Button(
                                opt["label"], n_clicks=0,
                                id={"type": "pos-btn", "index": opt["value"]},
                                style=pos_btn_style(opt["value"], active=(opt["value"] in DEFAULT_POSITIONS)),
                            )
                            for opt in POSITION_OPTIONS
                        ],
                    ),
                    dcc.Store(id="selected-positions", data=DEFAULT_POSITIONS),
                ]),

                # Club search
                html.Div(style={"flex": "1", "minWidth": "150px"}, children=[
                    html.Label("Club", style={
                        "display": "block", "marginBottom": "10px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    dcc.Input(
                        id="club-filter", type="text",
                        placeholder="Search club…", debounce=True,
                        style={
                            "width": "100%", "padding": "7px 12px",
                            "borderRadius": "4px", "fontSize": "12px",
                            "outline": "none", "boxSizing": "border-box",
                        },
                    ),
                ]),

                # Min shots
                html.Div(style={"flex": "1", "minWidth": "180px"}, children=[
                    html.Label(id="min-shots-label", children="Min. Shots: 0",
                               style={
                                   "display": "block", "marginBottom": "14px",
                                   "fontSize": "9px", "fontWeight": "600",
                                   "color": "var(--text3)", "textTransform": "uppercase",
                                   "letterSpacing": "1.4px",
                                   "fontFamily": "'IBM Plex Mono', monospace",
                               }),
                    dcc.Slider(
                        id="min-shots", min=0, max=60, step=5, value=0,
                        marks={i: {"label": str(i),
                                   "style": {"color": "var(--text3)", "fontSize": "9px",
                                             "fontFamily": "'IBM Plex Mono', monospace"}}
                               for i in range(0, 65, 15)},
                        tooltip={"placement": "top", "always_visible": False},
                    ),
                ]),

                # Min minutes
                html.Div(style={"flex": "1", "minWidth": "200px"}, children=[
                    html.Label(id="min-mins-label", children="Min. Minutes: 0",
                               style={
                                   "display": "block", "marginBottom": "14px",
                                   "fontSize": "9px", "fontWeight": "600",
                                   "color": "var(--text3)", "textTransform": "uppercase",
                                   "letterSpacing": "1.4px",
                                   "fontFamily": "'IBM Plex Mono', monospace",
                               }),
                    dcc.Slider(
                        id="min-minutes", min=0, max=2000, step=100, value=0,
                        marks={i: {"label": str(i),
                                   "style": {"color": "var(--text3)", "fontSize": "9px",
                                             "fontFamily": "'IBM Plex Mono', monospace"}}
                               for i in range(0, 2100, 500)},
                        tooltip={"placement": "top", "always_visible": False},
                    ),
                ]),

                # Top N
                html.Div(style={"width": "110px"}, children=[
                    html.Label("Top N", style={
                        "display": "block", "marginBottom": "10px",
                        "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    dcc.Dropdown(
                        id="top-n",
                        options=[{"label": str(n), "value": n}
                                 for n in [10, 20, 30, 50, 100]],
                        value=30, clearable=False,
                        className="dark-dd",
                        style={"fontSize": "12px"},
                    ),
                ]),

                # Export
                html.Div([
                    html.Label("\u00a0", style={"display": "block", "marginBottom": "10px",
                                                "fontSize": "10px"}),
                    html.Button(
                        "⬇ Export CSV", id="download-btn", n_clicks=0,
                        style={
                            "backgroundColor": "rgba(0,212,255,0.08)",
                            "color": "var(--accent)",
                            "border": "1px solid rgba(0,212,255,0.25)",
                            "padding": "7px 16px", "borderRadius": "2px",
                            "cursor": "pointer", "fontSize": "10px",
                            "fontWeight": "600", "whiteSpace": "nowrap",
                            "fontFamily": "'IBM Plex Mono', monospace",
                            "letterSpacing": ".08em", "textTransform": "uppercase",
                        },
                    ),
                    dcc.Download(id="download-csv"),
                ]),
            ],
        ),

        # ── KPI cards (stat strip) ───────────────────────────────────
        html.Div(
            id="summary-stats",
            className="kpi-grid",
            style={
                "display": "grid",
                "gridTemplateColumns": "repeat(auto-fit, minmax(200px, 1fr))",
                "gap": "14px", "marginBottom": "18px",
            },
        ),

        # ── Player Spotlight ─────────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "18px 24px", "marginBottom": "18px"},
            children=[
                html.Label("Player Spotlight", style={
                    "display": "block", "marginBottom": "10px",
                    "fontSize": "9px", "fontWeight": "600",
                    "color": "var(--text3)", "textTransform": "uppercase",
                    "letterSpacing": "1.4px",
                    "fontFamily": "'IBM Plex Mono', monospace",
                }),
                html.Div(
                    style={"display": "flex", "gap": "12px", "alignItems": "center"},
                    children=[
                        dcc.Dropdown(
                            id="player-search",
                            options=[],
                            placeholder="Search a player by name…",
                            clearable=True, className="dark-dd",
                            style={"flex": "1", "fontSize": "13px", "maxWidth": "420px"},
                        ),
                        html.Span("← select a player to open their card",
                                  style={"color": "var(--text3)", "fontSize": "12px"}),
                    ],
                ),
                html.Div(id="d3-player-card",
                         style={"minHeight": "0", "marginTop": "14px",
                                "overflow": "hidden", "transition": "min-height 0.3s"}),
                html.Div(id="d3-radar-chart",
                         style={"minHeight": "0", "marginTop": "14px", "overflow": "hidden"}),
                html.Div(id="d3-shot-timeline",
                         style={"minHeight": "0", "marginTop": "14px", "overflow": "hidden"}),
            ],
        ),

        # ── Player Comparison ────────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "18px 24px", "marginBottom": "18px"},
            children=[
                html.Label("Player Comparison", style={
                    "fontSize": "9px", "fontWeight": "700",
                    "textTransform": "uppercase", "letterSpacing": "2px",
                    "color": "var(--accent)", "background": "var(--surface2)",
                    "padding": "4px 12px", "borderRadius": "3px",
                    "fontFamily": "'IBM Plex Mono', monospace",
                }),
                html.Div(
                    className="comparison-row",
                    style={"display": "flex", "gap": "12px", "marginTop": "12px",
                           "flexWrap": "wrap", "alignItems": "center"},
                    children=[
                        dcc.Dropdown(
                            id="compare-player-a", options=[],
                            placeholder="Player A…", clearable=True,
                            className="dark-dd",
                            style={"flex": "1", "fontSize": "13px", "minWidth": "200px"},
                        ),
                        html.Span("vs", style={
                            "color": "var(--text3)", "fontSize": "14px", "fontWeight": "800",
                        }),
                        dcc.Dropdown(
                            id="compare-player-b", options=[],
                            placeholder="Player B…", clearable=True,
                            className="dark-dd",
                            style={"flex": "1", "fontSize": "13px", "minWidth": "200px"},
                        ),
                    ],
                ),
                html.Div(id="d3-comparison",
                         style={"minHeight": "0", "marginTop": "14px", "overflow": "hidden"}),
            ],
        ),

        # ── Table ────────────────────────────────────────────────────
        html.Div(
            className="table-wrap",
            style={**_card_style(), "padding": "20px", "overflowX": "auto"},
            children=[
                html.Div(
                    style={"display": "flex", "justifyContent": "space-between",
                           "alignItems": "center", "marginBottom": "16px"},
                    children=[
                        html.H3("Ranked Players", style={
                            "margin": "0", "fontSize": "15px",
                            "fontWeight": "800", "color": "var(--text)",
                            "fontFamily": "'Syne', sans-serif",
                            "letterSpacing": "-.01em",
                        }),
                        html.Span(id="table-subtitle",
                                  style={"color": "var(--text3)", "fontSize": "12px"}),
                    ],
                ),
                dash_table.DataTable(
                    id="ranked-table",
                    columns=[
                        {"name": "#",           "id": "Rank",               "type": "numeric"},
                        {"name": "Player",      "id": "Player"},
                        {"name": "Club",        "id": "Squad"},
                        {"name": "League",      "id": "League"},
                        {"name": "Eff. Score",  "id": "Finishing Efficiency",
                         "type": "numeric", "format": {"specifier": ".2f"}},
                        {"name": "Goals",       "id": "Gls",  "type": "numeric"},
                        {"name": "xG",          "id": "xG",
                         "type": "numeric", "format": {"specifier": ".2f"}},
                        {"name": "Shots",       "id": "Sh",   "type": "numeric"},
                        {"name": "Percentile",  "id": "Percentile",
                         "type": "numeric", "format": {"specifier": ".0f"}},
                    ],
                    page_current=0, page_size=20, page_count=1,
                    page_action="custom", sort_action="custom",
                    sort_mode="single", sort_by=[],
                    row_selectable="single", selected_rows=[],
                    style_table={"overflowX": "auto", "borderRadius": "8px",
                                 "overflow": "hidden"},
                    style_header={
                        "backgroundColor": "var(--surface2)",
                        "color": "var(--accent)",
                        "fontWeight": "600", "fontSize": "9px",
                        "textTransform": "uppercase", "letterSpacing": "1px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                        "border": "none",
                        "borderBottom": "1px solid var(--border)",
                        "textAlign": "center", "padding": "11px 16px",
                    },
                    style_cell={
                        "backgroundColor": "var(--surface)",
                        "color": "var(--text)",
                        "border": "none",
                        "borderBottom": "1px solid var(--border)",
                        "textAlign": "center",
                        "padding": "10px 16px", "fontSize": "12px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    },
                    style_cell_conditional=[
                        {"if": {"column_id": "Player"},
                         "textAlign": "left", "fontWeight": "600",
                         "color": "var(--text)", "fontFamily": "'Syne', sans-serif"},
                        {"if": {"column_id": "Squad"},
                         "textAlign": "left", "color": "var(--text2)"},
                    ],
                    style_data_conditional=[
                        {"if": {"row_index": "odd"},
                         "backgroundColor": "var(--surface2)"},
                        {"if": {"filter_query": "{Percentile} >= 90"},
                         "backgroundColor": "rgba(245,158,11,0.08)",
                         "color": "#f59e0b", "fontWeight": "700"},
                        {"if": {"filter_query": "{Percentile} >= 75 && {Percentile} < 90"},
                         "backgroundColor": "rgba(16,185,129,0.06)",
                         "color": "#10b981"},
                        {"if": {"filter_query": "{Percentile} >= 50 && {Percentile} < 75"},
                         "backgroundColor": "rgba(0,212,255,0.05)",
                         "color": "#00d4ff"},
                        {"if": {"state": "selected"},
                         "backgroundColor": "rgba(0,212,255,0.12)",
                         "border": "1px solid rgba(0,212,255,0.4)"},
                    ],
                ),
            ],
        ),

        # ── Player modal (overlay, kept for table/chart clicks) ──────
        html.Div(
            id="player-modal",
            style={"display": "none"},
            children=[
                html.Div(
                    style={
                        "background": "var(--surface)",
                        "border": "1px solid var(--border)",
                        "borderTop": "3px solid var(--accent)",
                        "borderRadius": "6px",
                        "maxWidth": "460px", "width": "92%",
                        "maxHeight": "90vh", "overflowY": "auto",
                        "boxShadow": "0 40px 100px rgba(0,0,0,0.8)",
                        "position": "relative",
                    },
                    children=[
                        html.Button(
                            "✕", id="close-modal-btn", n_clicks=0,
                            style={
                                "position": "absolute", "top": "14px", "right": "16px",
                                "background": "rgba(255,255,255,0.08)",
                                "border": "1px solid var(--border)",
                                "color": "var(--text2)", "fontSize": "14px",
                                "cursor": "pointer", "width": "28px", "height": "28px",
                                "borderRadius": "50%", "lineHeight": "28px",
                                "textAlign": "center", "zIndex": "10", "fontWeight": "700",
                            },
                        ),
                        html.Div(id="player-modal-content"),
                    ],
                ),
            ],
        ),

        # ── Stores ───────────────────────────────────────────────────
        dcc.Store(id="ranked-store"),
        dcc.Store(id="d3-chart-store"),
        dcc.Store(id="d3-click-store"),
        dcc.Store(id="d3-render-dummy"),   # kept for compatibility
        dcc.Store(id="d3-theme-dummy"),   # kept for compatibility
        dcc.Store(id="d3-card-dummy"),
        dcc.Store(id="d3-shot-data"),
        dcc.Store(id="compare-shot-data-a"),
        dcc.Store(id="compare-shot-data-b"),
        dcc.Store(id="d3-compare-dummy"),
        dcc.Store(id="d3-radar-dummy"),
        dcc.Store(id="d3-timeline-dummy"),
        html.Button(id="_d3-click-trigger", n_clicks=0, style={"display": "none"}),
        dcc.Interval(id="refresh-interval", interval=15_000, n_intervals=0),
    ],
)


# ─── Callbacks ───────────────────────────────────────────────────────────────

MODAL_HIDDEN  = {"display": "none"}
MODAL_VISIBLE = {
    "display": "flex", "position": "fixed",
    "top": "0", "left": "0", "width": "100%", "height": "100%",
    "backgroundColor": "rgba(0,0,0,0.8)",
    "backdropFilter": "blur(8px)", "-webkit-backdropFilter": "blur(8px)",
    "zIndex": "1000", "alignItems": "center", "justifyContent": "center",
}


# League toggle
@callback(
    Output("selected-leagues", "data"),
    Output({"type": "lg-btn", "index": ALL}, "style"),
    Input({"type": "lg-btn",  "index": ALL}, "n_clicks"),
    State("selected-leagues", "data"),
    State("theme-store",      "data"),
    prevent_initial_call=True,
)
def toggle_league(_, selected, theme):
    triggered = ctx.triggered_id
    if not triggered or not isinstance(triggered, dict):
        return selected, [league_btn_style(lg, lg in selected, theme) for lg in ALL_LEAGUES]
    lg = triggered["index"]
    new_sel = [x for x in selected if x != lg] if lg in selected else selected + [lg]
    if not new_sel:
        new_sel = selected
    return new_sel, [league_btn_style(lg, lg in new_sel, theme) for lg in ALL_LEAGUES]


# Position toggle
@callback(
    Output("selected-positions", "data"),
    Output({"type": "pos-btn", "index": ALL}, "style"),
    Input({"type": "pos-btn",  "index": ALL}, "n_clicks"),
    State("selected-positions", "data"),
    State("theme-store",        "data"),
    prevent_initial_call=True,
)
def toggle_position(_, selected, theme):
    triggered = ctx.triggered_id
    if not triggered or not isinstance(triggered, dict):
        return selected, [pos_btn_style(o["value"], o["value"] in selected, theme) for o in POSITION_OPTIONS]
    pos = triggered["index"]
    new_sel = [x for x in selected if x != pos] if pos in selected else selected + [pos]
    if not new_sel:
        new_sel = selected
    return new_sel, [pos_btn_style(o["value"], o["value"] in new_sel, theme) for o in POSITION_OPTIONS]


# Slider labels
@callback(
    Output("min-shots-label", "children"),
    Output("min-mins-label",  "children"),
    Input("min-shots",        "value"),
    Input("min-minutes",      "value"),
)
def update_slider_labels(shots, mins):
    return f"Min. Shots: {shots or 0}", f"Min. Minutes: {mins or 0}"


# Main dashboard callback
@callback(
    Output("summary-stats",      "children"),
    Output("d3-chart-store",     "data"),
    Output("ranked-store",       "data"),
    Output("ranked-table",       "page_count"),
    Output("last-updated-text",  "children"),
    Output("table-subtitle",     "children"),
    Input("selected-leagues",    "data"),
    Input("selected-positions",  "data"),
    Input("club-filter",         "value"),
    Input("min-shots",           "value"),
    Input("min-minutes",         "value"),
    Input("top-n",               "value"),
    Input("refresh-interval",    "n_intervals"),
    State("theme-store",         "data"),
)
def update_dashboard(leagues, positions, club, min_shots, min_minutes, top_n, _n, theme):
    store.refresh_if_stale()
    th = theme or "dark"

    ts = store.last_updated()
    if ts:
        try:
            updated_label = "Updated " + datetime.fromisoformat(ts).strftime("%d %b %Y · %H:%M") + " UTC"
        except Exception:
            updated_label = f"Updated: {ts}"
    else:
        updated_label = f"Fetching from {DATA_SOURCES}…" if not os.path.exists(PERSISTENT_DB) else "Awaiting data"

    if not store.has_data():
        card = html.Div(
            style={
                **_card_style(),
                "gridColumn": "1/-1", "padding": "64px 40px", "textAlign": "center",
                "borderTop": "3px solid var(--accent)",
            },
            children=[
                html.P("⚡", style={"fontSize": "40px", "margin": "0 0 16px"}),
                html.H3("Fetching live data…", style={
                    "margin": "0 0 8px", "color": "var(--text)",
                    "fontSize": "18px", "fontWeight": "800",
                    "fontFamily": "'Syne', sans-serif",
                }),
                html.P(f"// Connecting to {DATA_SOURCES}", style={
                    "color": "var(--muted)", "margin": "0 0 6px", "fontSize": "12px",
                    "fontFamily": "'IBM Plex Mono', monospace",
                }),
                html.P("First run takes ~30–60 s. Page refreshes automatically.", style={
                    "color": "var(--text3)", "fontSize": "11px",
                    "fontFamily": "'IBM Plex Mono', monospace",
                }),
            ],
        )
        return [card], None, [], 1, updated_label, ""

    sel_pos = positions or DEFAULT_POSITIONS
    forwards = store.query_players(
        positions=sel_pos,
        leagues=leagues or list(LEAGUE_DISPLAY_NAMES.values()),
        club=club or None,
        min_shots=int(min_shots or 0),
        min_minutes=int(min_minutes or 0),
    )

    _pos_labels = {"F": "forwards", "M": "midfielders", "D": "defenders"}
    pos_label = " + ".join(_pos_labels.get(p, p) for p in sorted(sel_pos))

    if forwards.empty:
        return ([kpi_card("⚽", "Players", "0", "", "#3d195b")],
                None, [], 1, updated_label, "")

    ranked   = calculate_efficiency(forwards)
    ranked   = add_rank_and_percentile(ranked)
    top      = ranked.head(int(top_n or 30))
    n_leagues = ranked["League"].unique().tolist()

    cards = [
        kpi_card("👥", "Players",        str(len(ranked)),
                 f"{len(n_leagues)} league{'s' if len(n_leagues) > 1 else ''}",
                 "var(--accent)"),
        kpi_card("📊", "Avg Efficiency",  f"{ranked['Finishing Efficiency'].mean():.2f}",
                 "mean score", "#22d3ee"),
        kpi_card("⭐", "Top Player",      ranked.iloc[0]["Player"],
                 ranked.iloc[0]["Squad"], "#fbbf24"),
        kpi_card("🎯", "Best Score",      f"{ranked.iloc[0]['Finishing Efficiency']:.2f}",
                 f"{ranked.iloc[0]['Percentile']:.0f}th percentile", "#34d399"),
    ]

    d3_cols = ["Player", "Squad", "League", "Gls", "xG", "Sh",
               "Finishing Efficiency", "Percentile", "Rank",
               "WGP", "SSQ", "CE", "BCC"]
    available_d3 = [c for c in d3_cols if c in ranked.columns]
    d3_data = {"players": ranked[available_d3].to_dict("records")}

    available  = [c for c in TABLE_COLS if c in ranked.columns]
    store_data = top[available].to_dict("records")
    page_count = max(1, -(-len(store_data) // 20))

    return (
        cards, d3_data,
        store_data, page_count, updated_label,
        f"Top {len(top)} of {len(ranked)} {pos_label}",
    )


# Table pagination
@callback(
    Output("ranked-table", "data"),
    Input("ranked-table",  "page_current"),
    Input("ranked-table",  "sort_by"),
    Input("ranked-store",  "data"),
)
def paginate_table(page_current, sort_by, store_data):
    if not store_data:
        return []
    df = pd.DataFrame(store_data)
    if sort_by:
        df = df.sort_values(sort_by[0]["column_id"],
                            ascending=sort_by[0]["direction"] == "asc")
    s = (page_current or 0) * 20
    return df.iloc[s: s + 20].to_dict("records")


# CSV export
@callback(
    Output("download-csv", "data"),
    Input("download-btn",  "n_clicks"),
    State("ranked-store",  "data"),
    prevent_initial_call=True,
)
def download_data(_, store_data):
    if not store_data:
        return no_update
    return dcc.send_data_frame(
        pd.DataFrame(store_data).to_csv, "finishing_efficiency.csv", index=False,
    )


# Sync player dropdown options
@callback(
    Output("player-search",    "options"),
    Output("compare-player-a", "options"),
    Output("compare-player-b", "options"),
    Input("d3-chart-store",    "data"),
)
def sync_player_dropdowns(chart_data):
    if not chart_data or not chart_data.get("players"):
        return [], [], []
    names = sorted({p["Player"] for p in chart_data["players"]})
    opts = [{"label": n, "value": n} for n in names]
    return opts, opts, opts


# Fetch shot data for selected player
@callback(
    Output("d3-shot-data", "data"),
    Input("player-search",  "value"),
    Input("d3-click-store", "data"),
    prevent_initial_call=True,
)
def fetch_player_shots(search_name, d3_click):
    triggered = ctx.triggered_id
    player_name = None
    if triggered == "player-search":
        player_name = search_name
    elif triggered == "d3-click-store" and d3_click:
        player_name = d3_click.get("Player") if isinstance(d3_click, dict) else None
    if not player_name:
        return None
    shots = store.player_shots(player_name)
    return shots if shots else None


# Fetch shot data for comparison players
@callback(
    Output("compare-shot-data-a", "data"),
    Output("compare-shot-data-b", "data"),
    Input("compare-player-a", "value"),
    Input("compare-player-b", "value"),
    prevent_initial_call=True,
)
def fetch_comparison_shots(player_a, player_b):
    shots_a = store.player_shots(player_a) if player_a else None
    shots_b = store.player_shots(player_b) if player_b else None
    return shots_a, shots_b


# Player modal
def _build_modal(player_data: dict, ranked=None):
    league  = player_data.get("League", "")
    color   = LEAGUE_COLORS["dark"].get(league, "#00d4ff")
    fe      = float(player_data.get("Finishing Efficiency") or 0)
    pct     = float(player_data.get("Percentile") or 0)
    sot     = player_data.get("SoT")
    sot_d   = int(sot) if sot not in (None, "", "—") else "—"
    gls     = int(player_data.get("Gls") or 0)
    xg_v    = float(player_data.get("xG") or 0)
    sh      = int(player_data.get("Sh") or 0)

    if   pct >= 90: tier, tc = "Elite",         "#f59e0b"
    elif pct >= 75: tier, tc = "Above Average",  "#10b981"
    elif pct >= 50: tier, tc = "Average",         "#00d4ff"
    else:           tier, tc = "Below Average",   "#8899aa"

    league_rank_text = ""
    if ranked is not None:
        league_sub = ranked[ranked["League"] == league].reset_index(drop=True)
        match = league_sub[league_sub["Player"] == player_data.get("Player", "")]
        if not match.empty:
            pos = int(match.index[0]) + 1
            league_rank_text = f"#{pos} in {league} · #{int(player_data.get('Rank', 0))} overall"

    content = [
        html.Div(
            style={"padding": "28px 28px 20px", "borderBottom": "1px solid var(--border)",
                   "position": "relative", "overflow": "hidden"},
            children=[
                html.Div(style={
                    "position": "absolute", "top": "-40px", "right": "-40px",
                    "width": "160px", "height": "160px", "borderRadius": "50%",
                    "background": f"radial-gradient(circle,{color}28,transparent 70%)",
                    "pointerEvents": "none",
                }),
                html.Div(style={"display": "flex", "alignItems": "center",
                                "gap": "10px", "marginBottom": "12px"},
                         children=[
                             html.Div(style={"width": "3px", "height": "42px",
                                             "backgroundColor": color, "borderRadius": "0px"}),
                             html.Div([
                                 html.H2(player_data.get("Player", "Unknown"), style={
                                     "margin": "0", "fontSize": "19px",
                                     "fontWeight": "800", "color": "var(--text)",
                                     "paddingRight": "32px",
                                     "fontFamily": "'Syne', sans-serif",
                                     "letterSpacing": "-.02em",
                                 }),
                                 html.P(
                                     f"{player_data.get('Squad', '')}  ·  {league}",
                                     style={"margin": "3px 0 0", "color": "var(--muted)",
                                            "fontSize": "10px",
                                            "fontFamily": "'IBM Plex Mono', monospace"},
                                 ),
                             ]),
                         ]),
                html.Div(style={"display": "flex", "gap": "8px", "flexWrap": "wrap"},
                         children=[
                             html.Span(tier, style={
                                 "backgroundColor": _rgba(tc, 0.12),
                                 "border": f"1px solid {tc}",
                                 "color": tc, "padding": "2px 10px", "borderRadius": "2px",
                                 "fontSize": "9px", "fontWeight": "600",
                                 "textTransform": "uppercase", "letterSpacing": "1px",
                                 "fontFamily": "'IBM Plex Mono', monospace",
                             }),
                             html.Span(league_rank_text, style={
                                 "color": "var(--text3)", "fontSize": "10px",
                                 "alignSelf": "center",
                                 "fontFamily": "'IBM Plex Mono', monospace",
                             }) if league_rank_text else None,
                         ]),
            ],
        ),
        html.Div(
            style={"padding": "20px 24px"},
            children=[
                html.Div(
                    style={"display": "grid",
                           "gridTemplateColumns": "repeat(auto-fit, minmax(70px, 1fr))",
                           "gap": "8px", "marginBottom": "18px"},
                    children=[
                        mini_stat("Goals",  gls),
                        mini_stat("xG",     f"{xg_v:.2f}"),
                        mini_stat("Shots",  sh),
                        mini_stat("SoT",    sot_d),
                    ],
                ),
                html.Div(
                    style={
                        "background": "var(--surface2)",
                        "border": "1px solid var(--border)",
                        "borderLeft": f"3px solid {color}",
                        "borderRadius": "4px", "padding": "16px 18px",
                    },
                    children=[
                        html.Div(
                            style={"display": "flex", "justifyContent": "space-between",
                                   "alignItems": "baseline", "marginBottom": "12px"},
                            children=[
                                html.Span("Finishing Efficiency Score", style={
                                    "fontSize": "9px", "color": "var(--text3)",
                                    "fontWeight": "600", "textTransform": "uppercase",
                                    "letterSpacing": "1.2px",
                                    "fontFamily": "'IBM Plex Mono', monospace",
                                }),
                                html.Span(f"{fe:.2f}", style={
                                    "fontSize": "36px", "fontWeight": "800",
                                    "color": color, "lineHeight": "1",
                                    "fontFamily": "'Syne', sans-serif",
                                }),
                            ],
                        ),
                        html.Div(
                            style={"backgroundColor": "var(--border)",
                                   "borderRadius": "2px", "height": "3px", "overflow": "hidden"},
                            children=[html.Div(style={
                                "width": f"{min(pct, 100):.1f}%", "height": "100%",
                                "background": f"linear-gradient(90deg,{_rgba(color,0.6)},{color})",
                                "borderRadius": "2px",
                            })],
                        ),
                        html.P(f"{pct:.0f}th percentile among filtered players", style={
                            "margin": "8px 0 0", "fontSize": "10px",
                            "color": "var(--text3)",
                            "fontFamily": "'IBM Plex Mono', monospace",
                        }),
                        html.P(
                            f"FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC  =  {fe:.2f}",
                            style={"margin": "10px 0 0", "fontSize": "10px",
                                   "color": "var(--accent)",
                                   "fontFamily": "'IBM Plex Mono', monospace"},
                        ),
                    ],
                ),
            ],
        ),
    ]
    return MODAL_VISIBLE, content


@callback(
    Output("player-modal",         "style"),
    Output("player-modal-content", "children"),
    Input("ranked-table",          "active_cell"),
    Input("player-search",         "value"),
    Input("d3-click-store",        "data"),
    Input("close-modal-btn",       "n_clicks"),
    State("ranked-table",          "data"),
    State("ranked-store",          "data"),
    State("d3-chart-store",        "data"),
    prevent_initial_call=True,
)
def toggle_player_modal(active_cell, search_val,
                        d3_click, _close, table_page, store_data,
                        chart_data):
    triggered = ctx.triggered_id
    if triggered == "close-modal-btn":
        return MODAL_HIDDEN, []

    all_players = chart_data.get("players", []) if chart_data else []
    ranked_df = pd.DataFrame(store_data) if store_data else None

    player_data = None

    if triggered == "d3-click-store" and d3_click:
        player_data = d3_click

    elif triggered == "ranked-table" and active_cell and table_page:
        row = active_cell.get("row")
        if row is not None and row < len(table_page):
            player_data = table_page[row]

    elif triggered == "player-search" and search_val and all_players:
        matches = [r for r in all_players if r.get("Player") == search_val]
        if matches:
            player_data = matches[0]

    if not player_data:
        return MODAL_HIDDEN, []

    return _build_modal(player_data, ranked_df)


# Manual refresh
_refresh_lock = threading.Lock()

def _run_fetch():
    log.info("Data fetch starting (%s)…", DATA_SOURCES)
    try:
        from data_fetcher import run_fetch
        HAS_APIF = bool(os.environ.get("API_FOOTBALL_KEY", ""))
        run_fetch(understat_only=not HAS_APIF)
        log.info("Data fetch complete.")
    except ImportError as exc:
        log.warning("Missing dependency: %s", exc)
    except Exception as exc:
        log.warning("Data fetch failed: %s", exc)


@callback(
    Output("refresh-status", "children"),
    Input("refresh-btn",     "n_clicks"),
    prevent_initial_call=True,
)
def trigger_refresh(n_clicks):
    if not n_clicks:
        return no_update
    if not _refresh_lock.acquire(blocking=False):
        return "Already refreshing…"
    def _fetch():
        try:
            _run_fetch()
        finally:
            _refresh_lock.release()
    threading.Thread(target=_fetch, daemon=True).start()
    return "Refreshing… (~30–60 s)"


# ── Clientside callbacks for D3 charts ───────────────────────────────────────
# Note: renderAll (bubble, beeswarm, etc.) is handled on /visualise page.
# Rankings only renders player-specific D3 (card, radar, timeline, comparison).

# D3 fallback: hidden-button click → d3-click-store
clientside_callback(
    """
    function(n) {
        var d = window._d3ClickData;
        if (!d) return window.dash_clientside.no_update;
        window._d3ClickData = null;
        return d;
    }
    """,
    Output("d3-click-store",     "data"),
    Input("_d3-click-trigger",   "n_clicks"),
    prevent_initial_call=True,
)

# D3: render player micro card + radar + timeline
clientside_callback(
    """
    function(playerName, shotData, d3Click, chartData, theme) {
        var name = playerName;
        if (!name && d3Click && d3Click.Player) { name = d3Click.Player; }
        if (!name || !chartData || !chartData.players) {
            var el = document.getElementById('d3-player-card');
            if (el) { el.innerHTML = ''; el.style.minHeight = '0'; }
            var r = document.getElementById('d3-radar-chart');
            if (r) { r.innerHTML = ''; r.style.minHeight = '0'; }
            var tl = document.getElementById('d3-shot-timeline');
            if (tl) { tl.innerHTML = ''; tl.style.minHeight = '0'; }
            return window.dash_clientside.no_update;
        }
        var players = chartData.players;
        var found = null;
        for (var i = 0; i < players.length; i++) {
            if (players[i].Player === name) { found = players[i]; break; }
        }
        if (found && window._FE) {
            var el = document.getElementById('d3-player-card');
            if (el) el.style.minHeight = '220px';
            if (window._FE.renderPlayerCard) {
                window._FE.renderPlayerCard('d3-player-card', found, players, theme || 'dark', shotData);
            }
            if (window._FE.renderRadar) {
                window._FE.renderRadar('d3-radar-chart', found, players, theme || 'dark');
            }
            if (window._FE.renderShotTimeline && shotData) {
                window._FE.renderShotTimeline('d3-shot-timeline', shotData, found, theme || 'dark');
            }
        }
        return window.dash_clientside.no_update;
    }
    """,
    Output("d3-card-dummy",   "data"),
    Input("player-search",    "value"),
    Input("d3-shot-data",     "data"),
    Input("d3-click-store",   "data"),
    State("d3-chart-store",   "data"),
    State("theme-store",      "data"),
    prevent_initial_call=True,
)

# D3: render player comparison
clientside_callback(
    """
    function(playerA, playerB, shotsA, shotsB, chartData, theme) {
        if (!playerA || !playerB || !chartData || !chartData.players) {
            var el = document.getElementById('d3-comparison');
            if (el) { el.innerHTML = ''; el.style.minHeight = '0'; }
            return window.dash_clientside.no_update;
        }
        var players = chartData.players;
        var foundA = null, foundB = null;
        for (var i = 0; i < players.length; i++) {
            if (players[i].Player === playerA) foundA = players[i];
            if (players[i].Player === playerB) foundB = players[i];
        }
        if (foundA && foundB && window._FE && window._FE.renderComparison) {
            window._FE.renderComparison('d3-comparison', foundA, foundB,
                                        players, theme || 'dark', shotsA, shotsB);
        }
        return window.dash_clientside.no_update;
    }
    """,
    Output("d3-compare-dummy",     "data"),
    Input("compare-player-a",     "value"),
    Input("compare-player-b",     "value"),
    Input("compare-shot-data-a",  "data"),
    Input("compare-shot-data-b",  "data"),
    State("d3-chart-store",       "data"),
    State("theme-store",          "data"),
    prevent_initial_call=True,
)
