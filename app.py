"""
Finishing Efficiency Score Calculator — Web App v3
==================================================
Cinematic dark/light-mode sports analytics dashboard.
Data: Understat (primary) + API-Football (optional cross-validation).

Run:
    python app.py               # port 8050
    python app.py --debug
    python app.py --port 8080
"""

from __future__ import annotations

import os
import sqlite3
import logging
import threading
import argparse
from datetime import datetime, timezone

import pandas as pd
import plotly.graph_objects as go
from dash import (
    Dash, dcc, html, dash_table,
    Input, Output, State, no_update, ctx, ALL,
    clientside_callback,
)

try:
    from dotenv import load_dotenv
    _base = os.path.dirname(os.path.abspath(__file__))
    if not load_dotenv(os.path.join(_base, ".env")):
        load_dotenv(os.path.join(_base, ".env.example"))
except ImportError:
    pass

log = logging.getLogger("app")

# ─── Config ───────────────────────────────────────────────────────────────────

BASE_DIR      = os.path.dirname(os.path.abspath(__file__))
PERSISTENT_DB = os.path.join(BASE_DIR, "data.db")

LEAGUE_DISPLAY_NAMES = {
    "premier_league": "Premier League",
    "la_liga":        "La Liga",
    "bundesliga":     "Bundesliga",
}

# per-theme league accent colours  (study-guide palette)
LEAGUE_COLORS = {
    "dark": {
        "Premier League": "#00d4ff",   # cyan
        "La Liga":        "#f59e0b",   # amber
        "Bundesliga":     "#ef4444",   # danger red
    },
    "light": {
        "Premier League": "#0891b2",   # dark cyan
        "La Liga":        "#d97706",   # dark amber
        "Bundesliga":     "#dc2626",   # dark red
    },
}

TABLE_COLS = [
    "Rank", "Player", "Squad", "League",
    "Finishing Efficiency", "Gls", "xG", "Sh", "Percentile",
]

# Efficiency colour gradient  (navy → purple → cyan → amber)
EFF_COLORSCALE = [
    [0.00, "#0a0e1a"],
    [0.20, "#1e3a5f"],
    [0.50, "#7c3aed"],
    [0.75, "#00d4ff"],
    [1.00, "#f59e0b"],
]

# ─── Design tokens — Python side (chart colours only; layout uses CSS vars) ──

_DARK = dict(
    BG="#0a0e1a", SURFACE="#111827", SURFACE2="#1a2235",
    BORDER="#1e2d45", TEXT="#e2e8f0",
    TEXT2="#8899aa", TEXT3="#4a6080", ACCENT="#00d4ff",
    CHART_BG="#111827", GRID="#1a2a3f",
)
_LIGHT = dict(
    BG="#f0f4f8", SURFACE="#ffffff", SURFACE2="#f8fafc",
    BORDER="#d1dce8", TEXT="#0d1117",
    TEXT2="#4a5568", TEXT3="#8899aa", ACCENT="#0891b2",
    CHART_BG="#ffffff", GRID="#e8eef5",
)

def _t(key: str, theme: str = "dark") -> str:
    return (_DARK if theme == "dark" else _LIGHT)[key]

def _lc(league: str, theme: str = "dark") -> str:
    return LEAGUE_COLORS.get(theme, LEAGUE_COLORS["dark"]).get(league, _t("ACCENT", theme))

def _rgba(hex_color: str, alpha: float) -> str:
    """Convert #rrggbb + alpha float → 'rgba(r,g,b,alpha)' for Plotly."""
    h = hex_color.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return f"rgba({r},{g},{b},{alpha})"


_MONO = "IBM Plex Mono, Space Mono, monospace"
_SANS = "Syne, system-ui, sans-serif"

def _chart_layout(theme: str) -> dict:
    return dict(
        paper_bgcolor=_t("CHART_BG", theme),
        plot_bgcolor=_t("CHART_BG", theme),
        font=dict(color=_t("TEXT2", theme), family=_MONO, size=11),
        title_font=dict(color=_t("TEXT", theme), size=12, family=_SANS),
    )

def _axis(theme: str, **kw) -> dict:
    return dict(
        gridcolor=_t("GRID", theme), zeroline=False,
        tickfont=dict(color=_t("TEXT3", theme), size=10, family=_MONO),
        title_font=dict(color=_t("TEXT2", theme), size=11, family=_MONO),
        linecolor=_t("BORDER", theme),
        **kw,
    )

def _dark_legend(theme: str) -> dict:
    return dict(
        bgcolor="rgba(0,0,0,0)",
        bordercolor=_t("BORDER", theme),
        borderwidth=1,
        font=dict(color=_t("TEXT2", theme), size=10, family=_MONO),
    )


# ─── DataStore ────────────────────────────────────────────────────────────────


