"""
FES Engine — Data store, calculation logic, and UI helpers.
============================================================
Extracted from the monolithic app.py to be importable by all page modules.
"""

from __future__ import annotations

import os
import sqlite3
import logging
import threading

import pandas as pd

log = logging.getLogger("fes_engine")

# ─── Config ───────────────────────────────────────────────────────────────────

BASE_DIR      = os.path.dirname(os.path.abspath(__file__))
PERSISTENT_DB = os.path.join(BASE_DIR, "data.db")

LEAGUE_DISPLAY_NAMES = {
    "premier_league": "Premier League",
    "la_liga":        "La Liga",
    "bundesliga":     "Bundesliga",
    "serie_a":        "Serie A",
    "ligue_1":        "Ligue 1",
}

# per-theme league accent colours
LEAGUE_COLORS = {
    "dark": {
        "Premier League": "#00d4ff",
        "La Liga":        "#f59e0b",
        "Bundesliga":     "#ef4444",
        "Serie A":        "#34d399",
        "Ligue 1":        "#a78bfa",
    },
    "light": {
        "Premier League": "#0891b2",
        "La Liga":        "#d97706",
        "Bundesliga":     "#dc2626",
        "Serie A":        "#059669",
        "Ligue 1":        "#7c3aed",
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
            self._conn.execute("DROP TABLE IF EXISTS player_shots")
            src = sqlite3.connect(PERSISTENT_DB)
            df  = pd.read_sql_query("SELECT * FROM players", src)
            df.to_sql("players", self._conn, if_exists="replace", index=False)
            try:
                shots = pd.read_sql_query("SELECT * FROM player_shots", src)
                shots.to_sql("player_shots", self._conn, if_exists="replace", index=False)
                log.info("Loaded %d shot records from data.db", len(shots))
            except Exception:
                pass
            src.close()
            self._create_indexes()
            self._db_mtime = os.path.getmtime(PERSISTENT_DB)
            log.info("Loaded %d rows from data.db", len(df))

    def _create_indexes(self):
        c = self._conn.cursor()
        for sql in [
            "CREATE INDEX IF NOT EXISTS idx_pos    ON players(Pos)",
            "CREATE INDEX IF NOT EXISTS idx_league ON players(League)",
            "CREATE INDEX IF NOT EXISTS idx_squad  ON players(Squad)",
            "CREATE INDEX IF NOT EXISTS idx_shots_pid ON player_shots(player_id)",
        ]:
            try:
                c.execute(sql)
            except Exception:
                pass
        self._conn.commit()

    def refresh_if_stale(self):
        if not os.path.exists(PERSISTENT_DB):
            return
        mtime = os.path.getmtime(PERSISTENT_DB)
        if mtime != self._db_mtime:
            log.info("data.db updated — reloading…")
            self._load_from_db()

    def query_players(self, positions=None, leagues=None, club=None,
                      min_shots=0, min_minutes=0) -> pd.DataFrame:
        positions = positions or ["F"]
        pos_parts = []
        for p in positions:
            p = p.strip().upper()
            if p == "GK":
                continue
            pos_parts.append(f"Pos = '{p}'")
            pos_parts.append(f"Pos LIKE '{p} %'")
            pos_parts.append(f"Pos LIKE '% {p} %'")
            pos_parts.append(f"Pos LIKE '% {p}'")
        if not pos_parts:
            pos_parts = ["1=0"]
        pos_clause = "(" + " OR ".join(pos_parts) + ")"
        gk_exclude = "Pos NOT LIKE '%GK%'"

        clauses = [
            pos_clause, gk_exclude,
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
        sql = "SELECT * FROM players WHERE " + " AND ".join(clauses)
        with self._lock:
            return pd.read_sql_query(sql, self._conn, params=params)

    def query_forwards(self, **kw) -> pd.DataFrame:
        kw.setdefault("positions", ["F"])
        return self.query_players(**kw)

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
        try:
            df = pd.read_sql_query(
                "SELECT DISTINCT Player FROM players ORDER BY Player",
                self._conn,
            )
            return df["Player"].tolist()
        except Exception:
            return []

    def player_shots(self, player_name: str) -> list[dict]:
        try:
            with self._lock:
                row = self._conn.execute(
                    "SELECT _us_id FROM players WHERE Player = ? LIMIT 1",
                    (player_name,)
                ).fetchone()
                if not row or not row[0]:
                    return []
                us_id = row[0]
                df = pd.read_sql_query(
                    "SELECT x, y, xG, outcome, on_target, minute, situation, "
                    "shot_type, date FROM player_shots WHERE player_id = ?",
                    self._conn, params=[us_id],
                )
                return df.to_dict("records") if not df.empty else []
        except Exception as e:
            log.warning("Failed to load shots for %s: %s", player_name, e)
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


# ─── FES (Finishing Efficiency Score) — composite metric ─────────────────────
#
# FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC
#

W_WGP = 0.35
W_SSQ = 0.25
W_CE  = 0.25
W_BCC = 0.15


def _safe_div(a, b, default=0.0):
    return a / b if b and b != 0 else default


def calculate_efficiency(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()

    has_sot = "SoT" in df.columns and df["SoT"].notna().sum() > len(df) * 0.3
    has_bc  = "BC"  in df.columns and df["BC"].notna().sum()  > len(df) * 0.3

    df["_xg_per_sh"] = df.apply(lambda r: _safe_div(r["xG"], r["Sh"]), axis=1)
    df["_g_per_sh"]  = df.apply(lambda r: _safe_div(r["Gls"], r["Sh"]), axis=1)
    df["_g_minus_xg"] = df["Gls"] - df["xG"]
    df["_np_g_minus_xg"] = df.get("np:G-xG", df["_g_minus_xg"])

    if has_sot:
        df["_sot_pct"] = df.apply(
            lambda r: _safe_div(r["SoT"], r["Sh"]) if pd.notna(r["SoT"]) else _safe_div(r["Gls"], r["Sh"]),
            axis=1)
    else:
        df["_sot_pct"] = df["_g_per_sh"]

    league_avg_cr = df.groupby("League")["_g_per_sh"].transform("mean")
    league_avg_cr = league_avg_cr.replace(0, 0.001)

    shot_difficulty_boost = 1 + (1 - df["_xg_per_sh"].clip(0, 1))
    df["WGP"] = df["_g_minus_xg"] * shot_difficulty_boost

    df["SSQ"] = df["_xg_per_sh"] * df["_sot_pct"]

    df["CE"] = df["_g_per_sh"] * (1 + (df["_g_per_sh"] - league_avg_cr) / league_avg_cr)

    if has_bc:
        df["BCC"] = df.apply(lambda r:
            _safe_div(r.get("BC_Goals", 0), r.get("BC", 0))
            * (1 - 0.5 * _safe_div(r.get("BCM", 0), max(r.get("BC", 1), 1)))
            if pd.notna(r.get("BC")) and r.get("BC", 0) > 0
            else _safe_div(r.get("np:G-xG", r["Gls"] - r["xG"]), max(r["Games"], 1)),
            axis=1)
    else:
        games_safe = df["Games"].clip(lower=1)
        df["BCC"] = df["_np_g_minus_xg"] / games_safe

    for col in ["WGP", "SSQ", "CE", "BCC"]:
        cmin, cmax = df[col].min(), df[col].max()
        span = cmax - cmin if cmax != cmin else 1
        df[col] = (df[col] - cmin) / span

    df["Finishing Efficiency"] = (
        W_WGP * df["WGP"]
        + W_SSQ * df["SSQ"]
        + W_CE  * df["CE"]
        + W_BCC * df["BCC"]
    )

    fe_min = df["Finishing Efficiency"].min()
    fe_max = df["Finishing Efficiency"].max()
    fe_span = fe_max - fe_min if fe_max != fe_min else 1
    df["Finishing Efficiency"] = ((df["Finishing Efficiency"] - fe_min) / fe_span * 10).round(3)

    df.drop(columns=[c for c in df.columns if c.startswith("_")], inplace=True)

    return df.sort_values("Finishing Efficiency", ascending=False)


def add_rank_and_percentile(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    n = len(df)
    df["Rank"] = range(1, n + 1)
    df["Percentile"] = (
        (100 * (1 - (df["Rank"] - 1) / (n - 1))).round(1)
        if n > 1 else [100.0] * n
    )
    df["Finishing Efficiency"] = df["Finishing Efficiency"].round(2)
    return df


# ─── Component helpers (use CSS vars → theme-safe) ───────────────────────────

try:
    from dash import html
except ImportError:     # the daily pipeline scores without the Dash app installed
    html = None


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
            html.Div(style={
                "width": "3px",
                "background": color,
                "flexShrink": "0",
            }),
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


_POS_COLORS = {"F": "#f59e0b", "M": "#22d3ee", "D": "#34d399"}


def pos_btn_style(pos: str, active: bool, theme: str = "dark") -> dict:
    color = _POS_COLORS.get(pos, "#00d4ff")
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


# Position toggle options (GK excluded entirely)
POSITION_OPTIONS = [
    {"label": "Forwards",    "value": "F"},
    {"label": "Midfielders", "value": "M"},
    {"label": "Defenders",   "value": "D"},
]
DEFAULT_POSITIONS = ["F"]


# ─── Bootstrap singleton ────────────────────────────────────────────────────
# Instantiated once on import; all page modules share the same store instance.

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%H:%M:%S",
)

store       = DataStore()
ALL_LEAGUES = store.all_leagues()
HAS_APIF    = bool(os.environ.get("API_FOOTBALL_KEY", ""))
DATA_SOURCES = "Understat + API-Football" if HAS_APIF else "Understat"
