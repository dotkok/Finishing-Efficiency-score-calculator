/**
 * Two clubs of a league, side by side (Two.tsx): which two, what happened when
 * they met, who stands for each of them in every position, and where the
 * numbers go on the lines so that none sits on another.
 */
import type { Ranked } from '../../model.ts';
import type { End, Ends } from './ends.ts';
import type { Club } from './figures.ts';
import type { OfPlayer } from './made.ts';

/** `last`: the side that was changed last. The next club sent goes to the other. */
export interface Pair { of: readonly [string, string]; last: 0 | 1 }
/** The first two in the order given: the league's own table, where there is one. */
export const firstPair = (order: readonly string[], clubs: readonly Club[]): Pair | null => {
  const by = [...clubs].sort((a, b) => Number(a.thin) - Number(b.thin) || b.all - a.all).map((c) => c.name);
  const known = new Set(by);
  const names = [...new Set([...order.filter((n) => known.has(n)), ...by])];
  return names.length > 1 ? { of: [names[0], names[1]], last: 0 } : null;
};
/** A club sent from its row: the two on show are always the last two sent. */
export const sendTo = (p: Pair, club: string): Pair => {
  if (p.of.includes(club)) return p;
  const side = p.last === 0 ? 1 : 0;
  return putAt(p, side, club);
};
/** A club chosen for one side. The one already on the other side changes places with it. */
export const putAt = (p: Pair, side: 0 | 1, club: string): Pair => {
  const other = p.of[side ? 0 : 1] === club ? p.of[side] : p.of[side ? 0 : 1];
  return { of: side ? [other, club] : [club, other], last: side };
};

/** Every time they met, first to last, from the first club's side. */
export const metIn = (ends: readonly Ends[] | null, a: string, b: string): End[] => ends?.find((e) => e.name === a)?.games.filter((g) => g.opp === b && Number.isFinite(g.gf) && Number.isFinite(g.ga)) ?? [];

/** A club's players in one position, the best first by a score. Whoever has none (NaN) comes after, the best overall first. */
export function inRole(club: Club, role: number, get: OfPlayer): { r: Ranked; v: number }[] {
  const v = (r: Ranked) => get(r) ?? NaN;
  const has = (x: { v: number }) => Number(Number.isFinite(x.v));
  return club.rows.filter((r) => r.o?.role === role).map((r) => ({ r, v: v(r) }))
    .sort((a, b) => has(b) - has(a) || (has(a) && b.v - a.v) || (b.r.all ?? 0) - (a.r.all ?? 0) || b.r.o!.c.min - a.r.o!.c.min);
}

/** The same scale for every pair of a league: from its lowest score to its highest. */
export function spanOf(clubs: readonly Club[], two: readonly Club[]): [number, number] {
  const v = [...clubs.filter((c) => !c.thin), ...two].flatMap((c) => c.s).filter(Number.isFinite);
  return v.length ? [Math.min(...v), Math.max(...v)] : [0, 10];
}
/** Which of two sides leads, as the numbers are written: neither, when they read the same. */
export const ahead = (a: number, b: number): 0 | 1 | null => {
  const [x, y] = [a, b].map((v) => (Number.isFinite(v) ? Number(v.toFixed(1)) : -1));
  return x === y ? null : x > y ? 0 : 1;
};
