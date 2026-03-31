"""
Calculator page — /calculator
Stat input form, live FES output, compare vs dataset average.
"""
from __future__ import annotations

import dash
from dash import html, dcc, Input, Output, State, callback, no_update
from components.section_header import section_header
from fes_engine import (
    store, _card_style, W_WGP, W_SSQ, W_CE, W_BCC,
    calculate_efficiency, add_rank_and_percentile,
)

dash.register_page(__name__, path="/calculator", name="Calculator",
                   title="FES — Calculator")


def _input_field(label, input_id, placeholder, tooltip=None):
    """Single numeric input with label."""
    return html.Div(
        style={"flex": "1 1 140px", "minWidth": "130px"},
        children=[
            html.Label(label, style={
                "display": "block", "marginBottom": "6px",
                "fontSize": "9px", "fontWeight": "600",
                "color": "var(--text3)", "textTransform": "uppercase",
                "letterSpacing": "1.4px",
                "fontFamily": "'IBM Plex Mono', monospace",
            }),
            dcc.Input(
                id=input_id, type="number", placeholder=placeholder,
                min=0, step=0.1,
                style={
                    "width": "100%", "padding": "8px 12px",
                    "backgroundColor": "var(--surface)",
                    "border": "1px solid var(--border)",
                    "borderRadius": "4px", "color": "var(--text)",
                    "fontFamily": "'IBM Plex Mono', monospace",
                    "fontSize": "13px",
                },
            ),
            html.P(
                tooltip or "",
                style={"color": "var(--text3)", "fontSize": "9px",
                       "marginTop": "4px", "lineHeight": "1.4",
                       "fontFamily": "'IBM Plex Mono', monospace"},
            ) if tooltip else None,
        ],
    )


def _result_stat(label, stat_id, color="var(--accent)"):
    return html.Div(
        style={"textAlign": "center", "flex": "1 1 120px"},
        children=[
            html.P(label, style={
                "fontSize": "9px", "fontWeight": "600",
                "color": "var(--text3)", "textTransform": "uppercase",
                "letterSpacing": "1.4px", "marginBottom": "4px",
                "fontFamily": "'IBM Plex Mono', monospace",
            }),
            html.P(id=stat_id, children="—", style={
                "fontSize": "28px", "fontWeight": "800",
                "color": color, "lineHeight": "1",
                "fontFamily": "'Syne', sans-serif",
            }),
        ],
    )


layout = html.Div(
    className="page-container",
    children=[
        section_header(
            "CALCULATOR",
            "Calculate a Finishing Efficiency Score",
            "Enter player stats to compute a live FES score and compare against the dataset average.",
        ),

        # ── Input form ──────────────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "24px", "marginBottom": "18px",
                   "maxWidth": "720px"},
            children=[
                html.P("Player Stats", style={
                    "fontSize": "11px", "fontWeight": "700",
                    "color": "var(--text)", "marginBottom": "16px",
                    "fontFamily": "'Syne', sans-serif",
                    "textTransform": "uppercase", "letterSpacing": "1px",
                }),
                html.Div(
                    style={"display": "flex", "gap": "16px", "flexWrap": "wrap",
                           "marginBottom": "12px"},
                    children=[
                        _input_field("Goals", "calc-goals", "e.g. 12",
                                     "Total goals scored"),
                        _input_field("xG", "calc-xg", "e.g. 9.5",
                                     "Expected goals"),
                        _input_field("Shots", "calc-shots", "e.g. 65",
                                     "Total shots attempted"),
                    ],
                ),
                html.Div(
                    style={"display": "flex", "gap": "16px", "flexWrap": "wrap"},
                    children=[
                        _input_field("Games", "calc-games", "e.g. 30",
                                     "Matches played"),
                        _input_field("Shots on Target", "calc-sot", "e.g. 28",
                                     "Optional — improves SSQ"),
                        _input_field("npG-xG", "calc-npgxg", "e.g. 1.5",
                                     "Optional — non-pen goals minus xG"),
                    ],
                ),
            ],
        ),

        # ── Formula breakdown ───────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "20px 24px", "marginBottom": "18px",
                   "maxWidth": "720px"},
            children=[
                html.P("Formula Breakdown", style={
                    "fontSize": "11px", "fontWeight": "700",
                    "color": "var(--text)", "marginBottom": "14px",
                    "fontFamily": "'Syne', sans-serif",
                    "textTransform": "uppercase", "letterSpacing": "1px",
                }),
                html.Div(
                    style={"display": "flex", "gap": "16px", "flexWrap": "wrap",
                           "justifyContent": "center", "marginBottom": "14px"},
                    children=[
                        _result_stat("WGP (35%)", "calc-wgp", "#00d4ff"),
                        _result_stat("SSQ (25%)", "calc-ssq", "#f59e0b"),
                        _result_stat("CE (25%)", "calc-ce", "#a78bfa"),
                        _result_stat("BCC (15%)", "calc-bcc", "#34d399"),
                    ],
                ),
                html.Hr(style={"border": "none", "borderTop": "1px solid var(--border)",
                               "margin": "14px 0"}),
                html.Div(
                    style={"display": "flex", "gap": "24px", "flexWrap": "wrap",
                           "justifyContent": "center", "alignItems": "center"},
                    children=[
                        _result_stat("FES Score", "calc-fes", "var(--accent)"),
                        _result_stat("Dataset Avg", "calc-avg", "var(--text2)"),
                        _result_stat("Percentile", "calc-pct", "#fbbf24"),
                    ],
                ),
            ],
        ),

        # ── How it works ────────────────────────────────────────────
        html.Div(
            style={**_card_style(), "padding": "20px 24px", "maxWidth": "720px"},
            children=[
                html.P("How FES Works", style={
                    "fontSize": "11px", "fontWeight": "700",
                    "color": "var(--text)", "marginBottom": "10px",
                    "fontFamily": "'Syne', sans-serif",
                    "textTransform": "uppercase", "letterSpacing": "1px",
                }),
                html.Div(style={"color": "var(--text2)", "fontSize": "12px",
                                "lineHeight": "1.8",
                                "fontFamily": "'IBM Plex Mono', monospace"},
                         children=[
                    html.P("FES = 0.35\u00d7WGP + 0.25\u00d7SSQ + 0.25\u00d7CE + 0.15\u00d7BCC"),
                    html.Ul(style={"paddingLeft": "18px", "marginTop": "8px"}, children=[
                        html.Li("WGP — Goal Overperformance: (Goals \u2212 xG) \u00d7 shot difficulty boost"),
                        html.Li("SSQ — Shot Selection Quality: xG/shot \u00d7 accuracy rate"),
                        html.Li("CE — Conversion Efficiency: goals/shot vs league average"),
                        html.Li("BCC — Clinical Finishing: big-chance conversion or npG-xG/games"),
                    ]),
                    html.P("Each component is min-max normalised, then the weighted sum "
                           "is rescaled to 0\u201310.",
                           style={"marginTop": "8px", "color": "var(--text3)"}),
                ]),
            ],
        ),
    ],
)