class DataStore:
    def __init__(self):
        self._lock     = threading.Lock()
        self._db_mtime: float | None = None
        self._conn     = sqlite3.connect(":memory:", check_same_thread=False)
        self._bootstrap()

    def _bootstrap(self):
        if os.path.exists(PERSISTENT_DB):
            self._load_from_db()
        else:
            log.info("data.db not found — awaiting live data fetch.")

    def _load_from_db(self):
        with self._lock:
            self._conn.execute("DROP TABLE IF EXISTS players")
            src = sqlite3.connect(PERSISTENT_DB)
            df  = pd.read_sql_query("SELECT * FROM players", src)
            src.close()
            df.to_sql("players", self._conn, if_exists="replace", index=False)
            self._create_indexes()
            self._db_mtime = os.path.getmtime(PERSISTENT_DB)
            log.info("Loaded %d rows from data.db", len(df))

    def _create_indexes(self):
        c = self._conn.cursor()
        for sql in [
            "CREATE INDEX IF NOT EXISTS idx_pos    ON players(Pos)",
            "CREATE INDEX IF NOT EXISTS idx_league ON players(League)",
            "CREATE INDEX IF NOT EXISTS idx_squad  ON players(Squad)",
        ]:
            c.execute(sql)
        self._conn.commit()

    def refresh_if_stale(self):
        if not os.path.exists(PERSISTENT_DB):
            return
        mtime = os.path.getmtime(PERSISTENT_DB)
        if mtime != self._db_mtime:
            log.info("data.db updated — reloading…")
            self._load_from_db()

    def query_forwards(self, leagues=None, club=None,
                       min_shots=0, min_minutes=0) -> pd.DataFrame:
        clauses = [
            "(Pos LIKE '%FW%' OR Pos='F' OR Pos LIKE 'F %' "
            " OR Pos LIKE '% F %' OR Pos LIKE '% F')",
            "xG IS NOT NULL", "Sh IS NOT NULL", "Gls IS NOT NULL",
            f"Sh > {int(min_shots)}",
        ]
        if min_minutes > 0:
            clauses.append(f"Time >= {int(min_minutes)}")
        params: list = []
        if leagues:
            ph = ",".join("?" for _ in leagues)
            clauses.append(f"League IN ({ph})")
            params.extend(leagues)
        if club:
            clauses.append("Squad LIKE ?")
            params.append(f"%{club}%")
        sql = (f"SELECT * FROM players WHERE {clauses[0]}"
               f" AND {' AND '.join(clauses[1:])}")
        with self._lock:
            return pd.read_sql_query(sql, self._conn, params=params)

    def all_leagues(self) -> list[str]:
        try:
            df = pd.read_sql_query(
                "SELECT DISTINCT League FROM players ORDER BY League",
                self._conn,
            )
            r = df["League"].tolist()
            return r if r else list(LEAGUE_DISPLAY_NAMES.values())
        except Exception:
            return list(LEAGUE_DISPLAY_NAMES.values())

    def all_players(self) -> list[str]:
        """All player names from the players table (for the search dropdown)."""
        try:
            df = pd.read_sql_query(
                "SELECT DISTINCT Player FROM players ORDER BY Player",
                self._conn,
            )
            return df["Player"].tolist()
        except Exception:
            return []

    def has_data(self) -> bool:
        try:
            return self._conn.execute(
                "SELECT COUNT(*) FROM players").fetchone()[0] > 0
        except Exception:
            return False

    def last_updated(self) -> str | None:
        try:
            row = self._conn.execute(
                "SELECT _updated_at FROM players LIMIT 1").fetchone()
            return row[0] if row else None
        except Exception:
            return None


# ─── Efficiency calculations ──────────────────────────────────────────────────


