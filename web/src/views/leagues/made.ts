/**
 * What a club's number is made of, laid out for the picture of it
 * (spatial/core/blocks.ts, drawn by MadeOf.tsx). Most of them are averages:
 *
 * - A score is its players' scores counted by their minutes (figures.ts), so
 *   each player is a block as wide as their minutes, standing at their own
 *   score, in the order of their positions. Heights are counted from the usual
 *   club: the average of the clubs in the league, which is what the table's
 *   own tint is counted from.
 * - The xG difference is the average of its matches (ends.ts), so each match is
 *   a block, first to last, counted from an even one. So is its finishing: a
 *   match's goals, less what its chances were worth (finish.ts).
 *
 * It says what is named, too: whatever lifts the club the most and stands over
 * its own figure, and only where a name has room.
 */
import type { Ranked } from '../../model.ts';
import type { OutRow } from '../../out.ts';
import type { Block, Stage } from '../../spatial/core/blocks.ts';
import { seen } from '../../spatial/core/blocks.ts';
import type { End, Ends } from './ends.ts';
import type { Club } from './figures.ts';
import type { Struck } from './finish.ts';

/** One of the things averaged. */
export interface Piece {
  /** What it is called over its block. */
  says: string;
  /** Which group it stands in: a position, a month. In order. */
  group: number;
  v: number; weight: number;
  /** How many thin lines it is drawn with. */
  lines: number;
}
export interface Placed { x: number; y: number; on: boolean }
export interface Put<P extends Piece> {
  p: P;
  /** Which block is theirs. */
  i: number;
  /** What they add to the average over what a usual one would. */
  pull: number;
  /** What the average would be without them. */
  without: number;
  /** Where their block stands. */
  at: [number, number]; top: number;
}
export interface Laid<P extends Piece> {
  score: number; usual: number; pieces: Put<P>[];
  base: number; level: number; blocks: Block[];
  /** Under each group. */
  groups: Placed[];
  /** As many as the size names, always; one with nobody in it is not on. */
  names: (Placed & { who: P | null })[];
  /** Beside the two sheets, and never one over the other. */
  mine: Placed; others: Placed;
  /** The same, were the club's own figure another one. */
  levelAt: (v: number) => { level: number; mine: Placed; others: Placed };
  /** What lifts it the most. Null when nothing does, or there is nothing else. */
  best: Put<P> | null;
}
/** How big things are on a picture. */
export interface Size {
  stage: Stage;
  /** Room over the blocks for the names, and under them for the groups. */
  over: number; under: number;
  /** Pixels for one point of the figure, where there is room; and the heights every picture of this kind has room for. */
  point: number; from: number; to: number;
  gap: number; group: number;
  names: number;
  /** How wide a letter of a name is, and the figure after it. */
  letter: number; tail: number;
  /** A face stands over each name. */
  face: boolean;
}
export const stageOf = (w: number, h: number): Stage => ({ w, h, left: 20, right: w - 74, deep: 34 });
export const cardOf = (w: number, h: number): Size => ({ stage: stageOf(w, h), over: 66, under: 26, point: 31, from: 4.1, to: 7.9, gap: 3, group: 13, names: 3, letter: 6.1, tail: 26, face: true });
export const gamesCard = (w: number, h: number): Size => ({ ...cardOf(w, h), stage: { ...stageOf(w, h), deep: 16 }, over: 40, tail: 42, point: 40, from: -1.6, to: 2.2, group: 9, face: false });
/** On a club's own page. */
export const pageOf = (w: number): Size => (w < 700 ? { ...cardOf(w, 238), stage: { ...stageOf(w, 238), right: w - 90, deep: 24 }, point: 36, over: 74, letter: 6.8, tail: 30 } : { ...cardOf(w, 344), stage: { ...stageOf(w, 344), right: w - 98 }, point: 56, over: 80, under: 30, letter: 6.8, tail: 30, gap: 6, group: 26, names: 6 });

/** A face, and how far its foot is over the foot of the name. */
const FACE = { half: 15, from: 14, to: 46 };

/** Places that each group needs, for the longest list in the league: every club's picture has the same number of blocks. */
export const placesFor = (clubs: readonly (readonly { group: number }[])[], groups: number): number[] =>
  Array.from({ length: groups }, (_, g) => Math.max(0, ...clubs.map((c) => c.filter((p) => p.group === g).length)));

