/**
 * What a club's score is made of, laid out for the picture of it
 * (spatial/core/blocks.ts, drawn by MadeOf.tsx). The score is its players'
 * scores counted by their minutes (figures.ts), so each player is a block as
 * wide as their minutes, standing at their own score, in the order of their
 * positions. Heights are counted from the usual club: the average of the clubs
 * in the league, which is what the table's own tint is counted from.
 *
 * It says who is named, too: at most three, who lift the club the most and
 * stand over its own score, and only where a name has room.
 */
import type { Ranked } from '../../model.ts';
import type { OutRow } from '../../out.ts';
import type { Block, Stage } from '../../spatial/core/blocks.ts';
import { seen } from '../../spatial/core/blocks.ts';
import type { Club } from './figures.ts';

/** One of the eight scores, as a player has it. */
export type OfPlayer = (r: Ranked) => number | null | undefined;
export interface Player { r: Ranked; o: OutRow; v: number; min: number; /** What they add to the club's score over what the usual club's would be there. */ pull: number; /** Where their block stands. */ at: [number, number] }
export interface Placed { x: number; y: number; on: boolean }
export interface Made {
  score: number; usual: number; players: Player[];
  base: number; level: number; blocks: Block[];
  /** Under each position's players. */
  roles: Placed[];
  /** NAMES of them, always; one with nobody in it is not on. */
  names: (Placed & { who: Player | null })[];
  /** Beside the two sheets, and never one over the other. */
  mine: Placed; others: Placed;
  /** Who lifts it the most, and what it would be without them. Null when nobody does, or nobody else is left. */
  best: { who: Player; without: number } | null;
}
export const NAMES = 3;
const GROUP = 13;
const GAP = 3;
/** Room over the blocks for a face and a name, and under them for the positions. */
const TOP = 66;
const FOOT = 26;
/** Pixels for one point of score, where there is room. */
const POINT = 31;
/** A face, and how far its foot is over the foot of the name. */
const FACE = { half: 15, from: 14, to: 46 };

export const stageOf = (w: number, h: number): Stage => ({ w, h, left: 20, right: w - 74, deep: 34 });
/** The name they go by: the last one, with whatever belongs to it. */
export function goesBy(name: string): string {
  const w = name.split(' ');
  let i = w.length - 1;
  while (i > 1 && /^(van|von|de|da|dos|di|del|der|den|el|al|le|la|ter|ten)$/i.test(w[i - 1])) i -= 1;
  return w.slice(i).join(' ');
}
/** Places for players that each position needs, for the longest list in the league: every club's picture has the same number of blocks. */
export const placesFor = (clubs: readonly Club[], roles: number): number[] =>
  Array.from({ length: roles }, (_, r) => Math.max(0, ...clubs.map((c) => c.rows.filter((p) => p.o?.role === r).length)));

