/**
 * Who is most like a player (Inchstone, 2026-12-22): the seven scores set side
 * by side, and how far apart the two are on each, on average. Nothing is
 * weighted, so it says how alike two players are and not how good: the board
 * already says that. A score one of them lacks (Finishing, with too few shots)
 * is left out for that pair.
 */
import type { Ranked } from './model.ts';

/** A pair needs this many scores in common to be compared at all. */
const ENOUGH = 5;
const SEVEN = [0, 1, 2, 3, 4, 5, 6];
type Scores = readonly (number | null | undefined)[];

/** b's score less a's on each of the seven, NaN where either has none. */
export const lessOn = (a: Scores, b: Scores): number[] => SEVEN.map((i) => (a[i] == null || b[i] == null ? NaN : b[i]! - a[i]!));
/** How far apart they are on a score, on average. */
export function apart(a: Scores, b: Scores): number {
  const d = lessOn(a, b).filter(Number.isFinite);
  return d.length < ENOUGH ? NaN : d.reduce((t, v) => t + Math.abs(v), 0) / d.length;
}

export interface Kin {
  r: Ranked; gap: number;
  /** Their score less the player’s on each of the seven. */
  less: number[];
  /** The scores they are closest and furthest apart on. */
  near: number; far: number;
  /** Where they stand, in points: as far from the middle as `gap`, and round it in order from the front. Which side is only their turn: standing them by who is like whom was tried, and said too little to be believed. */
  x: number; y: number;
}
export interface Around {
  kin: Kin[];
  /** Half of the position is this far apart from the player, or less. */
  half: number;
  /** The edge of the drawing, in points. The same for nearly everybody, so a bare slope means nobody is like them. */
  edge: number;
}

export function around(p: Ranked, field: readonly Ranked[], many = 10): Around | null {
  const all = field.filter((r) => r.key !== p.key).map((r) => ({ r, gap: apart(p.o!.s, r.o!.s) })).filter((q) => Number.isFinite(q.gap)).sort((a, b) => a.gap - b.gap);
  const ten = all.slice(0, many);
  if (ten.length < 3) return null;
  const kin = ten.map(({ r, gap }, k): Kin => {
    const less = lessOn(p.o!.s, r.o!.s);
    const by = SEVEN.filter((i) => Number.isFinite(less[i])).sort((a, b) => Math.abs(less[a]) - Math.abs(less[b]));
    const at = Math.PI / 2 + (k * 2 * Math.PI) / ten.length;
    return { r, gap, less, near: by[0], far: by[by.length - 1], x: gap * Math.cos(at), y: gap * Math.sin(at) };
  });
  return { kin, half: all[Math.floor((all.length - 1) / 2)].gap, edge: Math.max(2, ten[ten.length - 1].gap * 1.14) };
}

/** Round in the order that puts whoever is alike side by side, the most alike of all first. */
export function circle(gap: readonly (readonly number[])[]): number[] {
  const n = gap.length;
  const g = (a: number, b: number) => (Number.isFinite(gap[a][b]) ? gap[a][b] : 3);
  const way = [0];
  while (way.length < n) {
    const left = gap.map((_, i) => i).filter((i) => !way.includes(i));
    way.push(left.reduce((a, b) => (g(way[way.length - 1], b) < g(way[way.length - 1], a) ? b : a)));
  }
  // turn any stretch round that makes the whole way shorter
  for (let again = true; again;) {
    again = false;
    for (let i = 1; i < n - 1; i++) for (let j = i + 1; j < n; j++) {
      const [a, b, c, d] = [way[i - 1], way[i], way[j], way[(j + 1) % n]];
      if (g(a, c) + g(b, d) < g(a, b) + g(c, d) - 1e-9) { way.splice(i, j - i + 1, ...way.slice(i, j + 1).reverse()); again = true; }
    }
  }
  return way;
}