/** `list` is in the order it stands in, group by group. */
export function layOut<P extends Piece>(list: readonly P[], usual: number, size: Size, places: readonly number[], groupNames: readonly string[]): Laid<P> | null {
  if (!list.length || !Number.isFinite(usual)) return null;
  const s = size.stage;
  const all = list.reduce((t, p) => t + p.weight, 0);
  const sum = list.reduce((t, p) => t + p.weight * p.v, 0);
  const score = sum / all;

  // the same scale for every club, unless something is off it
  const hi = Math.max(size.to, ...list.map((p) => p.v));
  const lo = Math.min(size.from, usual - 0.3, ...list.map((p) => p.v));
  const point = Math.min(size.point, (s.h - size.over - size.under) / (hi - lo));
  const y = (v: number) => size.under + (v - lo) * point;

  const wide = s.right - s.left;
  const before = (i: number) => (!i ? 0 : list[i].group === list[i - 1].group ? size.gap : size.group);
  const rest = wide - list.reduce((t, _, i) => t + before(i), 0);
  const blocks: Block[] = [];
  const pieces: Put<P>[] = [];
  const mid: { x: number; on: boolean }[] = [];
  let [x, slab, i] = [s.left, s.left, 0];
  places.forEach((n, group) => {
    let from = NaN;
    for (let k = 0; k < n; k++) {
      const p = list[i]?.group === group ? list[i] : null;
      if (!p) { blocks.push({ slab: [slab, slab], at: [x, x], top: y(usual), lines: 1 }); continue; }
      x += before(i);
      if (Number.isNaN(from)) from = x;
      const part = p.weight / all;
      const put: Put<P> = { p, i: blocks.length, pull: part * (p.v - usual), without: (sum - p.weight * p.v) / (all - p.weight), at: [x, x + part * rest], top: y(p.v) };
      pieces.push(put);
      blocks.push({ slab: [slab, slab + part * wide], at: put.at, top: put.top, lines: p.lines });
      x = put.at[1];
      slab += part * wide;
      i += 1;
    }
    mid.push(Number.isNaN(from) ? { x, on: false } : { x: (from + x) / 2, on: true });
  });

  // the groups, pushed apart where their names would touch
  const half = (g: number) => (groupNames[g] ?? '').length * 2.75 + 3;
  let edge = 14;
  const groups = mid.map((m, g): Placed => {
    if (!m.on) return { ...m, y: s.h };
    const at = Math.max(m.x, edge + half(g));
    edge = at + half(g) + 4;
    return { x: at, y: s.h, on: true };
  });

  // the two heights are said at the right hand end of their sheets
  const back = -s.deep;
  const end = seen(s, s.right + 7, 0, -20)[0] + 9;
  const levelAt = (v: number) => {
    const [a, b] = [seen(s, 0, y(v), -20)[1], seen(s, 0, y(usual), -20)[1] + 5];
    const off = Math.max(0, 25 - (v >= usual ? b - a : a - b));
    return { level: y(v), mine: { x: end, y: a + (v >= usual ? -off : off), on: true }, others: { x: end, y: b, on: true } };
  };
  const { mine, others } = levelAt(score);
  const most = pieces.reduce((m, p) => (p.pull > m.pull ? p : m));

  return { score, usual, pieces, base: y(usual), level: y(score), levelAt, blocks, groups, mine, others, names: named(), best: most.pull > 0 && pieces.length > 1 ? most : null };

  function named(): Laid<P>['names'] {
    type Box = readonly [x0: number, x1: number, y0: number, y1: number];
    const boxes = (n: { x: number; y: number }, h: number): Box[] => [[n.x - h, n.x + h, n.y - 15, n.y], ...(size.face ? [[n.x - FACE.half, n.x + FACE.half, n.y - FACE.to, n.y - FACE.from] as const] : [])];
    const touch = (p: Box, q: Box, by = 0) => p[0] < q[1] + by && q[0] < p[1] + by && p[2] < q[3] && q[2] < p[3];
    const took: { who: P; x: number; y: number; h: number }[] = [];
    // what a block hides on the canvas: from its front left edge to its back right one, and all below its back
    const blockOf = (p: Put<P>) => ({ l: seen(s, p.at[0], 0)[0], r: seen(s, p.at[1], 0, back)[0], t: seen(s, 0, p.top, back)[1] });
    for (const p of [...pieces].sort((m, n) => n.pull - m.pull)) {
      if (took.length === size.names || p.p.v <= Math.max(usual, score)) break;
      const h = (p.p.says.length * size.letter + size.tail) / 2;
      const [own, top] = seen(s, (p.at[0] + p.at[1]) / 2, p.top, back);
      const at = { x: own, y: top - 5 };
      // beside a taller block, not over it
      for (const o of pieces) {
        const k = blockOf(o);
        if (o === p || k.t >= at.y - 3) continue;
        if (o.at[0] < p.at[0] && k.r > at.x - h && k.l < at.x) at.x = k.r + h + 2;
        else if (o.at[0] > p.at[0] && k.l < at.x + h) at.x = k.l - h - 2;
      }
      at.x = Math.max(at.x, h + 8);
      const now = boxes(at, h);
      const hidden = pieces.some((o) => { const k = blockOf(o); return o !== p && now.some((q) => q[0] < k.r - 1 && q[1] > k.l + 1 && q[3] > k.t + 3); });
      const onLevel = at.x + h > end - 3 && [mine.y, others.y].some((l) => at.y > l - 12 && at.y - 15 < l + 12);
      const onName = took.some((n) => boxes(n, n.h).some((q) => now.some((w) => touch(q, w, 4))));
      if (Math.abs(at.x - own) <= 34 && at.x + h < s.w - 4 && !hidden && !onLevel && !onName) took.push({ who: p.p, ...at, h });
    }
    took.sort((m, n) => m.x - n.x);
    return Array.from({ length: size.names }, (_, k) => (took[k] ? { who: took[k].who, x: took[k].x, y: took[k].y, on: true } : { who: null, x: s.w / 2, y: seen(s, 0, y(usual))[1], on: false }));
  }
}

