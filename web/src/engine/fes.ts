/**
 * FES engine: the only scoring code the browser app has.
 * =====================================================
 * A faithful port of fes_engine.py (calculate_efficiency,
 * add_rank_and_percentile) and of DataStore.query_players' SQL filter.
 * "Faithful" includes the Python's quirks: pandas NaN rules, Python truthiness
 * in _safe_div, numpy's round-half-to-even, SQLite LIKE matching and the
 * strict `Sh > min_shots`. tests/test_parity.py holds this file to the
 * Python engine on the same snapshot; change a rule here only together with a
 * change there, or the test fails (that is what it is for).
 *
 * The calculator scores a hypothetical player by adding it to a population
 * and running the SAME rankPopulation() call the leaderboard uses. It never
 * re-implements the formula: a second copy of the maths is how the old Dash
 * calculator drifted 2.5 points away from the board.
 */

// ── Types ──────────────────────────────────────────────────────────────────

export interface PlayerRow {
  Player: string;
  Squad: string;
  League: string;
  Pos: string;
  Gls: number;
  xG: number;
  Sh: number;
  npxG: number;
  npg: number;
  Games: number;
  Time: number;
  xA: number;
  /** Shots on target. NaN when unknown. */
  SoT: number;
  /** Big chances (shots with xG >= meta.bigChanceXg). NaN when unknown. */
  BC: number;
  BC_Goals: number;
  BCM: number;
  'np:G-xG': number;
  _us_id: string;
}

export interface Weights {
  WGP: number;
  SSQ: number;
  CE: number;
  BCC: number;
}

/** A row after scoring. Components are min-max normalised to [0, 1]. */
export interface ScoredRow<R extends PlayerRow = PlayerRow> {
  row: R;
  WGP: number;
  SSQ: number;
  CE: number;
  BCC: number;
  /** "Finishing Efficiency" as calculate_efficiency returns it: 0-10, 3 dp. */
  fes3: number;
  /** As the leaderboard shows it, after add_rank_and_percentile: 2 dp. */
  fes: number;
  rank: number;
  percentile: number;
}

export interface PlayerFilter {
  /** Position codes; default ['F']. GK is always excluded. */
  positions?: string[];
  /** League display names; empty or absent means all. */
  leagues?: string[];
  /** Substring of the squad name, matched like SQLite LIKE '%club%'. */
  club?: string | null;
  /** Keeps players with Sh STRICTLY greater than this (as the Python does). */
  minShots?: number;
  /** Keeps players with Time >= this, when it is above 0. */
  minMinutes?: number;
}

export interface Snapshot {
  schema: number;
  cols: string[];
  rows: unknown[][];
}

// ── Constants ──────────────────────────────────────────────────────────────

/** fes_engine.W_WGP / W_SSQ / W_CE / W_BCC */
export const WEIGHTS: Readonly<Weights> = Object.freeze({
  WGP: 0.35,
  SSQ: 0.25,
  CE: 0.25,
  BCC: 0.15,
});

const NUMERIC_COLS = [
  'Gls', 'xG', 'Sh', 'npxG', 'npg', 'Games', 'Time', 'xA',
  'SoT', 'BC', 'BC_Goals', 'BCM', 'np:G-xG',
] as const;

// ── Loading ────────────────────────────────────────────────────────────────

/** players.json -> rows. JSON null becomes NaN, as pandas reads SQL NULL. */
export function loadPlayers(snap: Snapshot): PlayerRow[] {
  if (snap.schema !== 1) throw new Error(`unsupported snapshot schema ${snap.schema}`);
  const idx = new Map(snap.cols.map((c, i) => [c, i]));
  for (const c of ['Player', 'Squad', 'League', 'Pos', '_us_id', ...NUMERIC_COLS]) {
    if (!idx.has(c)) throw new Error(`snapshot is missing column ${c}`);
  }
  return snap.rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const [c, i] of idx) o[c] = r[i];
    for (const c of NUMERIC_COLS) {
      const v = o[c];
      o[c] = v === null || v === undefined ? NaN : Number(v);
    }
    return o as unknown as PlayerRow;
  });
}

// ── Python / numpy semantics ───────────────────────────────────────────────

/**
 * numpy.round(x, d): rint(x * 10**d) / 10**d, where rint rounds half to
 * even. Math.round rounds half up, which would disagree on exact halves.
 */
