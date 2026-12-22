/**
 * Inchstone (from 2026-12-12 the app itself; a working picture before): the scores for every part
 * of the pitch, within a position. data/2026/outfield.json holds one row a
 * player; a ranked player wears the same shape as a FES one (model.ts Ranked),
 * so every chart FES already has draws these scores too.
 */
import type { Ranked } from './model.ts';
import type { Measure } from './charts/measures.ts';
import { loadDataset, loadMeta, shotsFor } from './data.ts';

export type LensId = 'all' | 'ball' | 'duel' | 'pass' | 'crea' | 'drib' | 'chan' | 'fin';
export interface LensDef { id: LensId; name: string; col: string; i: number; what: string }
export const LENSES: LensDef[] = [
  { id: 'all', name: 'Overall', col: 'All', i: -1, what: 'every score, weighted for the position' },
  { id: 'ball', name: 'Ball-winning', col: 'Ball', i: 0, what: 'recoveries, tackles, interceptions, clearances and blocks' },
  { id: 'duel', name: 'Duels', col: 'Duel', i: 1, what: 'one against one, on the ground and in the air' },
  { id: 'pass', name: 'Passing', col: 'Pass', i: 2, what: 'passes completed, set against how hard they were' },
  { id: 'crea', name: 'Creating', col: 'Crea', i: 3, what: 'carries forward, passes for a shot and assists' },
  { id: 'drib', name: 'Dribbling', col: 'Drib', i: 4, what: 'beating a player and keeping the ball' },
  { id: 'chan', name: 'Chances', col: 'Chan', i: 5, what: 'getting into good places to score, penalties left out' },
  { id: 'fin', name: 'Finishing', col: 'Fin', i: 6, what: 'FES: goals against the chances' },
];
export const lensOf = (id: LensId) => LENSES.find((l) => l.id === id)!;
/** The seven scores, in pitch order from their own goal out. */
export const SKILLS = LENSES.filter((l) => l.i >= 0);
export const PART_NAMES: string[][] = [
  ['Recoveries', 'Tackles', 'Interceptions', 'Clearances', 'Blocks'],
  ['Share of tackles won', 'Dribblers stopped', 'Share of headers won', 'Headers won a game'],
  ['Passes completed v expected', 'Accuracy in opponent’s half', 'Long passes completed', 'Crosses completed', 'Passes in opponent’s half'],
  ['Carries forward', 'Passes for a shot', 'Expected assists', 'Assists'],
  ['Dribbles won', 'Share of dribbles won', 'Dribbles tried', 'Keeping the ball'],
  ['Expected goals', 'Shots', 'Clear chances'],
  ['Finishing efficiency'],
  ['Team effect'],
];
export const PART_W: number[][] = [
  [0.3, 0.25, 0.25, 0.1, 0.1], [0.35, 0.3, 0.1, 0.25], [0.35, 0.2, 0.2, 0.1, 0.15], [0.35, 0.25, 0.25, 0.15], [0.4, 0.2, 0.15, 0.25], [0.6, 0.2, 0.2], [1], [1],
];

export interface Role { id: string; name: string; many: string; one: string; w: number[] }
export interface OutRow {
  key: string; pid: number; name: string; squad: string; league: string; role: number;
  /** The feed's own position for them (AM, RW, CB …); '' where it only says midfielder, defender or forward. */
  tag: string; also: string[]; guess: boolean;
  /** Ball-winning, duels, passing, creating, dribbling, chances, finishing, team. */
  s: (number | null)[];
  p: (number | null)[][];
  c: Record<string, number>;
}
export interface OutData { roles: Role[]; rows: OutRow[]; byKey: Map<string, OutRow>; byPid: Map<number, OutRow> }