// ── a score, and its players ────────────────────────────────────────────

/** One of the eight scores, as a player has it. */
export type OfPlayer = (r: Ranked) => number | null | undefined;
export interface Player extends Piece { r: Ranked; o: OutRow }
/** The name they go by: the last one, with whatever belongs to it. */
export function goesBy(name: string): string {
  const w = name.split(' ');
  let i = w.length - 1;
  while (i > 1 && /^(van|von|de|da|dos|di|del|der|den|el|al|le|la|ter|ten)$/i.test(w[i - 1])) i -= 1;
  return w.slice(i).join(' ');
}
/** By position, and the best first in each. Whoever has no figure is left out, as they are of the average. */
export const playersOf = (club: Club, get: OfPlayer): Player[] => club.rows.flatMap((r): Player[] => {
  const v = get(r);
  return r.o && typeof v === 'number' && Number.isFinite(v) && r.o.c.min > 0 ? [{ r, o: r.o, v, weight: r.o.c.min, lines: r.o.c.min / 90, group: r.o.role, says: goesBy(r.name) }] : [];
}).sort((a, b) => a.group - b.group || b.v - a.v);

// ── the xG difference, and its matches ──────────────────────────────────

export interface Played extends Piece { g: End }
const monthOf = (date: number) => { const d = new Date(date); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
/** The months a league has played in, first to last. */
export const monthsOf = (all: readonly Ends[]): number[] => [...new Set(all.flatMap((e) => e.games.map((g) => monthOf(g.date))))].sort((a, b) => a - b);
export const monthName = (m: number) => new Date(Date.UTC(Math.floor(m / 12), m % 12, 1)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
/** First to last. A match the feed has lost the chances of is left out, as it is of the average. */
export const playedOf = (e: Ends, months: readonly number[]): Played[] =>
  e.games.flatMap((g) => (Number.isFinite(g.xf) && Number.isFinite(g.xa) ? [{ g, v: g.xf - g.xa, weight: 1, lines: 1, group: months.indexOf(monthOf(g.date)), says: g.opp }] : []));
/** The same matches as its finishing has them: goals less what the chances were worth. */
export const struckOf = (games: readonly Struck[], months: readonly number[]): Piece[] =>
  games.map((g) => ({ v: g.g - g.x, weight: 1, lines: 1, group: months.indexOf(monthOf(g.date)), says: g.opp }));