export function npRound(x: number, decimals: number): number {
  if (!Number.isFinite(x)) return x;
  const f = 10 ** decimals;
  const y = x * f;
  const r = Math.abs(y % 1) === 0.5 ? 2 * Math.round(y / 2) : Math.round(y);
  return r / f;
}

/**
 * fes_engine._safe_div: `a / b if b and b != 0 else default`. Python treats
 * NaN as truthy, so a NaN divisor divides (giving NaN) instead of falling
 * back. JavaScript's `b && ...` would fall back; this does not.
 */
function safeDiv(a: number, b: number, dflt = 0): number {
  return b !== 0 ? a / b : dflt;
}

/** pandas.notna for a number. */
function notna(v: number): boolean {
  return !Number.isNaN(v);
}

/** Series.min()/max() with skipna; NaN when every value is NaN. */
function nanMinMax(xs: number[]): [number, number] {
  let lo = NaN;
  let hi = NaN;
  for (const x of xs) {
    if (Number.isNaN(x)) continue;
    if (Number.isNaN(lo) || x < lo) lo = x;
    if (Number.isNaN(hi) || x > hi) hi = x;
  }
  return [lo, hi];
}

/** Python `max(a, b)`: returns a unless b > a (so max(NaN, 1) is NaN). */
function pyMax(a: number, b: number): number {
  return b > a ? b : a;
}

/** Series.clip(lo, hi): NaN stays NaN. */
function clip(x: number, lo: number, hi: number): number {
  if (Number.isNaN(x)) return x;
  return x < lo ? lo : x > hi ? hi : x;
}

/**
 * groupby(key).transform('mean') with pandas' Kahan-compensated summation,
 * skipping NaN. Returned in input order.
 */
function groupMean(keys: string[], vals: number[]): number[] {
  const acc = new Map<string, { sum: number; comp: number; n: number }>();
  keys.forEach((k, i) => {
    const v = vals[i];
    if (Number.isNaN(v)) return;
    let a = acc.get(k);
    if (!a) {
      a = { sum: 0, comp: 0, n: 0 };
      acc.set(k, a);
    }
    const y = v - a.comp;
    const t = a.sum + y;
    a.comp = t - a.sum - y;
    a.sum = t;
    a.n += 1;
  });
  return keys.map((k) => {
    const a = acc.get(k);
    return a && a.n > 0 ? a.sum / a.n : NaN;
  });
}

/** SQLite LIKE: % and _ are wildcards, ASCII-only case folding. */
function likeToRegExp(pattern: string): RegExp {
  let src = '';
  for (const ch of pattern) {
    if (ch === '%') src += '[\\s\\S]*';
    else if (ch === '_') src += '[\\s\\S]';
    else if (/[A-Za-z]/.test(ch)) src += `[${ch.toLowerCase()}${ch.toUpperCase()}]`;
    else src += ch.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  }
  return new RegExp(`^${src}$`);
}

// ── Filtering: DataStore.query_players ─────────────────────────────────────

export function queryPlayers(rows: readonly PlayerRow[], f: PlayerFilter = {}): PlayerRow[] {
  const positions = f.positions && f.positions.length ? f.positions : ['F'];
  const wanted = positions.map((p) => p.trim().toUpperCase()).filter((p) => p !== 'GK');
  const minShots = Math.trunc(f.minShots ?? 0);
  const minMinutes = f.minMinutes ?? 0;
  const leagues = f.leagues && f.leagues.length ? new Set(f.leagues) : null;
  const club = f.club ? likeToRegExp(`%${f.club}%`) : null;

  return rows.filter((r) => {
    // (Pos = 'P' OR Pos LIKE 'P %' OR Pos LIKE '% P %' OR Pos LIKE '% P'),
    // i.e. P is one of the space-separated tokens; case-insensitive like LIKE.
    const pos = r.Pos.toUpperCase();
    const tokens = pos.split(' ');
    if (!wanted.some((p) => tokens.includes(p))) return false;
    if (pos.includes('GK')) return false; // Pos NOT LIKE '%GK%'
    if (Number.isNaN(r.xG) || Number.isNaN(r.Sh) || Number.isNaN(r.Gls)) return false;
    if (!(r.Sh > minShots)) return false;
    if (minMinutes > 0 && !(r.Time >= Math.trunc(minMinutes))) return false;
    if (leagues && !leagues.has(r.League)) return false;
    if (club && !club.test(r.Squad)) return false;
    return true;
  });
}

