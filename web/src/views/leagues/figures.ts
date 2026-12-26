/**
 * The Leagues page's figures (2026-12-22): a league and a club worked out from
 * the players and the shots the app already loads, in the browser, so they are
 * as fresh as the daily job. Nothing here draws, and nothing here re-scores
 * anyone; tests/leagues.test.ts holds it to that.
 *
 * How it stays fair:
 * - Averages are weighted by minutes, so a player with 450 does not count
 *   the same as one with 1,300. A club's finishing is not an average: it is
 *   its goals against its chances (finish.ts).
 * - Leagues are compared by their clubs, each counted once: 18 clubs or 20, a
 *   league is not louder for having more players.
 * - "Of the best" is counted within a position, and set beside the share that
 *   an even split between clubs would give.
 * - A difference between leagues is only called one when it is wider than
 *   shuffling the same clubs between leagues makes it (realGap).
 * - Someone who changed clubs inside a league has both on their row and no
 *   dates for either, so they count for the league and for no club.
 */
import type { LeagueAgg, Ranked, ZoneDoc } from '../../model.ts';
import type { Finishing } from './finish.ts';
import { ord } from './words.ts';
import type { Game, OutRow } from '../../out.ts';

// ── small sums ──────────────────────────────────────────────────────────

const finite = (v: readonly number[]) => v.filter(Number.isFinite);
export const avg = (v: readonly number[]) => {
  const s = finite(v);
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN;
};
/** How far a set spreads around its own average. */
export const spreadOf = (v: readonly number[]) => {
  const s = finite(v);
  const m = avg(s);
  return s.length > 1 ? Math.sqrt(avg(s.map((x) => (x - m) ** 2))) : NaN;
};
/** The value a share `p` of the way up (0.5 = the middle one), between neighbours where it falls between. */
export function at(v: readonly number[], p: number): number {
  const s = finite(v).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = p * (s.length - 1);
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo);
}
/** An average that counts each player by their minutes; whoever has no figure is left out of it. */
export function byMinutes(rows: readonly OutRow[], get: (o: OutRow) => number | null | undefined): number {
  let s = 0;
  let t = 0;
  for (const o of rows) {
    const v = get(o);
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    s += v * o.c.min;
    t += o.c.min;
  }
  return t ? s / t : NaN;
}

// ── the best, and whose they are ────────────────────────────────────────

/** Both clubs on one row: they moved inside the league. */
export const movedClub = (squad: string) => squad.includes(',');
/** How many clubs each league has here. Movers' rows name no new one. */
export function clubCounts(rows: Iterable<{ league: string; squad: string }>): Map<string, number> {
  const m = new Map<string, Set<string>>();
  for (const r of rows) for (const c of r.squad.split(',')) m.set(r.league, (m.get(r.league) ?? new Set()).add(c.trim()));
  return new Map([...m].map(([k, v]) => [k, v.size]));
}
/** The best `n` of the list, or of each position on a list of every position (Ranked.rank is already the place among their own). */
export const theBest = (board: readonly Ranked[], n: number) => board.filter((r) => r.rank > 0 && r.rank <= n);
/** The highest placed of these, by how far down their own list they are. */
export const closestTo = (rows: readonly Ranked[]): Ranked | null => rows.filter((r) => r.rank > 0).reduce<Ranked | null>((m, r) => (!m || r.rank < m.rank || (r.rank === m.rank && r.fes > m.fes) ? r : m), null);
/** What each league would hold of `total` if every club had the same number. */
export function evenShare(total: number, clubs: ReadonlyMap<string, number>): Map<string, number> {
  const all = [...clubs.values()].reduce((a, b) => a + b, 0);
  return new Map([...clubs].map(([k, n]) => [k, all ? (total * n) / all : NaN]));
}

// ── clubs ───────────────────────────────────────────────────────────────