def calculate_efficiency(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["Finishing Efficiency"] = (df["Gls"] - df["xG"]) + (df["xG"] / df["Sh"])
    return df.sort_values("Finishing Efficiency", ascending=False)


def add_rank_and_percentile(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    n = len(df)
    df["Rank"] = range(1, n + 1)
    df["Percentile"] = (
        (100 * (1 - (df["Rank"] - 1) / (n - 1))).round(1)
        if n > 1 else [100.0] * n
    )
    df["Finishing Efficiency"] = df["Finishing Efficiency"].round(3)
    return df


# ─── Bootstrap ────────────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%H:%M:%S",
)

store       = DataStore()
ALL_LEAGUES = store.all_leagues()
HAS_APIF    = bool(os.environ.get("API_FOOTBALL_KEY", ""))
DATA_SOURCES = "Understat + API-Football" if HAS_APIF else "Understat"


def current_season() -> int:
    now = datetime.now(timezone.utc)
    return now.year if now.month >= 8 else now.year - 1

def current_season_label() -> str:
    s = current_season()
    return f"{s}/{str(s + 1)[-2:]}"

SEASON_LABEL = current_season_label()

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

_refresh_lock = threading.Lock()

# ─── Dash app ─────────────────────────────────────────────────────────────────

app = Dash(__name__, suppress_callback_exceptions=True, eager_loading=True)
app.title = "Finishing Efficiency"

# CSS variable injection — all layout colours live here so one class swap
# on #pw toggles the entire theme without Python rebuilding the layout.
app.index_string = r"""<!DOCTYPE html>
<html>
<head>
    {%metas%}
    <title>{%title%}</title>
    {%favicon%}
    {%css%}
    <script src="https://d3js.org/d3.v7.min.js"></script>
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=Syne:wght@400;600;800&family=IBM+Plex+Mono:wght@400;600&display=swap');

        /* ── Dark (default) ───────────────────────────── */
        #pw {
            --bg:       #0a0e1a;
            --surface:  #111827;
            --surface2: #1a2235;
            --border:   #1e2d45;
            --text:     #e2e8f0;
            --text2:    #8899aa;
            --text3:    #4a6080;
            --accent:   #00d4ff;
            --accent2:  #7c3aed;
            --accent3:  #10b981;
            --accent4:  #f59e0b;
            --danger:   #ef4444;
            --muted:    #8899aa;
            --input-bg: #1a2235;
        }
        /* ── Light ────────────────────────────────────── */
        #pw.light {
            --bg:       #f0f4f8;
            --surface:  #ffffff;
            --surface2: #f8fafc;
            --border:   #d1dce8;
            --text:     #0d1117;
            --text2:    #4a5568;
            --text3:    #8899aa;
            --accent:   #0891b2;
            --accent2:  #6d28d9;
            --accent3:  #059669;
            --accent4:  #d97706;
            --danger:   #dc2626;
            --muted:    #4a5568;
            --input-bg: #f8fafc;
        }

        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            background: var(--bg);
            font-family: 'Syne', system-ui, sans-serif;
        }

        /* ── Scrollbars ── */
        ::-webkit-scrollbar { width: 5px; height: 5px; }
        ::-webkit-scrollbar-track { background: var(--surface); }
        ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 2px; }

        /* ── Slider ── */
        .rc-slider-track { background: var(--accent) !important; height: 3px !important; }
        .rc-slider-handle {
            border-color: var(--accent) !important;
            background: var(--accent) !important;
            box-shadow: 0 0 0 3px rgba(0,212,255,0.2) !important;
            width: 14px !important; height: 14px !important;
            margin-top: -6px !important;
            border-radius: 2px !important;
        }
        .rc-slider-rail { background: var(--surface2) !important; height: 3px !important; }
        .rc-slider-mark-text {
            color: var(--text3) !important;
            font-size: 9px !important;
            font-family: 'IBM Plex Mono', monospace !important;
        }
        .rc-slider-tooltip-inner {
            background: var(--surface2) !important;
            color: var(--accent) !important;
            border: 1px solid var(--border) !important;
            font-family: 'IBM Plex Mono', monospace !important;
            font-size: 10px !important;
            border-radius: 2px !important;
        }

        /* ── Dropdown ── */
        .dark-dd .Select-control {
            background: var(--input-bg) !important;
            border: 1px solid var(--border) !important;
            border-radius: 4px !important;
            color: var(--text) !important;
            font-family: 'IBM Plex Mono', monospace !important;
            font-size: 12px !important;
        }
        .dark-dd .Select-menu-outer {
            background: var(--surface) !important;
            border: 1px solid var(--border) !important;
            border-radius: 4px !important;
            box-shadow: 0 16px 40px rgba(0,0,0,0.5) !important;
        }
        .dark-dd .Select-option { color: var(--text) !important; background: transparent !important; font-family: 'IBM Plex Mono', monospace !important; font-size: 12px !important; }
        .dark-dd .Select-option.is-focused { background: rgba(0,212,255,0.08) !important; color: var(--accent) !important; }
        .dark-dd .Select-value-label { color: var(--text) !important; }
        .dark-dd .Select-placeholder { color: var(--text3) !important; font-family: 'IBM Plex Mono', monospace !important; font-size: 12px !important; }
        .dark-dd .Select-arrow { border-top-color: var(--text3) !important; }
        .dark-dd input { color: var(--text) !important; font-family: 'IBM Plex Mono', monospace !important; }

        /* ── Text input ── */
        input[type=text] {
            background: var(--input-bg) !important;
            border: 1px solid var(--border) !important;
            color: var(--text) !important;
            font-family: 'IBM Plex Mono', monospace !important;
            font-size: 12px !important;
            border-radius: 4px !important;
        }
        input[type=text]::placeholder { color: var(--text3) !important; }

        /* ── Table ── */
        .dash-table-container .dash-spreadsheet-container { background: transparent !important; }

        /* ── Card hover ── */
        .card-hover { transition: border-color .2s, transform .2s; }
        .card-hover:hover { transform: translateY(-2px); border-color: var(--accent) !important; }

        /* ── Formula highlight ── */
        .formula-block {
            font-family: 'IBM Plex Mono', monospace;
            font-size: 18px; font-weight: 600;
            background: linear-gradient(90deg, #00d4ff, #7c3aed, #f59e0b);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            background-clip: text;
            letter-spacing: -0.3px;
        }

        /* ── Mono badge / tag ── */
        .mono-badge {
            display: inline-block;
            background: rgba(0,212,255,0.08);
            border: 1px solid rgba(0,212,255,0.2);
            color: var(--accent);
            font-family: 'IBM Plex Mono', monospace;
            font-size: 9px; font-weight: 600;
            letter-spacing: .15em; text-transform: uppercase;
            padding: .2rem .5rem; border-radius: 2px;
        }

        /* ── Diagram / pre block ── */
        .diagram {
            background: var(--surface2);
            border: 1px solid var(--border);
            border-left: 3px solid var(--accent4);
            border-radius: 4px;
            padding: 1rem 1.2rem;
            font-family: 'IBM Plex Mono', monospace;
            font-size: .78rem; color: var(--accent);
            overflow-x: auto; line-height: 1.8;
        }
    </style>
</head>
<body>
{%app_entry%}
<footer>{%config%}{%scripts%}{%renderer%}</footer>
</body>
</html>"""

MODAL_HIDDEN  = {"display": "none"}
MODAL_VISIBLE = {
    "display": "flex", "position": "fixed",
    "top": "0", "left": "0", "width": "100%", "height": "100%",
    "backgroundColor": "rgba(0,0,0,0.8)",
    "backdropFilter": "blur(8px)", "-webkit-backdropFilter": "blur(8px)",
    "zIndex": "1000", "alignItems": "center", "justifyContent": "center",
}


# ─── Component helpers (use CSS vars → theme-safe) ───────────────────────────


def _card_style(extra: dict | None = None) -> dict:
    s = {
        "background": "var(--surface)",
        "border": "1px solid var(--border)",
        "borderRadius": "6px",
    }
    if extra:
        s.update(extra)
    return s


def kpi_card(icon: str, title: str, value: str,
             subtitle: str = "", color: str = "var(--accent)"):
    return html.Div(
        className="card-hover",
        style={
            **_card_style(),
            "display": "flex",
            "overflow": "hidden",
            "position": "relative",
        },
        children=[
            # Left accent strip (3 px — study-guide card style)
            html.Div(style={
                "width": "3px",
                "background": color,
                "flexShrink": "0",
            }),
            # Content
            html.Div(
                style={"padding": "18px 20px", "flex": "1"},
                children=[
                    html.P(title, style={
                        "margin": "0 0 8px 0", "fontSize": "9px", "fontWeight": "600",
                        "color": "var(--text3)", "textTransform": "uppercase",
                        "letterSpacing": "1.4px",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }),
                    html.P(value, style={
                        "margin": "0", "fontSize": "22px", "fontWeight": "800",
                        "color": "var(--text)", "lineHeight": "1.15",
                        "wordBreak": "break-word",
                        "fontFamily": "'Syne', sans-serif",
                    }),
                    html.P(subtitle, style={
                        "margin": "6px 0 0", "fontSize": "10px",
                        "color": "var(--muted)",
                        "fontFamily": "'IBM Plex Mono', monospace",
                    }) if subtitle else None,
                ],
            ),
            html.Div(icon, style={
                "fontSize": "18px", "opacity": "0.08",
                "position": "absolute", "right": "14px", "top": "14px",
            }),
        ],
    )


def mini_stat(label: str, value):
    return html.Div(
        style={
            "textAlign": "center", "padding": "12px 8px",
            "background": "var(--surface2)",
            "border": "1px solid var(--border)", "borderRadius": "4px",
        },
        children=[
            html.P(str(value), style={
                "margin": "0", "fontSize": "20px",
                "fontWeight": "800", "color": "var(--text)",
                "fontFamily": "'Syne', sans-serif",
            }),
            html.P(label, style={
                "margin": "4px 0 0", "fontSize": "9px",
                "color": "var(--text3)", "textTransform": "uppercase",
                "letterSpacing": "1px",
                "fontFamily": "'IBM Plex Mono', monospace",
            }),
        ],
    )


def league_btn_style(league: str, active: bool, theme: str = "dark") -> dict:
    color = _lc(league, theme)
    base = {
        "padding": "4px 14px", "borderRadius": "2px",
        "cursor": "pointer", "fontSize": "10px", "fontWeight": "600",
        "fontFamily": "'IBM Plex Mono', monospace",
        "letterSpacing": ".1em", "textTransform": "uppercase",
        "transition": "all .15s",
    }
    if active:
        return {
            **base,
            "backgroundColor": _rgba(color, 0.12), "color": color,
            "border": f"1px solid {color}",
        }
    return {
        **base,
        "backgroundColor": "transparent", "color": "var(--text3)",
        "border": "1px solid var(--border)",
    }


# ─── Layout ───────────────────────────────────────────────────────────────────

app.layout = html.Div(
    id="pw",                                # ← theme toggle class target
    style={
        "fontFamily": "Syne, system-ui, sans-serif",
        "backgroundColor": "var(--bg)",
        "minHeight": "100vh", "color": "var(--text)",
    },
    children=[

        # ── Navbar ────────────────────────────────────────────────────────────
        html.Div(
            id="navbar",
            style={
                "borderBottom": "1px solid var(--border)",
                "padding": "0 32px",
                "backgroundColor": "rgba(10,14,26,0.92)",
                "backdropFilter": "blur(12px)",
                "-webkit-backdropFilter": "blur(12px)",
                "position": "sticky", "top": "0", "zIndex": "200",
            },
            children=[html.Div(
                style={
                    "maxWidth": "1440px", "margin": "0 auto",
                    "display": "flex", "alignItems": "center",
                    "justifyContent": "space-between",
                    "height": "58px", "gap": "12px",
                },
                children=[
                    # Brand + season
                    html.Div(style={"display": "flex", "alignItems": "center", "gap": "12px"},
                             children=[
                                 html.Span("⚽", style={"fontSize": "18px"}),
                                 html.Span("Finishing Efficiency",
                                           style={
                                               "fontWeight": "800", "fontSize": "15px",
                                               "color": "var(--text)",
                                               "fontFamily": "'Syne', sans-serif",
                                               "letterSpacing": "-.02em",
                                           }),
                                 html.Span(SEASON_LABEL, className="mono-badge"),
                             ]),
                    # Right controls
                    html.Div(style={"display": "flex", "alignItems": "center",
                                    "gap": "10px", "flexWrap": "wrap"},
                             children=[
                                 # Data source badge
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
                                 html.Span(id="last-updated-text",
                                           style={
                                               "color": "var(--text3)", "fontSize": "10px",
                                               "fontFamily": "'IBM Plex Mono', monospace",
                                           }),
                                 # Theme toggle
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
                                 # Refresh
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
                                 html.Span(id="refresh-status",
                                           style={
                                               "color": "#10b981", "fontSize": "10px",
                                               "fontFamily": "'IBM Plex Mono', monospace",
                                           }),
                             ]),
                ],
            )],
        ),

        # ── Page body ─────────────────────────────────────────────────────────
        html.Div(
            style={"maxWidth": "1440px", "margin": "0 auto", "padding": "24px 32px"},
            children=[

                # ── Formula explainer ──────────────────────────────────────────
                html.Div(
                    style=_card_style({"padding": "20px 28px", "marginBottom": "18px",
                                       "borderLeft": "3px solid var(--accent4)"}),
                    children=[
                        html.Div(
                            style={"display": "flex", "justifyContent": "space-between",
                                   "alignItems": "center", "marginBottom": "0"},
                            children=[
                                html.Div(style={"display": "flex", "alignItems": "center",
                                                "gap": "14px", "flexWrap": "wrap"},
                                         children=[
                                             html.Span("FINISHING EFFICIENCY",
                                                       className="mono-badge"),
                                             # Formula - gradient text via CSS class
                                             html.Span(
                                                 "FE = (Goals − xG) + (xG ÷ Shots)",
                                                 className="formula-block",
                                             ),
                                         ]),
                                html.Button(
                                    "▾ What does this mean?",
                                    id="explainer-btn", n_clicks=0,
                                    style={
                                        "background": "none", "border": "none",
                                        "color": "var(--text3)", "cursor": "pointer",
                                        "fontSize": "10px", "fontWeight": "600",
                                        "whiteSpace": "nowrap",
                                        "fontFamily": "'IBM Plex Mono', monospace",
                                        "letterSpacing": ".05em",
                                    },
                                ),
                            ],
                        ),
                        # Expanded explainer content (hidden by default)
                        html.Div(
                            id="explainer-body",
                            style={"display": "none"},
                            children=[
                                html.Hr(style={"border": "none",
                                               "borderTop": "1px solid var(--border)",
                                               "margin": "16px 0"}),
                                html.Div(
                                    style={
                                        "display": "grid",
                                        "gridTemplateColumns": "repeat(auto-fit, minmax(240px, 1fr))",
                                        "gap": "20px",
                                    },
                                    children=[
                                        html.Div([
                                            html.P("Component 1 · Goals − xG",
                                                   style={"fontWeight": "600", "color": "#00d4ff",
                                                          "fontSize": "10px", "marginBottom": "6px",
                                                          "textTransform": "uppercase",
                                                          "letterSpacing": "0.8px",
                                                          "fontFamily": "'IBM Plex Mono', monospace"}),
                                            html.P(
                                                "Measures real-world over- or under-performance "
                                                "against expected goals. A player who scores "
                                                "more goals than their xG suggests is beating "
                                                "the model — either through elite placement "
                                                "or composure under pressure.",
                                                style={"color": "var(--text2)", "fontSize": "13px",
                                                       "lineHeight": "1.65"},
                                            ),
                                        ]),
                                        html.Div([
                                            html.P("Component 2 · xG ÷ Shots",
                                                   style={"fontWeight": "600", "color": "#f59e0b",
                                                          "fontSize": "10px", "marginBottom": "6px",
                                                          "textTransform": "uppercase",
                                                          "letterSpacing": "0.8px",
                                                          "fontFamily": "'IBM Plex Mono', monospace"}),
                                            html.P(
                                                "Captures average shot quality — how dangerous "
                                                "each attempt is. High xG/Shot means the player "
                                                "consistently picks smart positions and takes "
                                                "high-probability chances, not speculative "
                                                "long-range efforts.",
                                                style={"color": "var(--text2)", "fontSize": "13px",
                                                       "lineHeight": "1.65"},
                                            ),
                                        ]),
                                        html.Div([
                                            html.P("Interpreting the score",
                                                   style={"fontWeight": "600", "color": "#10b981",
                                                          "fontSize": "10px", "marginBottom": "6px",
                                                          "textTransform": "uppercase",
                                                          "letterSpacing": "0.8px",
                                                          "fontFamily": "'IBM Plex Mono', monospace"}),
                                            html.P(
                                                "Higher FE = more clinical finishing. "
                                                "Elite forwards (90th+ percentile) combine "
                                                "goal over-performance with high-quality "
                                                "shot selection. A score above 2.0 is "
                                                "exceptional; below 0.5 suggests a cold "
                                                "streak or poor shot selection.",
                                                style={"color": "var(--text2)", "fontSize": "13px",
                                                       "lineHeight": "1.65"},
                                            ),
                                        ]),
                                    ],
                                ),
                            ],
                        ),
                    ],
                ),

                # ── Filter bar ────────────────────────────────────────────────
                html.Div(
                    style=_card_style({
                        "padding": "18px 24px", "marginBottom": "18px",
                        "display": "flex", "gap": "24px",
                        "flexWrap": "wrap", "alignItems": "flex-end",
                    }),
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
                            html.Label(id="min-shots-label",
                                       children="Min. Shots: 0",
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
                            html.Label(id="min-mins-label",
                                       children="Min. Minutes: 0",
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

                # ── KPI cards ─────────────────────────────────────────────────
                html.Div(
                    id="summary-stats",
                    style={
                        "display": "grid",
                        "gridTemplateColumns": "repeat(auto-fit, minmax(200px, 1fr))",
                        "gap": "14px", "marginBottom": "18px",
                    },
                ),

                # ── D3 Row 1: Bubble + Beeswarm ──────────────────────────────
                html.Div(
                    style={
                        "display": "grid",
                        "gridTemplateColumns": "2fr 1fr",
                        "gap": "14px", "marginBottom": "14px",
                    },
                    children=[
                        html.Div(
                            id="d3-bubble",
                            className="card-hover",
                            style={**_card_style(), "minHeight": "400px", "overflow": "hidden"},
                        ),
                        html.Div(
                            id="d3-beeswarm",
                            className="card-hover",
                            style={**_card_style(), "minHeight": "400px", "overflow": "hidden"},
                        ),
                    ],
                ),

                # ── D3 Row 2: xG Performance chart ────────────────────────────
                html.Div(
                    id="d3-performance",
                    className="card-hover",
                    style={**_card_style(), "minHeight": "300px",
                           "overflow": "hidden", "marginBottom": "14px"},
                ),

                # ── Plotly 3D Scatter ─────────────────────────────────────────
                dcc.Loading(type="circle", color="var(--accent)", children=html.Div(
                    style=_card_style({
                        "padding": "20px", "marginBottom": "18px",
                    }),
                    children=[
                        dcc.Graph(id="scatter-chart"),
                        html.P(
                            "// drag to rotate · scroll to zoom · click a point to open player card",
                            style={"textAlign": "center", "color": "var(--text3)",
                                   "fontSize": "10px", "margin": "4px 0 0",
                                   "letterSpacing": "0.5px",
                                   "fontFamily": "'IBM Plex Mono', monospace"},
                        ),
                    ],
                )),

                # ── Player search ─────────────────────────────────────────────
                html.Div(
                    style=_card_style({"padding": "18px 24px", "marginBottom": "18px"}),
                    children=[
                        html.Label("Player Spotlight",
                                   style={"display": "block", "marginBottom": "10px",
                                          "fontSize": "9px", "fontWeight": "600",
                                          "color": "var(--text3)", "textTransform": "uppercase",
                                          "letterSpacing": "1.4px",
                                          "fontFamily": "'IBM Plex Mono', monospace"}),
                        html.Div(
                            style={"display": "flex", "gap": "12px", "alignItems": "center"},
                            children=[
                                dcc.Dropdown(
                                    id="player-search",
                                    options=[{"label": p, "value": p}
                                             for p in store.all_players()],
                                    placeholder="Search a player by name…",
                                    clearable=True,
                                    className="dark-dd",
                                    style={"flex": "1", "fontSize": "13px",
                                           "maxWidth": "420px"},
                                ),
                                html.Span("← select a player to open their card",
                                          style={"color": "var(--text3)", "fontSize": "12px"}),
                            ],
                        ),
                    ],
                ),

                # ── Table ─────────────────────────────────────────────────────
                html.Div(
                    style=_card_style({"padding": "20px"}),
                    children=[
                        html.Div(
                            style={"display": "flex", "justifyContent": "space-between",
                                   "alignItems": "center", "marginBottom": "16px"},
                            children=[
                                html.H3("Ranked Forwards",
                                        style={"margin": "0", "fontSize": "15px",
                                               "fontWeight": "800", "color": "var(--text)",
                                               "fontFamily": "'Syne', sans-serif",
                                               "letterSpacing": "-.01em"}),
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
            ],
        ),

        # ── Stores & interval ─────────────────────────────────────────────────
        dcc.Store(id="ranked-store"),
        dcc.Store(id="theme-store", data="dark"),
        dcc.Store(id="d3-chart-store"),          # JSON data for D3 charts
        dcc.Store(id="d3-click-store"),          # D3 click → modal
        dcc.Store(id="d3-render-dummy"),         # dummy output for D3 render callback
        dcc.Store(id="d3-theme-dummy"),          # dummy output for theme-change re-render
        # Hidden button for Dash < 2.9 fallback click routing
        html.Button(id="_d3-click-trigger", n_clicks=0,
                    style={"display": "none"}),
        dcc.Interval(id="refresh-interval", interval=15_000, n_intervals=0),

        # ── Player modal ──────────────────────────────────────────────────────
        html.Div(
            id="player-modal", style=MODAL_HIDDEN,
            children=[
                html.Div(
                    style={
                        "background": "var(--surface)",
                        "border": "1px solid var(--border)",
                        "borderTop": "3px solid var(--accent)",
                        "borderRadius": "6px",
                        "maxWidth": "460px", "width": "92%",
                        "boxShadow": "0 40px 100px rgba(0,0,0,0.8)",
                        "overflow": "hidden", "position": "relative",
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
    ],
)


# ─── Callbacks ────────────────────────────────────────────────────────────────


# Theme toggle — clientside for instant response
clientside_callback(
    """
    function(n, current) {
        var next = current === 'dark' ? 'light' : 'dark';
        document.getElementById('pw').className = next === 'light' ? 'light' : '';
        return [next, next === 'light' ? '🌙' : '☀️'];
    }
    """,
    Output("theme-store", "data"),
    Output("theme-btn",   "children"),
    Input("theme-btn",    "n_clicks"),
    State("theme-store",  "data"),
    prevent_initial_call=True,
)


# ── D3: render charts when data changes ───────────────────────────────────────
clientside_callback(
    """
    function(chartData, theme) {
        if (window._FE && window._FE.renderAll) {
            window._FE.renderAll(chartData, theme || 'dark');
        }
        return window.dash_clientside.no_update;
    }
    """,
    Output("d3-render-dummy", "data"),
    Input("d3-chart-store",   "data"),
    State("theme-store",      "data"),
)

# ── D3: re-render on theme toggle (re-colours charts) ─────────────────────────
clientside_callback(
    """
    function(theme, chartData) {
        if (window._FE && window._FE.renderAll && chartData) {
            window._FE.renderAll(chartData, theme || 'dark');
        }
        return window.dash_clientside.no_update;
    }
    """,
    Output("d3-theme-dummy", "data"),
    Input("theme-store",     "data"),
    State("d3-chart-store",  "data"),
    prevent_initial_call=True,
)

# ── D3 fallback: hidden-button click → d3-click-store (Dash < 2.9) ────────────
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


# League toggle
@app.callback(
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


# Slider labels
@app.callback(
    Output("min-shots-label", "children"),
    Output("min-mins-label",  "children"),
    Input("min-shots",        "value"),
    Input("min-minutes",      "value"),
)
def update_slider_labels(shots, mins):
    return f"Min. Shots: {shots or 0}", f"Min. Minutes: {mins or 0}"


# Explainer toggle
@app.callback(
    Output("explainer-body", "style"),
    Output("explainer-btn",  "children"),
    Input("explainer-btn",   "n_clicks"),
    prevent_initial_call=True,
)
def toggle_explainer(n):
    if n % 2 == 1:
        return {"display": "block"}, "▴ Hide details"
    return {"display": "none"}, "▾ What does this mean?"


# ── Main dashboard callback ────────────────────────────────────────────────────
@app.callback(
    Output("summary-stats",      "children"),
    Output("d3-chart-store",     "data"),
    Output("scatter-chart",      "figure"),
    Output("ranked-store",       "data"),
    Output("ranked-table",       "page_count"),
    Output("last-updated-text",  "children"),
    Output("table-subtitle",     "children"),
    Input("selected-leagues",    "data"),
    Input("club-filter",         "value"),
    Input("min-shots",           "value"),
    Input("min-minutes",         "value"),
    Input("top-n",               "value"),
    Input("refresh-interval",    "n_intervals"),
    State("theme-store",         "data"),
)
def update_dashboard(leagues, club, min_shots, min_minutes, top_n, _n, theme):
    store.refresh_if_stale()
    th = theme or "dark"

    # timestamp label
    ts = store.last_updated()
    if ts:
        try:
            updated_label = "Updated " + datetime.fromisoformat(ts).strftime("%d %b %Y · %H:%M") + " UTC"
        except Exception:
            updated_label = f"Updated: {ts}"
    else:
        updated_label = f"Fetching from {DATA_SOURCES}…" if not os.path.exists(PERSISTENT_DB) else "Awaiting data"

    def _empty(msg="No data"):
        f = go.Figure()
        f.update_layout(
            **_chart_layout(th),
            margin=dict(t=40, b=30, l=40, r=20),
            annotations=[{"text": msg, "showarrow": False,
                          "font": {"size": 13, "color": _t("TEXT3", th)}}],
        )
        return f

    if not store.has_data():
        card = html.Div(
            style={
                **_card_style(),
                "gridColumn": "1/-1", "padding": "64px 40px", "textAlign": "center",
                "borderTop": "3px solid var(--accent)",
            },
            children=[
                html.P("⚡", style={"fontSize": "40px", "margin": "0 0 16px"}),
                html.H3("Fetching live data…",
                        style={"margin": "0 0 8px", "color": "var(--text)",
                               "fontSize": "18px", "fontWeight": "800",
                               "fontFamily": "'Syne', sans-serif"}),
                html.P(f"// Connecting to {DATA_SOURCES}",
                       style={"color": "var(--muted)", "margin": "0 0 6px", "fontSize": "12px",
                              "fontFamily": "'IBM Plex Mono', monospace"}),
                html.P("First run takes ~30–60 s. Page refreshes automatically.",
                       style={"color": "var(--text3)", "fontSize": "11px",
                              "fontFamily": "'IBM Plex Mono', monospace"}),
            ],
        )
        ef = _empty("Fetching live data…")
        return [card], None, ef, [], 1, updated_label, ""

    forwards = store.query_forwards(
        leagues=leagues or list(LEAGUE_DISPLAY_NAMES.values()),
        club=club or None,
        min_shots=int(min_shots or 0),
        min_minutes=int(min_minutes or 0),
    )

    if forwards.empty:
        ef = _empty("No players match current filters")
        return ([kpi_card("⚽", "Players", "0", "", "#3d195b")],
                None, ef, [], 1, updated_label, "")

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

    # ── D3 chart data — serialise ranked df for browser-side rendering ────────
    d3_cols = ["Player", "Squad", "League", "Gls", "xG", "Sh",
               "Finishing Efficiency", "Percentile", "Rank"]
    available_d3 = [c for c in d3_cols if c in ranked.columns]
    d3_data = {"players": ranked[available_d3].to_dict("records")}

    # ── Plotly 3D Scatter: xG × Goals × Finishing Efficiency ──────────────────
    sh_max = ranked["Sh"].max() or 1
    scatter3d = go.Figure()
    for lg in sorted(ranked["League"].unique()):
        sub = ranked[ranked["League"] == lg]
        color = _lc(lg, th)
        shot_size = 3 + (sub["Sh"] / sh_max * 7).clip(lower=3, upper=10)
        scatter3d.add_trace(go.Scatter3d(
            x=sub["xG"],
            y=sub["Gls"],
            z=sub["Finishing Efficiency"],
            mode="markers", name=lg,
            marker=dict(
                color=color, size=shot_size,
                opacity=0.88, line=dict(width=0.4, color=_t("BG", th)),
            ),
            text=sub["Player"],
            customdata=list(zip(
                sub["Player"], sub["Squad"], sub["League"],
                sub["Gls"], sub["xG"], sub["Sh"],
                sub["Finishing Efficiency"], sub["Percentile"],
            )),
            hovertemplate=(
                "<b>%{text}</b>  ·  %{customdata[1]}<br>"
                "xG: %{x:.2f}   Goals: %{y}   Shots: %{customdata[5]}<br>"
                "Efficiency Score: <b>%{z:.2f}</b>"
                "<extra>%{fullData.name}</extra>"
            ),
        ))

    axis_3d = dict(
        backgroundcolor=_t("SURFACE2", th),
        gridcolor=_t("GRID", th),
        tickfont=dict(color=_t("TEXT3", th), size=10),
        title_font=dict(color=_t("TEXT2", th), size=12),
        showbackground=True,
    )
    scatter3d.update_layout(
        **_chart_layout(th),
        title=dict(
            text="3D VIEW  ·  xG × Goals × Finishing Efficiency  ·  marker size = shots",
            font=dict(size=11, color=_t("TEXT2", th), family=_MONO), x=0,
        ),
        scene=dict(
            bgcolor=_t("CHART_BG", th),
            xaxis=dict(title="Expected Goals (xG)", **axis_3d),
            yaxis=dict(title="Actual Goals", **axis_3d),
            zaxis=dict(title="Finishing Efficiency", **axis_3d),
            camera=dict(eye=dict(x=1.5, y=1.5, z=0.85)),
        ),
        height=580,
        margin=dict(t=50, b=10, l=0, r=0),
        legend=dict(**_dark_legend(th), x=0.01, y=0.99),
    )

    available  = [c for c in TABLE_COLS if c in ranked.columns]
    store_data = top[available].to_dict("records")
    page_count = max(1, -(-len(store_data) // 20))

    return (
        cards, d3_data, scatter3d,
        store_data, page_count, updated_label,
        f"Top {len(top)} of {len(ranked)} forwards",
    )


# ── Table pagination ───────────────────────────────────────────────────────────
@app.callback(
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


# ── CSV export ─────────────────────────────────────────────────────────────────
@app.callback(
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


# ── Player modal — opened by chart click, table click, or player search ────────
def _build_modal(player_data: dict, ranked: pd.DataFrame | None = None):
    """Return (modal_style, modal_content) for a player_data dict."""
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

    # League rank from the full ranked df if available
    league_rank_text = ""
    if ranked is not None:
        league_sub = ranked[ranked["League"] == league].reset_index(drop=True)
        match = league_sub[league_sub["Player"] == player_data.get("Player", "")]
        if not match.empty:
            pos = int(match.index[0]) + 1
            league_rank_text = f"#{pos} in {league} · #{int(player_data.get('Rank', 0))} overall"

    content = [
        html.Div(
            style={
                "padding": "28px 28px 20px", "borderBottom": "1px solid var(--border)",
                "position": "relative", "overflow": "hidden",
            },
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
                                             "backgroundColor": color,
                                             "borderRadius": "0px"}),
                             html.Div([
                                 html.H2(player_data.get("Player", "Unknown"),
                                         style={"margin": "0", "fontSize": "19px",
                                                "fontWeight": "800", "color": "var(--text)",
                                                "paddingRight": "32px",
                                                "fontFamily": "'Syne', sans-serif",
                                                "letterSpacing": "-.02em"}),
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
                           "gridTemplateColumns": "1fr 1fr 1fr 1fr",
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
                                html.Span("Finishing Efficiency Score",
                                          style={"fontSize": "9px", "color": "var(--text3)",
                                                 "fontWeight": "600", "textTransform": "uppercase",
                                                 "letterSpacing": "1.2px",
                                                 "fontFamily": "'IBM Plex Mono', monospace"}),
                                html.Span(f"{fe:.2f}",
                                          style={"fontSize": "36px", "fontWeight": "800",
                                                 "color": color, "lineHeight": "1",
                                                 "fontFamily": "'Syne', sans-serif"}),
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
                        html.P(f"{pct:.0f}th percentile among filtered forwards",
                               style={"margin": "8px 0 0", "fontSize": "10px",
                                      "color": "var(--text3)",
                                      "fontFamily": "'IBM Plex Mono', monospace"}),
                        html.P(
                            f"FE = (Goals − xG) + (xG ÷ Shots)  =  "
                            f"({gls} − {xg_v:.2f}) + ({xg_v:.2f} ÷ {sh})  =  {fe:.3f}",
                            style={"margin": "10px 0 0", "fontSize": "10px",
                                   "color": "var(--accent)", "fontFamily": "'IBM Plex Mono', monospace"},
                        ),
                    ],
                ),
            ],
        ),
    ]
    return MODAL_VISIBLE, content


@app.callback(
    Output("player-modal",         "style"),
    Output("player-modal-content", "children"),
    Input("scatter-chart",         "clickData"),
    Input("ranked-table",          "active_cell"),
    Input("player-search",         "value"),
    Input("d3-click-store",        "data"),
    Input("close-modal-btn",       "n_clicks"),
    State("ranked-table",          "data"),
    State("ranked-store",          "data"),
    prevent_initial_call=True,
)
def toggle_player_modal(scatter_click, active_cell, search_val,
                        d3_click, _close, table_page, store_data):
    triggered = ctx.triggered_id
    if triggered == "close-modal-btn":
        return MODAL_HIDDEN, []

    # Rebuild ranked df for league rank lookups
    ranked_df = pd.DataFrame(store_data) if store_data else None

    player_data = None

    if triggered == "d3-click-store" and d3_click:
        player_data = d3_click

    elif triggered == "scatter-chart" and scatter_click:
        cd = scatter_click["points"][0].get("customdata")
        if cd:
            player_data = {
                "Player": cd[0], "Squad": cd[1], "League": cd[2],
                "Gls": cd[3], "xG": cd[4], "Sh": cd[5],
                "Finishing Efficiency": cd[6], "Percentile": cd[7],
            }

    elif triggered == "ranked-table" and active_cell and table_page:
        row = active_cell.get("row")
        if row is not None and row < len(table_page):
            player_data = table_page[row]

    elif triggered == "player-search" and search_val and store_data:
        matches = [r for r in store_data if r.get("Player") == search_val]
        if matches:
            player_data = matches[0]

    if not player_data:
        return MODAL_HIDDEN, []

    return _build_modal(player_data, ranked_df)


# ── Manual refresh ─────────────────────────────────────────────────────────────
@app.callback(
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