// ── Scoring: calculate_efficiency + add_rank_and_percentile ────────────────

/**
 * Scores a population and ranks it, exactly as the Python leaderboard does
 * (calculate_efficiency, then add_rank_and_percentile). Every score is
 * relative to `rows`: the components are min-max normalised within it.
 */
export function rankPopulation<R extends PlayerRow>(
  rows: readonly R[],
  weights: Weights = WEIGHTS,
): ScoredRow<R>[] {
  const n = rows.length;
  if (n === 0) return [];

  const has = (col: 'SoT' | 'BC') =>
    rows.reduce((k, r) => k + (notna(r[col]) ? 1 : 0), 0) > n * 0.3;
  const hasSot = has('SoT');
  const hasBc = has('BC');

  const xgPerSh = rows.map((r) => safeDiv(r.xG, r.Sh));
  const gPerSh = rows.map((r) => safeDiv(r.Gls, r.Sh));
  const gMinusXg = rows.map((r) => r.Gls - r.xG);
  // df.get("np:G-xG", default): the column always exists in the snapshot.
  const npGMinusXg = rows.map((r) => r['np:G-xG']);

  const sotPct = rows.map((r, i) =>
    hasSot
      ? notna(r.SoT) ? safeDiv(r.SoT, r.Sh) : safeDiv(r.Gls, r.Sh)
      : gPerSh[i],
  );

  const leagueAvg = groupMean(rows.map((r) => r.League), gPerSh).map((v) => (v === 0 ? 0.001 : v));

  const raw = {
    WGP: rows.map((_, i) => gMinusXg[i] * (1 + (1 - clip(xgPerSh[i], 0, 1)))),
    SSQ: rows.map((_, i) => xgPerSh[i] * sotPct[i]),
    CE: rows.map((_, i) => gPerSh[i] * (1 + (gPerSh[i] - leagueAvg[i]) / leagueAvg[i])),
    BCC: rows.map((r, i) => {
      if (hasBc) {
        if (notna(r.BC) && r.BC > 0) {
          return safeDiv(r.BC_Goals, r.BC) * (1 - 0.5 * safeDiv(r.BCM, pyMax(r.BC, 1)));
        }
        return safeDiv(r['np:G-xG'], pyMax(r.Games, 1));
      }
      return npGMinusXg[i] / (Number.isNaN(r.Games) ? NaN : Math.max(r.Games, 1));
    }),
  };

  const norm = {} as Record<keyof Weights, number[]>;
  for (const col of ['WGP', 'SSQ', 'CE', 'BCC'] as const) {
    const [cmin, cmax] = nanMinMax(raw[col]);
    const span = cmax !== cmin ? cmax - cmin : 1; // NaN !== NaN, as in Python
    norm[col] = raw[col].map((v) => (v - cmin) / span);
  }

  const fe = rows.map((_, i) =>
    weights.WGP * norm.WGP[i] +
    weights.SSQ * norm.SSQ[i] +
    weights.CE * norm.CE[i] +
    weights.BCC * norm.BCC[i],
  );
  const [feMin, feMax] = nanMinMax(fe);
  const feSpan = feMax !== feMin ? feMax - feMin : 1;
  const fes3 = fe.map((v) => npRound(((v - feMin) / feSpan) * 10, 3));

  // sort_values(ascending=False), NaN last. pandas' default sort is not
  // stable, so the Python's order among exact ties is arbitrary; this one is
  // stable (input order), which is the deterministic choice.
  const order = rows.map((_, i) => i);
  order.sort((a, b) => {
    const x = fes3[a];
    const y = fes3[b];
    const xn = Number.isNaN(x);
    const yn = Number.isNaN(y);
    if (xn || yn) return xn === yn ? 0 : xn ? 1 : -1;
    return y - x;
  });

  return order.map((i, k) => {
    const rank = k + 1;
    return {
      row: rows[i],
      WGP: norm.WGP[i],
      SSQ: norm.SSQ[i],
      CE: norm.CE[i],
      BCC: norm.BCC[i],
      fes3: fes3[i],
      fes: npRound(fes3[i], 2),
      rank,
      percentile: n > 1 ? npRound(100 * (1 - (rank - 1) / (n - 1)), 1) : 100.0,
    };
  });
}