/** Every position at once (Filters.role): where the app starts, so a search finds anyone (2026-12-16). */
export const ALL = -1;
/** A position in two letters, for a place on a board that mixes them. */
export const SHORT = ['CB', 'FB', 'MF', 'FW'];
const mixed = new WeakMap<OutData, Role>();
/**
 * A position's words and weights. Every position at once has words of its own
 * and, for weights, the four averaged: a place to start a mix from, and never
 * what anyone is scored on.
 */
export function roleOf(d: Pick<OutData, 'roles'>, role: number): Role {
  if (role !== ALL) return d.roles[role];
  let r = mixed.get(d as OutData);
  if (!r) {
    const n = d.roles.length;
    r = { id: 'ALL', name: 'Every position', many: 'players', one: 'A player’s', w: d.roles[0].w.map((_, i) => d.roles.reduce((t, x) => t + x.w[i], 0) / n) };
    mixed.set(d as OutData, r);
  }
  return r;
}

const STORED = './data/2026/';
/**
 * The scores come from wherever the season itself came from: the site's live
 * copy when it is the newer one, else the copy built into the app. A live copy
 * without them (the site did not serve them before Inchstone replaced FES)
 * falls back to the stored one.
 */
export const get = <T,>(f: string): Promise<T> => loadMeta('2026').then((m) => m.base ?? STORED, () => STORED).then(async (base) => {
  for (const b of base === STORED ? [STORED] : [base, STORED]) {
    const r = await fetch(`${b}${f}`).catch(() => null);
    if (r?.ok) return r.json() as Promise<T>;
    if (b === STORED) throw new Error(`${f}: HTTP ${r?.status ?? 'no reply'}`);
  }
  throw new Error(`${f}: not found`);
});

const readRows = (head: any, recs: any[]): OutRow[] => recs.map((r) => {
  const [name, squad, league] = (r.k as string).split('|');
  const c: Record<string, number> = {};
  head.cols.forEach((k: string, i: number) => { c[k] = r.c[i] ?? NaN; });
  return { key: r.k, pid: r.i, name, squad, league, role: r.r, tag: r.tag, also: r.also, guess: !!r.g, s: r.s, p: r.p, c };
});
let outP: Promise<OutData> | null = null;
export function loadOut(): Promise<OutData> {
  outP ??= get<any[]>('outfield.json').then(([head, ...recs]) => {
    const rows = readRows(head, recs);
    return { roles: head.roles, rows, byKey: new Map(rows.map((r) => [r.key, r])), byPid: new Map(rows.map((r) => [r.pid, r])) };
  });
  return outP;
}

/** Everyone who has played, but under 450 minutes: the same numbers, worked out against the ranked, who do not move for them. */
export interface Few { rows: OutRow[]; byKey: Map<string, OutRow>; byPid: Map<number, OutRow> }
let fewP: Promise<Few> | null = null;
/** About 120 KB on the wire, so only when someone asks to see them. */
export function loadFew(out: OutData): Promise<Few> {
  fewP ??= get<any[]>('few.json').then(([head, ...recs]) => {
    // the two files can come from different days: whoever has since been ranked is ranked
    const rows = readRows(head, recs).filter((r) => !out.byPid.has(r.pid));
    return { rows, byKey: new Map(rows.map((r) => [r.key, r])), byPid: new Map(rows.map((r) => [r.pid, r])) };
  });
  fewP.catch(() => { fewP = null; });   // let a later look try again
  return fewP;
}

