"""
Name and squad matching across sources.
=======================================
Understat's names are the vocabulary (its rows carry the xG and the shot
lists). Other sources are mapped ONTO them.
"""

from __future__ import annotations

import re
from difflib import SequenceMatcher
from unicodedata import normalize

# FBref squad name -> Understat squad name, only where the two do not
# normalise to the same string. Built 2026-11-23 from Understat's 2025/26
# squads; any FBref squad that maps to nothing is listed by the merge
# report, which is how a missing alias shows up.
SQUAD_ALIASES = {
    # Premier League
    "Manchester Utd": "Manchester United",
    "Newcastle Utd": "Newcastle United",
    "Nott'ham Forest": "Nottingham Forest",
    "Wolves": "Wolverhampton Wanderers",
    "Leeds United": "Leeds",
    # Bundesliga
    "Leverkusen": "Bayer Leverkusen",
    "Gladbach": "Borussia M.Gladbach",
    "M'Gladbach": "Borussia M.Gladbach",
    "Eint Frankfurt": "Eintracht Frankfurt",
    "Dortmund": "Borussia Dortmund",
    "RB Leipzig": "RasenBallsport Leipzig",
    "Köln": "FC Cologne",
    "Heidenheim": "FC Heidenheim",
    "Stuttgart": "VfB Stuttgart",
    # La Liga
    "Betis": "Real Betis",
    "Oviedo": "Real Oviedo",
    # Serie A
    "Milan": "AC Milan",
    "Hellas Verona": "Verona",
    "Parma": "Parma Calcio 1913",
    # Ligue 1
    "Paris S-G": "Paris Saint Germain",
}

# FBref's "Comp" column prefixes a country code: "eng Premier League".
LEAGUE_NAMES = {"Premier League", "La Liga", "Bundesliga", "Serie A", "Ligue 1"}


def norm(s: str | None) -> str:
    """Lowercase, accents stripped, punctuation to spaces, spaces collapsed."""
    if not s:
        return ""
    ascii_only = normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    return " ".join(re.sub(r"[^a-z0-9]+", " ", ascii_only.lower()).split())


def similarity(a: str, b: str) -> float:
    """Order-insensitive: 'Son Heung-min' and 'Heung-min Son' score 1.0."""
    ta, tb = " ".join(sorted(norm(a).split())), " ".join(sorted(norm(b).split()))
    return SequenceMatcher(None, ta, tb).ratio()


def league_from_comp(comp: str | None) -> str | None:
    """'eng Premier League' -> 'Premier League'; None if not one of the five."""
    if not comp:
        return None
    for name in LEAGUE_NAMES:
        if comp.endswith(name):
            return name
    return None


def canonical_squad(fbref_squad: str, understat_squads: set[str]) -> str | None:
    """FBref squad -> the Understat squad it is, among one league's squads."""
    if fbref_squad in SQUAD_ALIASES and SQUAD_ALIASES[fbref_squad] in understat_squads:
        return SQUAD_ALIASES[fbref_squad]
    target = norm(fbref_squad)
    for s in understat_squads:
        if norm(s) == target:
            return s
    best, score = None, 0.0
    for s in understat_squads:
        sc = similarity(fbref_squad, s)
        if sc > score:
            best, score = s, sc
    return best if score >= 0.85 else None