/** queryPlayers then rankPopulation: one leaderboard view. */
export function rankPlayers(
  rows: readonly PlayerRow[],
  filter: PlayerFilter = {},
  weights: Weights = WEIGHTS,
): ScoredRow[] {
  return rankPopulation(queryPlayers(rows, filter), weights);
}

// ── Calculator ─────────────────────────────────────────────────────────────

/** What the calculator form collects. Optional fields may be left blank. */
export interface CalculatorInput {
  /** Needed: CE compares conversion with this league's average. */
  league: string;
  goals: number;
  xG: number;
  shots: number;
  games: number;
  shotsOnTarget?: number | null;
  /** Shots with xG >= meta.bigChanceXg. Leave blank if unknown. */
  bigChances?: number | null;
  bigChanceGoals?: number | null;
  /** Non-penalty goals minus non-penalty xG. Blank means "no penalties". */
  npGMinusXg?: number | null;
  name?: string;
}

const blank = (v: number | null | undefined): boolean =>
  v === null || v === undefined || Number.isNaN(v);

/**
 * Form input -> an engine row. Blank optional fields become NaN, which the
 * engine treats exactly as it treats a real player with that stat missing.
 * Two derivations, both stated in the UI:
 *  - BCM = big chances - big-chance goals (data_fetcher counts every
 *    unscored big chance as missed).
 *  - a blank npG-xG means G - xG, i.e. "assume no penalties".
 */
export function candidateRow(input: CalculatorInput): PlayerRow {
  const bc = blank(input.bigChances) ? NaN : Number(input.bigChances);
  const bcg = blank(input.bigChanceGoals) ? NaN : Number(input.bigChanceGoals);
  const npgx = blank(input.npGMinusXg) ? input.goals - input.xG : Number(input.npGMinusXg);
  return {
    Player: input.name ?? 'Your player',
    Squad: '',
    League: input.league,
    Pos: 'F',
    Gls: input.goals,
    xG: input.xG,
    Sh: input.shots,
    npxG: NaN,
    npg: NaN,
    Games: input.games,
    Time: NaN,
    xA: NaN,
    SoT: blank(input.shotsOnTarget) ? NaN : Number(input.shotsOnTarget),
    BC: bc,
    BC_Goals: bcg,
    BCM: Number.isNaN(bc) || Number.isNaN(bcg) ? NaN : bc - bcg,
    'np:G-xG': npgx,
    _us_id: '',
  };
}

export interface CandidateResult {
  scored: ScoredRow;
  /** Size of the population the score is relative to, candidate included. */
  n: number;
}

/**
 * Scores a hypothetical player against `population` by adding it and running
 * the same rankPopulation() as the board. The candidate can move the
 * population's min/max (that is what min-max normalisation means), which is
 * why there is no shortcut here.
 */
export function scoreCandidate(
  population: readonly PlayerRow[],
  input: CalculatorInput,
  weights: Weights = WEIGHTS,
): CandidateResult {
  for (const k of ['goals', 'xG', 'shots', 'games'] as const) {
    if (!Number.isFinite(input[k])) throw new Error(`${k} is required`);
  }
  if (!(input.shots > 0)) throw new Error('shots must be above 0');
  const cand = candidateRow(input);
  const ranked = rankPopulation([...population, cand], weights);
  const scored = ranked.find((s) => s.row === cand);
  if (!scored) throw new Error('candidate lost during ranking'); // unreachable
  return { scored, n: ranked.length };
}

/** A real row -> the calculator input that describes it (for "start from a player"). */
export function inputFromRow(r: PlayerRow): CalculatorInput {
  return {
    league: r.League,
    goals: r.Gls,
    xG: r.xG,
    shots: r.Sh,
    games: r.Games,
    shotsOnTarget: Number.isNaN(r.SoT) ? null : r.SoT,
    bigChances: Number.isNaN(r.BC) ? null : r.BC,
    bigChanceGoals: Number.isNaN(r.BC_Goals) ? null : r.BC_Goals,
    npGMinusXg: r['np:G-xG'],
    name: r.Player,
  };
}
