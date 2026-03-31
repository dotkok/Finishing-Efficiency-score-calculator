"""
Home page — /
Hero headline, FES definition, formula pill, CTAs.
"""

import dash
from dash import html, dcc
from components.section_header import section_header

dash.register_page(__name__, path="/", name="Home", title="FES — Home")


def _formula_chip(abbr: str, label: str, color: str):
    return html.Div(
        style={
            "display": "flex", "alignItems": "center", "gap": "6px",
            "padding": "4px 10px",
            "backgroundColor": f"rgba({int(color[1:3],16)},{int(color[3:5],16)},{int(color[5:7],16)},0.08)",
            "border": f"1px solid {color}33",
            "borderRadius": "3px",
        },
        children=[
            html.Span(abbr, style={
                "fontFamily": "'IBM Plex Mono', monospace",
                "fontSize": "10px", "fontWeight": "700",
                "color": color,
            }),
            html.Span(label, style={
                "fontFamily": "'IBM Plex Mono', monospace",
                "fontSize": "9px", "color": "var(--text3)",
            }),
        ],
    )


layout = html.Div(
    className="page-container",
    style={"display": "flex", "flexDirection": "column",
           "minHeight": "calc(100vh - 58px)", "justifyContent": "center"},
    children=[
        # ── Hero ──────────────────────────────────────────────────────
        html.Div(
            style={"textAlign": "center", "maxWidth": "720px",
                   "margin": "0 auto", "padding": "40px 0"},
            children=[
                html.P("FINISHING EFFICIENCY", style={
                    "fontFamily": "'IBM Plex Mono', monospace",
                    "fontSize": "9px", "fontWeight": "600",
                    "color": "var(--accent)", "textTransform": "uppercase",
                    "letterSpacing": "2.5px", "marginBottom": "12px",
                }),
                html.H1("Finishing Efficiency Score", style={
                    "fontFamily": "'Syne', sans-serif",
                    "fontSize": "clamp(28px, 5vw, 48px)", "fontWeight": "800",
                    "color": "var(--text)", "letterSpacing": "-0.03em",
                    "lineHeight": "1.1", "marginBottom": "16px",
                }),
                html.P(
                    "Measuring who actually converts their chances. "
                    "FES is a composite per-shot efficiency metric that combines "
                    "goal overperformance, shot selection quality, conversion efficiency, "
                    "and clinical finishing into a single 0–10 score.",
                    style={
                        "color": "var(--text2)", "fontSize": "14px",
                        "lineHeight": "1.7", "maxWidth": "540px",
                        "margin": "0 auto 28px",
                    },
                ),

                # ── Formula pill ─────────────────────────────────────
                html.Div(
                    style={
                        "background": "var(--surface)",
                        "border": "1px solid var(--border)",
                        "borderRadius": "6px",
                        "padding": "16px 24px",
                        "marginBottom": "32px",
                        "display": "inline-block",
                    },
                    children=[
                        html.Span(
                            "FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC",
                            className="formula-block",
                        ),
                        html.Div(
                            style={"display": "flex", "gap": "8px",
                                   "justifyContent": "center",
                                   "marginTop": "12px", "flexWrap": "wrap"},
                            children=[
                                _formula_chip("WGP", "Goal Overperformance", "#00d4ff"),
                                _formula_chip("SSQ", "Shot Selection", "#f59e0b"),
                                _formula_chip("CE", "Conversion Rate", "#a78bfa"),
                                _formula_chip("BCC", "Clinical Finishing", "#34d399"),
                            ],
                        ),
                    ],
                ),

                # ── CTAs ─────────────────────────────────────────────
                html.Div(
                    style={"display": "flex", "gap": "12px",
                           "justifyContent": "center", "flexWrap": "wrap"},
                    children=[
                        dcc.Link(
                            html.Button("Explore Rankings", style={
                                "backgroundColor": "var(--accent)",
                                "color": "#0a0e1a",
                                "border": "none",
                                "padding": "10px 28px", "borderRadius": "4px",
                                "cursor": "pointer", "fontSize": "12px",
                                "fontWeight": "700",
                                "fontFamily": "'IBM Plex Mono', monospace",
                                "letterSpacing": ".06em", "textTransform": "uppercase",
                            }),
                            href="/rankings",
                        ),
                        dcc.Link(
                            html.Button("Calculate a Score", style={
                                "backgroundColor": "transparent",
                                "color": "var(--accent)",
                                "border": "1px solid var(--accent)",
                                "padding": "10px 28px", "borderRadius": "4px",
                                "cursor": "pointer", "fontSize": "12px",
                                "fontWeight": "700",
                                "fontFamily": "'IBM Plex Mono', monospace",
                                "letterSpacing": ".06em", "textTransform": "uppercase",
                            }),
                            href="/calculator",
                        ),
                    ],
                ),
            ],
        ),

        # ── Footer ───────────────────────────────────────────────────
        html.Div(
            style={"textAlign": "center", "padding": "40px 0 20px",
                   "borderTop": "1px solid var(--border)", "marginTop": "auto"},
            children=[
                html.P("FES Calculator v3 · Data from Understat",
                       style={"color": "var(--text3)", "fontSize": "10px",
                              "fontFamily": "'IBM Plex Mono', monospace"}),
            ],
        ),
    ],
)
