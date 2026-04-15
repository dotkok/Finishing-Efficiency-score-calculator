"""
Navbar — Desktop top bar + Mobile bottom tab bar.
Pattern 3: flat text nav, weight-only active state.
"""

from dash import html, dcc, clientside_callback, Input, Output, State
from datetime import datetime, timezone

import os


def _current_season_label() -> str:
    now = datetime.now(timezone.utc)
    s = now.year if now.month >= 8 else now.year - 1
    return f"{s}/{str(s + 1)[-2:]}"


HAS_APIF = bool(os.environ.get("API_FOOTBALL_KEY", ""))
DATA_SOURCES = "Understat + API-Football" if HAS_APIF else "Understat"
SEASON_LABEL = _current_season_label()


def navbar_layout():
    """Return both the desktop top bar and mobile bottom tab bar."""
    return html.Div([
        # ── Desktop top bar ──────────────────────────────────────────
        html.Nav(
            className="nav-top",
            children=[html.Div(
                className="nav-top-inner",
                children=[
                    # Left: brand + season
                    html.Div(
                        style={"display": "flex", "alignItems": "center", "gap": "12px"},
                        children=[
                            dcc.Link(
                                children=[
                                    html.Span("FES", style={
                                        "fontWeight": "800", "fontSize": "15px",
                                        "color": "var(--text)",
                                        "fontFamily": "'Syne', sans-serif",
                                        "letterSpacing": "-.02em",
                                    }),
                                ],
                                href="/",
                                style={"textDecoration": "none", "display": "flex",
                                       "alignItems": "center", "gap": "8px"},
                            ),
                            html.Span(SEASON_LABEL, className="mono-badge"),
                        ],
                    ),
                    # Center: nav links
                    html.Ul(
                        className="nav-links",
                        id="nav-links",
                        children=[
                            html.Li(dcc.Link("Home", href="/", id="nav-home")),
                            html.Li(dcc.Link("Rankings", href="/rankings", id="nav-rankings")),
                            html.Li(dcc.Link("Visualise", href="/visualise", id="nav-visualise")),
                            html.Li(dcc.Link("Calculator", href="/calculator", id="nav-calculator")),
                        ],
                    ),
                    # Right: controls
                    html.Div(
                        style={"display": "flex", "alignItems": "center",
                               "gap": "10px", "flexWrap": "wrap"},
                        children=[
                            html.Span(
                                f"● {DATA_SOURCES}",
                                style={
                                    "backgroundColor": "rgba(16,185,129,0.10)",
                                    "border": "1px solid rgba(16,185,129,0.3)",
                                    "color": "#10b981",
                                    "padding": "3px 10px", "borderRadius": "2px",
                                    "fontSize": "9px", "fontWeight": "600",
                                    "fontFamily": "'IBM Plex Mono', monospace",
                                    "letterSpacing": ".1em", "textTransform": "uppercase",
                                },
                            ),
                            html.Span(id="last-updated-text", style={
                                "color": "var(--text3)", "fontSize": "10px",
                                "fontFamily": "'IBM Plex Mono', monospace",
                            }),
                            html.Button(
                                id="skin-btn", n_clicks=0,
                                children="◈",
                                title="Toggle chromatic skin",
                                style={
                                    "backgroundColor": "var(--surface2)",
                                    "border": "1px solid var(--border)",
                                    "color": "var(--text2)",
                                    "padding": "4px 10px", "borderRadius": "2px",
                                    "cursor": "pointer", "fontSize": "13px",
                                    "lineHeight": "1",
                                },
                            ),
                            html.Button(
                                id="theme-btn", n_clicks=0,
                                children="☀️",
                                title="Toggle light / dark mode",
                                style={
                                    "backgroundColor": "var(--surface2)",
                                    "border": "1px solid var(--border)",
                                    "color": "var(--text2)",
                                    "padding": "4px 10px", "borderRadius": "2px",
                                    "cursor": "pointer", "fontSize": "14px",
                                    "lineHeight": "1",
                                },
                            ),
                            html.Button(
                                "↻ Refresh", id="refresh-btn", n_clicks=0,
                                style={
                                    "backgroundColor": "rgba(0,212,255,0.08)",
                                    "color": "var(--accent)",
                                    "border": "1px solid rgba(0,212,255,0.25)",
                                    "padding": "4px 14px", "borderRadius": "2px",
                                    "cursor": "pointer", "fontSize": "10px",
                                    "fontWeight": "600",
                                    "fontFamily": "'IBM Plex Mono', monospace",
                                    "letterSpacing": ".1em", "textTransform": "uppercase",
                                },
                            ),
                            html.Span(id="refresh-status", style={
                                "color": "#10b981", "fontSize": "10px",
                                "fontFamily": "'IBM Plex Mono', monospace",
                            }),
                        ],
                    ),
                ],
            )],
        ),

        # ── Mobile bottom tab bar ────────────────────────────────────
        html.Nav(
            className="nav-bottom",
            children=[html.Div(
                className="nav-bottom-inner",
                children=[
                    dcc.Link(
                        children=[
                            html.Span("⌂", className="nav-icon"),
                            html.Span("Home"),
                        ],
                        href="/", id="nav-mob-home",
                    ),
                    dcc.Link(
                        children=[
                            html.Span("☰", className="nav-icon"),
                            html.Span("Rankings"),
                        ],
                        href="/rankings", id="nav-mob-rankings",
                    ),
                    dcc.Link(
                        children=[
                            html.Span("◔", className="nav-icon"),
                            html.Span("Visualise"),
                        ],
                        href="/visualise", id="nav-mob-visualise",
                    ),
                    dcc.Link(
                        children=[
                            html.Span("⊞", className="nav-icon"),
                            html.Span("Calculator"),
                        ],
                        href="/calculator", id="nav-mob-calculator",
                    ),
                ],
            )],
        ),
    ])