export interface Club {
  name: string;
  league: string;
  /** Its players on this list, best first. */
  rows: Ranked[];
  /** Their overall score and the seven, weighted by minutes; but finishing is the club's own (finish.ts withFinishing). */
  all: number;
  s: number[];
  /** What its finishing is made of. */
  fin?: Finishing | null;
  /** How many of its players are among the best (theBest). */
  best: number;
  /** Too few players here to say what the club is like: shown, and not placed. */
  thin: boolean;
}
/** Fewer than this many players on the list and a club's average is a player's, not a club's. */
export const enoughFor = (everyone: boolean) => (everyone ? 7 : 3);

export function clubsOf(board: readonly Ranked[], best: ReadonlySet<string>, need: number): Club[] {
  const m = new Map<string, Ranked[]>();
  for (const r of board) {
    if (movedClub(r.squad)) continue;
    const k = `${r.league}|${r.squad}`;
    const l = m.get(k);
    if (l) l.push(r); else m.set(k, [r]);
  }
  return [...m.values()].map((rows) => {
    const os = rows.flatMap((r) => (r.o ? [r.o] : []));
    const all = new Map(rows.map((r) => [r.key, r.all ?? NaN]));
    return {
      name: rows[0].squad, league: rows[0].league, rows,
      all: os.length ? byMinutes(os, (o) => all.get(o.key)) : avg(rows.map((r) => r.fes)),
      s: os.length ? [0, 1, 2, 3, 4, 5, 6].map((i) => byMinutes(os, (o) => o.s[i])) : [],
      best: rows.filter((r) => best.has(r.key)).length,
      thin: rows.length < need,
    };
  });
}
/** Where a club stands among those with enough players: 1 is the highest. 0 when it has too few itself. */
export function placeIn(clubs: readonly Club[], club: Club, get: (c: Club) => number): number {
  const v = get(club);
  if (club.thin || !Number.isFinite(v)) return 0;
  return clubs.filter((c) => !c.thin && get(c) > v).length + 1;
}

/** A club's own strength, from the chances: its expected goals less the other side's, a game, with its players on. */
export interface Strength { name: string; league: string; v: number }
export function strengths(rows: readonly OutRow[]): Strength[] {
  const m = new Map<string, OutRow[]>();
  for (const o of rows) {
    if (movedClub(o.squad)) continue;
    const k = `${o.league}|${o.squad}`;
    m.set(k, [...(m.get(k) ?? []), o]);
  }
  return [...m.values()].map((os) => ({ name: os[0].squad, league: os[0].league, v: byMinutes(os, (o) => o.c.xgd) })).filter((c) => Number.isFinite(c.v));
}

// ── how a league plays ──────────────────────────────────────────────────

export interface StyleMeasure {
  id: string; label: string; f: (v: number) => string; get: (o: OutRow) => number | null;
  /** How its two ends read in a sentence; "most" and "fewest" when it does not say. */
  ends?: [string, string];
  /** A club's own figure, where that is not its players' averaged by their minutes. */
  club?: (c: Club) => number;
}
/** What a club has on a measure. The one place it is worked out, so that a chart, its card and the club's page say the same. */
export const clubFigure = (c: Club, m: Pick<StyleMeasure, 'get' | 'club'>) => (m.club ? m.club(c) : byMinutes(c.rows.map((r) => r.o!), m.get));
export interface StyleRow {
  m: StyleMeasure;
  /** Each league's typical club, in the measure's own units. */
  v: Map<string, number>;
  /** The same, as steps from the average club; 1 = as far as clubs usually sit from each other. */
  z: Map<string, number>;
  mean: number;
  /** Wider apart than chance would put them. */
  real: boolean;
}