/** One match: [MM-DD, opponent, home, minutes, x, y, overall, ball, duel, pass, crea, drib, chances, goals, assists]. */
export interface Game { day: string; opp: string; home: boolean; mins: number; x: number | null; y: number | null; s: Record<string, number>; g: number; a: number }
/** A match keeps its month and day; a season runs from July. */
export const dateOf = (g: Game) => Date.parse(`${Number(g.day.slice(0, 2)) < 7 ? 2027 : 2026}-${g.day}T00:00:00Z`);
export const dayOf = (g: Game) => new Date(dateOf(g)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** One league match, both sides of it: expected goals, shots and goals. The first two are NaN when the feed has lost the shots. */
export interface Meeting { day: string; date: number; home: string; away: string; h: { xg: number; n: number; g: number }; a: { xg: number; n: number; g: number } }
let matchesP: Promise<any[]> | null = null;
const matches = () => {
  matchesP ??= get<any[]>('matches.json');
  matchesP.catch(() => { matchesP = null; });
  return matchesP;
};
/** Every league match once, oldest first; null in a copy from before 2026-12-22, which holds players' matches alone. */
export const loadMeetings = (): Promise<Meeting[] | null> => matches().then(([head]) => (head.games ? (head.games as any[]).map((g) => ({
  day: g[0], date: dateOf({ day: g[0] } as Game), home: head.opps[g[1]], away: head.opps[g[2]],
  h: { xg: g[3] ?? NaN, n: g[4] ?? NaN, g: g[5] ?? NaN }, a: { xg: g[6] ?? NaN, n: g[7] ?? NaN, g: g[8] ?? NaN },
})) : null));
let gamesP: Promise<Map<number, Game[]>> | null = null;
export function loadGames(): Promise<Map<number, Game[]>> {
  gamesP ??= matches().then(([head, ...recs]) => new Map(recs.map((r) => [r.i as number, (r.m as any[]).map((m) => ({
    day: m[0], opp: head.opps[m[1]], home: !!m[2], mins: m[3], x: m[4], y: m[5],
    s: { all: m[6] / 10, ball: m[7] / 10, duel: m[8] / 10, pass: m[9] / 10, crea: m[10] / 10, drib: m[11] / 10, chan: m[12] / 10 }, g: m[13], a: m[14],
  }))])));
  gamesP.catch(() => { gamesP = null; });   // let a later look try again
  return gamesP;
}

/** A touch in a goal: [player, name, x, y, what, to x, to y]; x runs to the goal, y is high on the left. */
export type Touch = [number, string, number, number, string, number?, number?];
export interface Goal {
  d: string; t: string; o: string; m: number; s: number; a: number | null; e: Touch[];
  /** Only the last touch is here: a goal whose move is not in today's copy, or a penalty. */
  only?: 'shot' | 'pen';
}
export interface Goals {
  total: number;
  /** Over every goal: players with a part in one (once a goal), and those who got neither the goal nor the assist. A copy from before 2026-12-15 has neither count. */
  hands?: number;
  unseen?: number;
  /** Everyone with a file of moves; null in a copy from before 2026-12-15, when the leading players' moves came in one file. */
  who: Set<number> | null;
  /** The moves About plays (in that older copy, the leading players'). */
  some: Goal[];
}
let goalsP: Promise<Goals> | null = null;
export function loadGoals(): Promise<Goals> {
  goalsP ??= get<any[]>('goals.json').then(([h, ...some]) => ({ total: h.total, hands: h.hands, unseen: h.unseen, who: h.who ? new Set<number>(h.who) : null, some: some as Goal[] }));
  // a failure is not kept: one slow reply used to leave the page without goals until it was reloaded
  goalsP.catch(() => { goalsP = null; });
  return goalsP;
}
const movesP = new Map<number, Promise<Goal[]>>();
/**
 * Every move to a goal that this player touched the ball in, oldest first: a
 * file of their own, fetched when they are chosen, as their shots are.
 */
export function loadMoves(pid: number): Promise<Goal[]> {
  let p = movesP.get(pid);
  if (!p) {
    p = loadGoals().then(async (d) => {
      const some = d.some.filter((g) => g.e.some((t) => t[0] === pid));
      if (d.who && !d.who.has(pid)) return some;
      // an older copy has no such files, but the one built into the app does: the two together miss least
      const own = await get<Goal[]>(`goals/${pid}.json`).catch((e) => { if (d.who) throw e; return [] as Goal[]; });
      return [...own, ...some.filter((g) => !own.some((o) => sameGoal(o, g)))];
    });
    movesP.set(pid, p);
    p.catch(() => { movesP.delete(pid); });   // let a later look try again
  }
  return p;
}

/** Anyone whose goals can be asked for: the players Inchstone scores, and everyone else in the five leagues. */
export interface Person {
  key: string; pid: number; name: string; squad: string; league: string;
  /** Their scores; null for a goalkeeper, or with too few minutes. */
  row: OutRow | null;
  keeper: boolean;
  /** Goals they have scored, penalties included. */
  goals: number;
}
export const personOf = (r: OutRow): Person => ({ key: r.key, pid: r.pid, name: r.name, squad: r.squad, league: r.league, row: r, keeper: false, goals: Math.max(r.c.gs || 0, r.c.gls || 0) });
let othersP: Promise<Person[]> | null = null;
/** Everyone in the season who has no scores: the season's FES table names them (about 85 KB, so only when someone looks). */
export function loadOthers(out: OutData): Promise<Person[]> {
  othersP ??= loadDataset('2026').then((d) => {
    const seen = new Map<number, Person & { min: number }>();
    for (const r of d.players) {
      const pid = Number(/^bz(\d+)-/.exec(r._us_id)?.[1]);
      const was = seen.get(pid);
      // someone who moved mid-season has two rows: the longer stay names them
      if (!pid || out.byPid.has(pid) || (was && was.min >= r.Time)) continue;
      seen.set(pid, { key: `${r.Player}|${r.Squad}|${r.League}`, pid, name: r.Player, squad: r.Squad, league: r.League, row: null, keeper: r.Pos === 'GK', goals: r.Gls || 0, min: r.Time });
    }
    // the ones most likely meant first: by goals, then by time on the pitch
    return [...seen.values()].sort((x, y) => y.goals - x.goals || y.min - x.min);
  });
  othersP.catch(() => { othersP = null; });
  return othersP;
}

/** A player's shots this season, from the file the Finishing page reads; null if they have had none. */
export const loadShots = (p: Pick<Person, 'pid' | 'league'>) => loadMeta('2026').then((meta) => shotsFor(meta, { _us_id: `bz${p.pid}-${p.league.toLowerCase().replace(/ /g, '_')}`, League: p.league }));

/**
 * A player's own goals, from their shot file: where each was struck, with
 * nothing of the move before it. It is what is drawn for a penalty, which has
 * no move, and for a goal whose move is not in today's copy.
 */
export async function loadStruck(p: Person): Promise<Goal[]> {
  // someone who has never had a shot has no file, and that is not a failure
  if (!p.goals) return [];
  const [shots, games] = await Promise.all([loadShots(p), loadGames().catch(() => null)]);
  const days = new Map((games?.get(p.pid) ?? []).map((g) => [g.day, g.opp]));
  const last = p.name.split(' ').slice(1).join(' ') || p.name;
  return (shots ?? []).filter((s) => s.outcome === 'goal').map((s) => ({
    d: s.date.slice(0, 10), t: p.squad, o: days.get(s.date.slice(5, 10)) ?? '', m: s.minute, s: p.pid, a: null,
    e: [[p.pid, last, s.x * 100, s.y * 100, 'goal'] as Touch], only: s.situation === 'Penalty' ? 'pen' as const : 'shot' as const,
  }));
}
/** The same goal, told from the two files: the same player and day, and the same minute or the same spot. */
export const sameGoal = (a: Goal, b: Goal) => {
  if (a.s !== b.s || a.d !== b.d) return false;
  const [p, q] = [a.e[a.e.length - 1], b.e[b.e.length - 1]];
  return Math.abs(a.m - b.m) <= 1 || Math.hypot(p[2] - q[2], p[3] - q[3]) < 1;
};

// ── the overall score ───────────────────────────────────────────────────

export const plain = (o: OutRow, w: readonly number[]) => {
  let s = 0;
  let t = 0;
  // a score with too little behind it counts as average: leaving it out would
  // hand its weight to the rest, and lift whoever has not been tested yet
  o.s.forEach((v, i) => {
    if (!w[i]) return;
    s += (v ?? 5) * w[i];
    t += w[i];
  });
  return t ? s / t : 5;
};
/** What a position's players are measured against: their average, and how far they spread. */
const scaleOf = (v: readonly number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  return { m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length)) || 1 };
};
const onScale = (v: number, { m, sd }: { m: number; sd: number }) => Math.max(0, Math.min(10, 5 + 1.4 * (v - m) / sd));
/** Everyone in a position on one 0-10 scale: 5 is the position's average. */
export function overall(rows: readonly OutRow[], w: readonly number[]): Map<string, number> {
  const v = rows.map((r) => plain(r, w));
  const s = scaleOf(v);
  return new Map(rows.map((r, i) => [r.key, onScale(v[i], s)]));
}

