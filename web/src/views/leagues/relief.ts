/**
 * A player's season as a hill on the club's pitch (Team.tsx draws it, with the
 * pieces of charts/stand): the field of the player page's own map, made from
 * one average place a match, so the two always agree.
 */
import type { Spot } from '../../charts/heat.ts';
import { peakOf, PITCH, playedAt, spreadOf } from '../../charts/heat.ts';
import { fieldOf, PLAN } from '../../charts/stand/hill.ts';

/** Along, across (the feed's 0 to 100) and the minutes played there: one a match. */
export type Were = readonly [along: number, across: number, mins: number];
/** With fewer matches than this there is no shape to speak of, and the dots say more. */
export const LEAST = 3;

/** How often they were where, 1 at the hottest spot; null when there is too little to say. */
export function heatOf(were: readonly Were[]): Float32Array | null {
  if (were.length < LEAST) return null;
  const spots: Spot[] = were.map(([x, y, w]) => ({ x: (x / 100) * PITCH.long, y: (y / 100) * PITCH.wide, w }));
  const f = fieldOf(spots, spreadOf(spots.length, 13, 6.5, 11));
  return f.some((v) => v > 0) ? f : null;
}
/** Where it is hottest, in words. */
export const hottest = (f: Float32Array) => playedAt(peakOf(f, PLAN));