/** A repeatable shuffle, so the page says the same thing twice. */
function dice(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (v: readonly number[], g: readonly number[], groups: number) => {
  const s = new Array<number>(groups).fill(0);
  const n = new Array<number>(groups).fill(0);
  v.forEach((x, i) => { s[g[i]] += x; n[g[i]] += 1; });
  // the total is the same however they are dealt, so this alone orders the deals
  return s.reduce((t, x, i) => t + (n[i] ? (x * x) / n[i] : 0), 0);
};
/**
 * Do the leagues differ, or do 96 clubs dealt into five piles at random differ
 * as much? True when fewer than one deal in a hundred spreads them this far:
 * strict, because a page of measures asks the question many times over.
 */
export function realGap(v: readonly number[], league: readonly string[], deals = 500): boolean {
  const names = [...new Set(league)];
  if (names.length < 2 || v.length < names.length * 3) return false;
  const m = avg(v);
  const x = v.map((k) => k - m);
  const g = league.map((l) => names.indexOf(l));
  const seen = between(x, g, names.length);
  const roll = dice(20261222);
  let wider = 0;
  for (let d = 0; d < deals; d++) {
    for (let i = g.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [g[i], g[j]] = [g[j], g[i]];
    }
    if (between(x, g, names.length) >= seen - 1e-12) wider += 1;
  }
  return wider / deals < 0.01;
}

export function styleOf(clubs: readonly Club[], measures: readonly StyleMeasure[], leagues: readonly string[]): StyleRow[] {
  const kept = clubs.filter((c) => !c.thin);
  return measures.map((m) => {
    const cs = kept.map((c) => ({ name: c.name, league: c.league, v: clubFigure(c, m) })).filter((c) => Number.isFinite(c.v));
    const mean = avg(cs.map((c) => c.v));
    const sd = spreadOf(cs.map((c) => c.v)) || 1;
    const v = new Map(leagues.map((l) => [l, avg(cs.filter((c) => c.league === l).map((c) => c.v))]));
    return {
      m, v, mean, z: new Map([...v].map(([l, x]) => [l, (x - mean) / sd])),
      real: realGap(cs.map((c) => c.v), cs.map((c) => c.league)),
    };
  });
}
/** What a league is known for: the real differences it leads or trails in, widest first. */
export function knownFor(style: readonly StyleRow[], league: string, n = 2): string[] {
  return style.filter((r) => r.real).map((r) => {
    const z = r.z.get(league) ?? NaN;
    const all = finite([...r.z.values()]);
    const [hi, lo] = r.m.ends ?? ['most', 'fewest'];
    const end = z === Math.max(...all) ? hi : z === Math.min(...all) ? lo : '';
    return { text: `${end} ${r.m.label.charAt(0).toLowerCase()}${r.m.label.slice(1)}`, z, end };
  }).filter((r) => r.end && Math.abs(r.z) >= 0.3).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, n).map((r) => r.text);
}

// ── where its goals come from ───────────────────────────────────────────

export interface GoalFigures {
  matches: number; goals: number;
  goalsAMatch: number; shotsAMatch: number; xgAShot: number;
  /** Shares of the goals. NaN where the season's source does not say, or says it on too few shots. */
  pens: number; setPieces: number; headers: number; close: number; far: number;
}
const rowGoals = (a: LeagueAgg, by: string, names: readonly string[]) => {
  const rows = a.by.find((d) => d.id === by)?.rows.filter((r) => names.includes(r[0])) ?? [];
  // a kind with under 25 shots is folded into "Other" there, so a sum missing one would be short
  return rows.length === names.length ? rows.reduce((t, r) => t + r[2], 0) : NaN;
};
export function goalFigures(doc: ZoneDoc, league: string): GoalFigures | null {
  const a = doc.agg[league];
  if (!a?.matches || !a.all[1]) return null;
  const goals = a.all[1];
  // StatsBomb files corners and free kicks under the pattern of play, the others under the situation
  const sb = a.by.some((d) => d.id === 'pattern');
  const set = sb ? rowGoals(a, 'pattern', ['From a corner', 'From a free kick']) : rowGoals(a, 'situation', ['From a corner', 'Set piece', 'Direct free kick']);
  return {
    matches: a.matches, goals,
    goalsAMatch: goals / a.matches, shotsAMatch: a.all[0] / a.matches, xgAShot: a.all[2] / a.all[0],
    pens: a.penalties ? a.penalties[1] / goals : NaN,
    setPieces: set / goals, headers: a.headers[1] / goals,
    close: rowGoals(a, 'distance', ['Under 6 m', '6-12 m']) / goals, far: rowGoals(a, 'distance', ['18-25 m', '25 m and over']) / goals,
  };
}