const toRanked = (o: OutRow, v: number, name: string): Ranked => ({
  key: o.key, name: o.name, squad: o.squad, league: o.league, rank: 0, fes: v, pct: 0, sn: name, o,
  comps: { WGP: NaN, SSQ: NaN, CE: NaN, BCC: NaN },
});

export interface OutFilters { role: number; by: LensId; leagues: string[]; mins: number }
const cache = new WeakMap<OutData, Map<number, Map<string, number>>>();
/** The position's overall scores, on its own weights. */
export function overalls(d: OutData, role: number) {
  let m = cache.get(d);
  if (!m) cache.set(d, (m = new Map()));
  let r = m.get(role);
  if (!r) m.set(role, (r = overall(d.rows.filter((x) => x.role === role), d.roles[role].w)));
  return r;
}

const inOrder = (a: Ranked, b: Ranked) => b.fes - a.fes || (b.all ?? 0) - (a.all ?? 0);
/**
 * A position's players in order, by one score. Filters choose who is shown; nobody is re-scored.
 * Every position at once is the four boards laid into one: each player keeps
 * the score, the place and the percentile they have among their own kind.
 */
export function rankOut(d: OutData, f: OutFilters): Ranked[] {
  if (f.role === ALL) {
    const out = d.roles.flatMap((_, role) => rankOut(d, { ...f, role }));
    for (const r of out) r.mix = SHORT[r.o!.role];
    return out.sort(inOrder);
  }
  const all = overalls(d, f.role);
  const l = lensOf(f.by);
  const rows = d.rows.filter((o) => o.role === f.role && o.c.min >= f.mins && (!f.leagues.length || f.leagues.includes(o.league)));
  const out: Ranked[] = [];
  for (const o of rows) {
    // ranked by Finishing, this is FES itself: the same number, in the same order
    const v = l.id === 'all' ? all.get(o.key)! : l.id === 'fin' ? o.c.fes : o.s[l.i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    const r = toRanked(o, v, l.id === 'fin' ? 'FES' : l.name);
    r.all = all.get(o.key)!;
    out.push(r);
  }
  return placed(out.sort(inOrder));
}
/** Each one's place and percentile among their own position, in the order they come. */
export function placed(rows: Ranked[]): Ranked[] {
  const n = new Map<number, number>();
  const at = new Map<number, number>();
  for (const r of rows) n.set(r.o!.role, (n.get(r.o!.role) ?? 0) + 1);
  for (const r of rows) {
    const i = at.get(r.o!.role) ?? 0;
    at.set(r.o!.role, i + 1);
    r.rank = i + 1;
    r.of = n.get(r.o!.role)!;
    r.pct = r.of > 1 ? 100 * (1 - i / (r.of - 1)) : 100;
  }
  return rows;
}

/**
 * A position's players with too few minutes to rank, the most played first.
 * Each is read off the ranked players' own scale, so nobody's score, place or
 * average changes because they are shown.
 */
export function listFew(d: OutData, few: Few, f: OutFilters): Ranked[] {
  if (f.role === ALL) return d.roles.flatMap((_, role) => listFew(d, few, { ...f, role })).sort((a, b) => b.o!.c.min - a.o!.c.min);
  const l = lensOf(f.by);
  const { w } = d.roles[f.role];
  const s = scaleOf(d.rows.filter((r) => r.role === f.role).map((r) => plain(r, w)));
  return few.rows.filter((o) => o.role === f.role && (!f.leagues.length || f.leagues.includes(o.league))).map((o) => {
    const all = onScale(plain(o, w), s);
    const v = l.id === 'all' ? all : l.id === 'fin' ? o.c.fes : o.s[l.i];
    return { ...toRanked(o, v ?? NaN, l.id === 'fin' ? 'FES' : l.name), all, few: true };
  }).sort((a, b) => b.o!.c.min - a.o!.c.min);
}

/**
 * A scored player the filters leave out, asked for by name (a link, or the
 * Finishing score of someone with too few shots): their numbers, and no place.
 */
export function unplaced(d: OutData, o: OutRow, by: LensId): Ranked {
  const l = lensOf(by);
  const all = overalls(d, o.role).get(o.key)!;
  const v = l.id === 'all' ? all : l.id === 'fin' ? o.c.fes : o.s[l.i];
  return { ...toRanked(o, v ?? NaN, l.id === 'fin' ? 'FES' : l.name), all, off: true };
}

// ── the measures a chart can be drawn from ──────────────────────────────

const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const n2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const int = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-GB') : '—');
const pct = (v: number) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '—');
const sgn = (v: number) => (!Number.isFinite(v) ? '—' : Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`);
const tick = (v: number) => String(Math.round(v * 1000) / 1000);
const tickP = (v: number) => `${Math.round(v * 100)}%`;
const st = (id: string, label: string, short: string, f: (v: number) => string, ax = tick, get?: (c: Record<string, number>) => number): Measure => ({
  id, label, short, f, ax, totals: false, get: (r) => (r.o ? (get ? get(r.o.c) : r.o.c[id]) : NaN),
});
const G: Record<Exclude<LensId, 'all'>, Measure[]> = {
  ball: [
    st('ff', 'Tackles and interceptions a game', 'Tackles + interceptions', n1), st('ll', 'Clearances and blocks a game', 'Clearances + blocks', n1),
    st('ffa', 'Tackles and interceptions, sharing the ball evenly', 'Tackles + interceptions, adjusted', n1), st('lla', 'Clearances and blocks, sharing the ball evenly', 'Clearances + blocks, adjusted', n1),
    st('rec', 'Recoveries a game', 'Recoveries', n1), st('tkl', 'Tackles a game', 'Tackles', n1), st('int', 'Interceptions a game', 'Interceptions', n1),
    st('clr', 'Clearances a game', 'Clearances', n1), st('blk', 'Blocks a game', 'Blocks', n1), st('poss', 'The team’s share of the ball', 'Team possession', (v) => `${Math.round(v)}%`),
  ],
  duel: [
    st('gt', 'Ground duels', 'Ground duels', int), st('gw', 'Ground duels won', 'Ground duels won', pct, tickP), st('at', 'Headers challenged for', 'Headers', int),
    st('aw', 'Headers won', 'Headers won', pct, tickP), st('net', 'Dribblers stopped a game, less those who got past', 'Dribblers stopped, net', sgn), st('aw90', 'Headers won a game', 'Headers won a game', n1),
  ],
  pass: [
    st('exp', 'Passes expected to be completed', 'Expected', pct, tickP), st('cmp', 'Passes completed', 'Completed', pct, tickP), st('pax', 'Passes above expected a game', 'Passes above expected', sgn),
    st('pp', 'Passes a game', 'Passes', n1), st('opph', 'Passes completed in the opponent’s half, a game', 'In the opponent’s half', n1), st('oppp', 'Passes completed in the opponent’s half, share', 'Opponent’s half, share', pct, tickP),
    st('lng', 'Long passes completed a game', 'Long passes', n1), st('crs', 'Crosses completed a game', 'Crosses', n2),
  ],
  crea: [
    st('xa', 'Expected assists (xA)', 'xA', n1), st('a', 'Assists', 'Assists', int), st('owed', 'Assists − xA', 'Assists − xA', sgn, tick, (c) => c.a - c.xa),
    st('xa90', 'xA a game', 'xA a game', n2), st('kp', 'Passes for a shot a game', 'Passes for a shot', n1), st('pc', 'Carries forward a game', 'Carries forward', n1),
    st('cd', 'Metres carried forward a game', 'Metres carried', int), st('goals', 'Goals built, assisted or scored', 'Goals involved in', int, tick, (c) => c.gm + c.ga + c.gs),
  ],
  drib: [
    st('dt90', 'Dribbles tried a game', 'Dribbles tried', n1), st('dw', 'Dribbles won', 'Dribbles won', pct, tickP), st('dt', 'Dribbles tried', 'Dribbles tried', int),
    st('dw90', 'Dribbles won a game', 'Dribbles won a game', n1), { ...st('lost', 'Balls lost per 100 touches', 'Balls lost per 100', n1), low: true },
  ],
  chan: [
    st('npx90', 'Expected goals a game, no penalties', 'xG a game', n2), st('nsh90', 'Shots a game, no penalties', 'Shots a game', n1), st('xps', 'How good the average shot is (xG a shot)', 'xG a shot', n2),
    st('npx', 'Expected goals, no penalties', 'xG, no penalties', n1), st('nsh', 'Shots, no penalties', 'Shots, no penalties', int), st('big', 'Clear chances (xG of 0.35 or more)', 'Clear chances', int),
  ],
  fin: [
    st('fes', 'Finishing efficiency (FES)', 'FES', n2), st('gls', 'Goals', 'Goals', int), st('xg', 'Expected goals (xG)', 'xG', n1), st('gmx', 'Goals − xG', 'Goals − xG', sgn), st('sh', 'Shots', 'Shots', int),
  ],
};
const score = (l: LensDef): Measure => ({
  id: `s-${l.id}`, label: `${l.name} score`, short: l.name, f: n1, ax: tick, totals: false, dom: [0, 10],
  get: (r) => (r.o ? (l.id === 'all' ? r.all ?? NaN : r.o.s[l.i] ?? NaN) : NaN),
});
const mean = (r: Ranked, ix: number[]) => {
  const v = ix.map((i) => r.o?.s[i]).filter((x): x is number => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
};
const SCORES: Measure[] = [
  ...LENSES.map(score),
  { id: 'off', label: 'Without the ball', short: 'Without the ball', f: n1, ax: tick, totals: false, dom: [0, 10], get: (r) => mean(r, [0, 1]) },
  { id: 'on', label: 'With the ball', short: 'With the ball', f: n1, ax: tick, totals: false, dom: [0, 10], get: (r) => mean(r, [2, 3, 4]) },
];
const MORE: Measure[] = [
  st('min', 'Minutes played', 'Minutes', int, (v) => v.toLocaleString('en-GB')),
  st('ax', 'How far up the pitch', 'How far forward', (v) => `${Math.round(v)} of 100`),
  st('xgd', 'Team’s xG difference with them on', 'xG difference', (v) => (Number.isFinite(v) ? `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}` : '—')),
];

/** One score as the charts see it: its name, its numbers, and where "Draw your own" starts. */
export interface Lens {
  id: LensId; name: string; dp: number;
  groups: { name: string; ms: Measure[] }[];
  measures: Measure[];
  base: { x: string; y: string; z: string; c: 'top' | 'fes'; l: 'med' | 'trend' | 'none' };
  asks: { q: string; x: string; y: string; l?: 'med' | 'trend' | 'none' }[];
}
const BASE: Record<LensId, [string, string]> = {
  all: ['s-ball', 's-crea'], ball: ['ff', 'll'], duel: ['gt', 'gw'], pass: ['exp', 'cmp'], crea: ['xa', 'a'], drib: ['dt90', 'dw'], chan: ['nsh90', 'xps'], fin: ['xg', 'gls'],
};
const ASKS: Record<LensId, { q: string; x: string; y: string; l?: 'med' | 'trend' | 'none' }[]> = {
  all: [{ q: 'Win it, then use it?', x: 's-ball', y: 's-crea' }, { q: 'Strong at both ends?', x: 'off', y: 'on' }, { q: 'Does playing further up help?', x: 'ax', y: 's-all', l: 'trend' }, { q: 'Does the team do better with them?', x: 's-all', y: 'xgd', l: 'trend' }],
  ball: [{ q: 'Front foot, or last line?', x: 'ff', y: 'll' }, { q: 'Busy because the team never has the ball?', x: 'poss', y: 'rec', l: 'trend' }, { q: 'Tackle it, or read it?', x: 'tkl', y: 'int' }],
  duel: [{ q: 'More duels, more won?', x: 'gt', y: 'gw', l: 'trend' }, { q: 'On the ground, or in the air?', x: 'gw', y: 'aw' }, { q: 'Do they win headers often?', x: 'at', y: 'aw' }],
  pass: [{ q: 'More than expected?', x: 'exp', y: 'cmp', l: 'trend' }, { q: 'Safe, or forward?', x: 'cmp', y: 'opph' }, { q: 'Long passes, or crosses?', x: 'lng', y: 'crs' }],
  crea: [{ q: 'Owed an assist?', x: 'xa', y: 'a', l: 'none' }, { q: 'Carry it, or pass it?', x: 'cd', y: 'kp' }, { q: 'Who is in the goals?', x: 'xa90', y: 'goals', l: 'trend' }],
  drib: [{ q: 'Worth the risk?', x: 'dt90', y: 'dw' }, { q: 'Does trying cost the ball?', x: 'dt90', y: 'lost', l: 'trend' }, { q: 'Dribble it, or create with it?', x: 's-drib', y: 's-crea' }],
  chan: [{ q: 'Many, or good ones?', x: 'nsh90', y: 'xps' }, { q: 'Who gets them, and who takes them?', x: 's-chan', y: 's-fin' }, { q: 'Does playing further up help?', x: 'ax', y: 'npx90', l: 'trend' }],
  fin: [{ q: 'Many shots, or good ones?', x: 'sh', y: 'xg', l: 'trend' }, { q: 'Who beats their chances?', x: 'xg', y: 'gls', l: 'none' }],
};
const made = new Map<LensId, Lens>();
export function lens(id: LensId): Lens {
  let l = made.get(id);
  if (!l) {
    const own = id === 'all' ? [] : G[id];
    const rest = (Object.keys(G) as Exclude<LensId, 'all'>[]).filter((k) => k !== id);
    const sc = [score(lensOf(id)), ...SCORES.filter((m) => m.id !== `s-${id}`)];
    const groups = [
      ...(own.length ? [{ name: lensOf(id).name, ms: own }] : []),
      { name: 'The scores', ms: sc },
      ...rest.map((k) => ({ name: lensOf(k).name, ms: G[k] })),
      { name: 'The season', ms: MORE },
    ];
    const [x, y] = BASE[id];
    l = { id, name: lensOf(id).name, dp: id === 'fin' ? 2 : 1, groups, measures: groups.flatMap((g) => g.ms), base: { x, y, z: 'none', c: 'top', l: 'med' }, asks: ASKS[id] };
    made.set(id, l);
  }
  return l;
}
export const outMeasure = (id: string): Measure => [...SCORES, ...Object.values(G).flat(), ...MORE].find((m) => m.id === id)!;
export const ownMeasures = (id: LensId): Measure[] => (id === 'all' ? SKILLS.map(score) : G[id]);
