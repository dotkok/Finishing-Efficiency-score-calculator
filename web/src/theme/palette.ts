/**
 * Every colour the charts use, in one place (plan §5.0, Round 3 part A).
 * ======================================================================
 * Surfaces, ink and the accent are READ from the portfolio's tokens
 * (tokens.css, copied from site/app/globals.css), at render time, so a theme
 * switch or an accent skin reaches the charts with no second copy.
 *
 * The only literal hex values in web/src outside tokens.css live here: the
 * five league colours and the shot-outcome/negative colours the portfolio has
 * no token for. League palette chosen 2026-11-28 with the dataviz skill's
 * validator (scripts/validate_palette.js), in the app's league order
 * (Bundesliga, La Liga, Ligue 1, Premier League, Serie A):
 *   light on --paper-2 #efe8d8: adjacent CVD ΔE 13.1, normal 24.2, all >= 3:1
 *   dark  on --paper-2 #0e0e0e: adjacent CVD ΔE 12.1, normal 20.2, all >= 3:1
 * All-pairs CVD is 5.7 / 5.1, under the 6 floor: a scatter must ALSO carry
 * league by shape or label (secondary encoding), never colour alone.
 * Starts from the site's own --chart-1/2/3 families (ochre, slate blue,
 * green); the earlier per-league hues (Bundesliga red, Ligue 1 purple...)
 * failed the checks in both modes, so the assignment changed.
 */

type Mode = 'light' | 'dark';

const LEAGUES: Record<Mode, Record<string, string>> = {
  light: {
    Bundesliga: '#2f7d4a', 'La Liga': '#8a4f9e', 'Ligue 1': '#b07a12',
    'Premier League': '#3f6fc4', 'Serie A': '#b5523b',
  },
  dark: {
    Bundesliga: '#3f8a4a', 'La Liga': '#b56aa8', 'Ligue 1': '#b88a2a',
    'Premier League': '#5f76c8', 'Serie A': '#c85a45',
  },
};

/** Under-performance (goals below xG) and "miss": a warm brick, no token for it. */
const NEG: Record<Mode, string> = { light: '#a4463a', dark: '#d98a76' };

export function mode(): Mode {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function leagueColor(league: string, m: Mode = mode()): string {
  return LEAGUES[m][league] ?? token('--ink-faint');
}

export interface Palette {
  mode: Mode;
  /** The legacy renderers' `tok()` fields, mapped onto the portfolio's tokens. */
  tok: {
    bg: string; surface: string; border: string; brd2: string; grid: string;
    text: string; muted: string; dim: string; accent: string;
    green: string; red: string; amber: string;
  };
  league: (name: string) => string;
  /** FE score, low -> high: one hue (gold), faint -> full (dataviz: sequential). */
  feInterp: (t: number) => string;
  feStops: string[];
  /** A 1-2 px ring in the surface colour, to separate overlapping marks. */
  ring: string;
  pitch: string;
  pitchLine: string;
  /** Text drawn ON a coloured mark. */
  onMark: string;
  outcomes: Record<'goal' | 'saved' | 'miss' | 'blocked' | 'post', string>;
  tiers: { elite: string; above: string; average: string; below: string };
}

export function palette(): Palette {
  const m = mode();
  const paper = token('--paper');
  const paper2 = token('--paper-2');
  const ink = token('--ink');
  const inkSoft = token('--ink-soft');
  const inkFaint = token('--ink-faint');
  const line = token('--line');
  const gold = token('--gold');
  const gold2 = token('--gold-2');
  const green = token('--status-green');
  const amber = token('--status-amber');
  const d3 = (window as unknown as { d3: { interpolateRgb: (a: string, b: string) => (t: number) => string } }).d3;
  // the low end: just over halfway from the plate to faint ink, so the faintest
  // score still reads against the plate
  const low = d3.interpolateRgb(paper2, inkFaint)(0.55);
  const high = m === 'light' ? gold : gold2;
  const feInterp = d3.interpolateRgb(low, high);
  return {
    mode: m,
    tok: {
      bg: paper, surface: paper2, border: line, brd2: inkFaint, grid: line,
      text: ink, muted: inkSoft, dim: inkFaint, accent: gold,
      green, red: NEG[m], amber,
    },
    league: (name) => leagueColor(name, m),
    feInterp,
    feStops: [0, 0.25, 0.5, 0.75, 1].map((t) => feInterp(t)),
    ring: paper2,
    pitch: paper,
    pitchLine: line,
    onMark: paper,
    outcomes: { goal: gold, saved: inkSoft, miss: NEG[m], blocked: inkFaint, post: amber },
    tiers: { elite: gold, above: green, average: inkSoft, below: inkFaint },
  };
}

// The legacy renderers are plain scripts; they reach the palette through window.
(window as unknown as Record<string, unknown>)._FE_PAL = palette;