/** Goals from a move: how many outfield players touch the ball in it. */
export interface Hands { goals: number; hands: number }
export function handsOf(rows: readonly OutRow[]): Map<string, Hands> {
  const m = new Map<string, { gm: number; ga: number; gs: number }>();
  for (const o of rows) {
    const t = m.get(o.league) ?? { gm: 0, ga: 0, gs: 0 };
    // built, assisted, scored: a player has one of the three for each goal they are in
    t.gm += o.c.gm || 0;
    t.ga += o.c.ga || 0;
    t.gs += o.c.gs || 0;
    m.set(o.league, t);
  }
  return new Map([...m].map(([k, t]) => [k, { goals: t.gs, hands: t.gs ? (t.gm + t.ga + t.gs) / t.gs : NaN }]));
}

// ── a club through the season ───────────────────────────────────────────

export interface ClubGame { day: string; date: number; opp: string; home: boolean; v: number; /** The average of this one and up to four before it. */ run: number }
/** Fewer of the club's players than this and a match is not drawn: it would be theirs, not the club's. */
export const ENOUGH_ON = 6;
export const RUN = 5;
/**
 * A club's matches: its players' match scores, weighted by their minutes. A
 * player's list holds every match of theirs, so one who arrived in the summer
 * window brings another club's with them: on each day the club was where most
 * of its players were, and the others' matches are left out.
 */
export function formOf(players: readonly number[], games: ReadonlyMap<number, Game[]>, by: string, when: (g: Game) => number): ClubGame[] {
  const days = new Map<string, Map<string, Game[]>>();
  for (const pid of players) for (const g of games.get(pid) ?? []) {
    const d = days.get(g.day) ?? new Map<string, Game[]>();
    d.set(g.opp, [...(d.get(g.opp) ?? []), g]);
    days.set(g.day, d);
  }
  const out: ClubGame[] = [];
  for (const [day, opps] of days) {
    const [opp, gs] = [...opps].sort((a, b) => b[1].length - a[1].length)[0];
    if (gs.length < ENOUGH_ON) continue;
    let s = 0;
    let t = 0;
    for (const g of gs) { const v = g.s[by]; if (Number.isFinite(v)) { s += v * g.mins; t += g.mins; } }
    if (t) out.push({ day, date: when(gs[0]), opp, home: gs[0].home, v: s / t, run: NaN });
  }
  out.sort((a, b) => a.date - b.date);
  out.forEach((g, i) => { g.run = avg(out.slice(Math.max(0, i - RUN + 1), i + 1).map((x) => x.v)); });
  return out;
}
/** How far a club has come: its last five matches against its first five. NaN before it has ten. */
export const moveOf = (g: readonly ClubGame[]) => (g.length < 2 * RUN ? NaN : avg(g.slice(-RUN).map((x) => x.v)) - avg(g.slice(0, RUN).map((x) => x.v)));

// ── in words ────────────────────────────────────────────────────────────

/** "the most of the five", "2nd of the five" (or "2nd widest"), "the fewest of the five". */
export function standing(v: ReadonlyMap<string, number>, league: string, words: { top: string; low: string; by?: string } = { top: 'the most', low: 'the fewest' }): string {
  const x = v.get(league) ?? NaN;
  const all = finite([...v.values()]);
  if (!Number.isFinite(x) || all.length < 2) return '';
  const n = all.filter((y) => y > x).length + 1;
  const of = `of the ${['', '', 'two', 'three', 'four', 'five'][all.length] ?? all.length}`;
  return n === 1 ? `${words.top} ${of}` : n === all.length ? `${words.low} ${of}` : `${ord(n)}${words.by ? ` ${words.by}` : ''} ${of}`;
}