# ─── Calculator callback ────────────────────────────────────────────────────

@callback(
    Output("calc-wgp",  "children"),
    Output("calc-ssq",  "children"),
    Output("calc-ce",   "children"),
    Output("calc-bcc",  "children"),
    Output("calc-fes",  "children"),
    Output("calc-avg",  "children"),
    Output("calc-pct",  "children"),
    Input("calc-goals", "value"),
    Input("calc-xg",    "value"),
    Input("calc-shots", "value"),
    Input("calc-games", "value"),
    Input("calc-sot",   "value"),
    Input("calc-npgxg", "value"),
)
def calculate_fes(goals, xg, shots, games, sot, npgxg):
    dash_default = ("—", "—", "—", "—", "—", "—", "—")
    if not goals and goals != 0:
        return dash_default
    if not xg and xg != 0:
        return dash_default
    if not shots or shots == 0:
        return dash_default
    if not games or games == 0:
        return dash_default

    goals = float(goals)
    xg = float(xg)
    shots = float(shots)
    games = float(games)
    sot_val = float(sot) if sot else None
    npgxg_val = float(npgxg) if npgxg else None

    # WGP — Goal overperformance
    xg_per_sh = xg / shots if shots else 0
    g_per_sh = goals / shots if shots else 0
    g_minus_xg = goals - xg
    shot_difficulty_boost = 1 + (1 - min(max(xg_per_sh, 0), 1))
    wgp_raw = g_minus_xg * shot_difficulty_boost

    # SSQ — Shot selection quality
    accuracy = (sot_val / shots) if sot_val is not None and shots else g_per_sh
    ssq_raw = xg_per_sh * accuracy

    # CE — Conversion efficiency (use g_per_sh as league avg proxy)
    ce_raw = g_per_sh * (1 + (g_per_sh - g_per_sh) / max(g_per_sh, 0.001))
    # Simplifies to g_per_sh when no league context — show raw value

    # BCC — Clinical finishing
    if npgxg_val is not None:
        bcc_raw = npgxg_val / max(games, 1)
    else:
        bcc_raw = g_minus_xg / max(games, 1)

    # Get dataset stats for normalisation context
    dataset_avg = None
    pct_label = "—"
    try:
        if store.has_data():
            df = store.query_players(positions=["F", "M", "D"], leagues=None)
            if not df.empty:
                ranked = calculate_efficiency(df)
                ranked = add_rank_and_percentile(ranked)
                dataset_avg = ranked["Finishing Efficiency"].mean()

                # Normalise using dataset min/max for each component
                def norm(val, col):
                    cmin, cmax = ranked[col].min(), ranked[col].max()
                    span = cmax - cmin if cmax != cmin else 1
                    return max(0, min(1, (val - cmin) / span))

                wgp_n = norm(wgp_raw, "WGP")
                ssq_n = norm(ssq_raw, "SSQ")
                ce_n = norm(ce_raw, "CE")
                bcc_n = norm(bcc_raw, "BCC")

                fe_raw = W_WGP * wgp_n + W_SSQ * ssq_n + W_CE * ce_n + W_BCC * bcc_n
                fe_min = ranked["Finishing Efficiency"].min() / 10
                fe_max = ranked["Finishing Efficiency"].max() / 10
                fe_span = fe_max - fe_min if fe_max != fe_min else 1
                fes = max(0, min(10, ((fe_raw - fe_min) / fe_span * 10)))

                # Percentile
                count_below = (ranked["Finishing Efficiency"] <= fes).sum()
                pct = count_below / len(ranked) * 100
                pct_label = f"{pct:.0f}th"

                return (
                    f"{wgp_n:.3f}", f"{ssq_n:.3f}", f"{ce_n:.3f}", f"{bcc_n:.3f}",
                    f"{fes:.2f}", f"{dataset_avg:.2f}", pct_label,
                )
    except Exception:
        pass

    # Fallback: show raw values without dataset normalisation
    fe_approx = W_WGP * max(0, wgp_raw) + W_SSQ * max(0, ssq_raw) + W_CE * max(0, ce_raw) + W_BCC * max(0, bcc_raw)
    return (
        f"{wgp_raw:.3f}", f"{ssq_raw:.3f}", f"{ce_raw:.3f}", f"{bcc_raw:.3f}",
        f"{fe_approx:.3f}*", "N/A", "N/A",
    )