export function madeOf(club: Club, get: OfPlayer, usual: number, s: Stage, places: readonly number[], roleNames: readonly string[]): Made | null {
  const players = club.rows.flatMap((r): Player[] => {
    const v = get(r);
    return r.o && typeof v === 'number' && Number.isFinite(v) && r.o.c.min > 0 ? [{ r, o: r.o, v, min: r.o.c.min, pull: 0, at: [0, 0] }] : [];
  }).sort((a, b) => a.o.role - b.o.role || b.v - a.v);
  if (!players.length || !Number.isFinite(usual)) return null;
  const all = players.reduce((t, p) => t + p.min, 0);
  const score = players.reduce((t, p) => t + p.min * p.v, 0) / all;

  // the same scale for every club, unless somebody is off it
  const hi = Math.max(7.9, ...players.map((p) => p.v));
  const lo = Math.min(4.1, usual - 0.3, ...players.map((p) => p.v));
  const point = Math.min(POINT, (s.h - TOP - FOOT) / (hi - lo));
  const y = (v: number) => FOOT + (v - lo) * point;

  const wide = s.right - s.left;
  const before = (i: number) => (!i ? 0 : players[i].o.role === players[i - 1].o.role ? GAP : GROUP);
  const rest = wide - players.reduce((t, _, i) => t + before(i), 0);
  const blocks: Block[] = [];
  const mid: { x: number; on: boolean }[] = [];
  let [x, slab, i] = [s.left, s.left, 0];
  places.forEach((n, role) => {
    let from = NaN;
    for (let k = 0; k < n; k++) {
      const p = players[i]?.o.role === role ? players[i] : null;
      if (!p) { blocks.push({ slab: [slab, slab], at: [x, x], top: y(usual), lines: 1 }); continue; }
      x += before(i);
      if (Number.isNaN(from)) from = x;
      const part = p.min / all;
      p.at = [x, x + part * rest];
      p.pull = part * (p.v - usual);
      blocks.push({ slab: [slab, slab + part * wide], at: p.at, top: y(p.v), lines: p.min / 90 });
      x = p.at[1];
      slab += part * wide;
      i += 1;
    }
    mid.push(Number.isNaN(from) ? { x, on: false } : { x: (from + x) / 2, on: true });
  });

  // the positions, pushed apart where their names would touch
  const half = (role: number) => (roleNames[role] ?? '').length * 2.75 + 3;
  let edge = 14;
  const roles = mid.map((m, role): Placed => {
    if (!m.on) return { ...m, y: s.h };
    const at = Math.max(m.x, edge + half(role));
    edge = at + half(role) + 4;
    return { x: at, y: s.h, on: true };
  });

  // the two heights are said at the right hand end of their sheets
  const back = -s.deep;
  const end = seen(s, s.right + 7, 0, -20)[0] + 9;
  const [a, b] = [seen(s, 0, y(score), -20)[1], seen(s, 0, y(usual), -20)[1] + 5];
  const off = Math.max(0, 25 - (score >= usual ? b - a : a - b));
  const mine: Placed = { x: end, y: a + (score >= usual ? -off : off), on: true };
  const others: Placed = { x: end, y: b, on: true };

  return { score, usual, players, base: y(usual), level: y(score), blocks, roles, mine, others, names: named(), best: bestOf() };

  function named(): Made['names'] {
    type Box = readonly [x0: number, x1: number, y0: number, y1: number];
    const boxes = (n: { x: number; y: number }, h: number): Box[] => [[n.x - h, n.x + h, n.y - 15, n.y], [n.x - FACE.half, n.x + FACE.half, n.y - FACE.to, n.y - FACE.from]];
    const touch = (p: Box, q: Box, by = 0) => p[0] < q[1] + by && q[0] < p[1] + by && p[2] < q[3] && q[2] < p[3];
    const took: { who: Player; x: number; y: number; h: number }[] = [];
    // what a block hides on the canvas: from its front left edge to its back right one, and all below its back
    const blockOf = (p: Player) => ({ l: seen(s, p.at[0], 0)[0], r: seen(s, p.at[1], 0, back)[0], t: seen(s, 0, y(p.v), back)[1] });
    for (const p of [...players].sort((m, n) => n.pull - m.pull)) {
      if (took.length === NAMES || p.v <= Math.max(usual, score)) break;
      const h = (goesBy(p.r.name).length * 6.1 + 26) / 2;
      const [own, top] = seen(s, (p.at[0] + p.at[1]) / 2, y(p.v), back);
      const at = { x: own, y: top - 5 };
      // beside a taller block, not over it
      for (const o of players) {
        const k = blockOf(o);
        if (o === p || k.t >= at.y - 3) continue;
        if (o.at[0] < p.at[0] && k.r > at.x - h && k.l < at.x) at.x = k.r + h + 2;
        else if (o.at[0] > p.at[0] && k.l < at.x + h) at.x = k.l - h - 2;
      }
      at.x = Math.max(at.x, h + 8);
      const mineNow = boxes(at, h);
      const hidden = players.some((o) => { const k = blockOf(o); return o !== p && mineNow.some((q) => q[0] < k.r - 1 && q[1] > k.l + 1 && q[3] > k.t + 3); });
      const onLevel = at.x + h > end - 3 && [mine.y, others.y].some((l) => at.y > l - 12 && at.y - 15 < l + 12);
      const onName = took.some((n) => boxes(n, n.h).some((q) => mineNow.some((w) => touch(q, w, 4))));
      if (Math.abs(at.x - own) <= 34 && !hidden && !onLevel && !onName) took.push({ who: p, ...at, h });
    }
    took.sort((m, n) => m.x - n.x);
    return Array.from({ length: NAMES }, (_, k) => (took[k] ? { who: took[k].who, x: took[k].x, y: took[k].y, on: true } : { who: null, x: s.w / 2, y: seen(s, 0, y(usual))[1], on: false }));
  }
  function bestOf(): Made['best'] {
    const who = players.reduce((m, p) => (p.pull > m.pull ? p : m));
    return who.pull > 0 && players.length > 1 ? { who, without: (score * all - who.min * who.v) / (all - who.min) } : null;
  }
}
