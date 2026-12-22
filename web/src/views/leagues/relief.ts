/**
 * A player's heatmap as a hill standing on the pitch (Team.tsx draws it): the
 * sums, the spread and the colours of the player page's own map (charts/heat.ts
 * and ramp.ts), so the two always agree. It is cut into terraces, each a shade
 * hotter and a step higher. The colour says how much; the height only says it
 * again, and seen from above there is none.
 */
import { contours } from 'd3';
import type { Spot } from '../../charts/heat.ts';
import { hills, peakOf, PITCH, pile, planOf, playedAt, spreadOf } from '../../charts/heat.ts';
import type { Ground } from './ground.ts';

/** Along, across (the feed's 0 to 100) and the minutes played there: one a match. */
export type Were = readonly [along: number, across: number, mins: number];
/** With fewer matches than this there is no shape to speak of, and the dots say more. */
export const LEAST = 3;
/** The pitch and no further, so a hill beside a line is cut off by it. A coarse grid: it is worked out again in every frame it moves. */
const PLAN = planOf(0, PITCH.long, 0, PITCH.wide, 1.75);
const SIZE = PLAN.cols * PLAN.rows;
/** Where each terrace starts, as a share of the hottest spot. */
export const STEPS = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.81, 0.91];
/** How high the hottest spot stands, in metres. */
export const TOP = 7;

/** How often they were where, 1 at the hottest spot; null when there is too little to say. */
export function heatOf(were: readonly Were[]): Float32Array | null {
  if (were.length < LEAST) return null;
  const spots: Spot[] = were.map(([x, y, w]) => ({ x: (x / 100) * PITCH.long, y: (y / 100) * PITCH.wide, w }));
  const f = pile(hills(spots, PLAN, spreadOf(spots.length, 13, 6.5, 11)), PLAN, new Float32Array(SIZE));
  const top = f.reduce((a, b) => Math.max(a, b), 0);
  return top > 0 ? f.map((v) => v / top) : null;
}
/** Where it is hottest, in words. */
export const hottest = (f: Float32Array) => playedAt(peakOf(f, PLAN));
/** One hill on its way to being another. */
export const between = (a: Float32Array, b: Float32Array, t: number): Float32Array => (t <= 0 ? a : t >= 1 ? b : a.map((v, i) => v + (b[i] - v) * t));

type Ring = (readonly [number, number])[];
/** The outline of every terrace, on the pitch: rings of places. */
const cut = contours().size([PLAN.cols, PLAN.rows]).thresholds(STEPS);
export function terraces(f: Float32Array): Ring[][] {
  const on = (v: number, n: number) => (Math.max(0, Math.min(n - 1, v - 0.5)) / (n - 1)) * 100;
  return (cut(f) as { coordinates: [number, number][][][] }[]).map((m) => m.coordinates.flatMap((poly) => poly.map((ring) => ring.map(([c, r]) => [on(c, PLAN.cols), on(r, PLAN.rows)] as const))));
}
/** How high the hill is at a place, 0 to 1: whoever stands there stands on it, on the terrace under them. */
export function heightAt(f: Float32Array, along: number, across: number): number {
  const c = Math.round((Math.max(0, Math.min(100, along)) / 100) * (PLAN.cols - 1));
  const r = Math.round((Math.max(0, Math.min(100, across)) / 100) * (PLAN.rows - 1));
  const v = f[r * PLAN.cols + c];
  return STEPS.reduce((h, s, i) => (v >= s ? (i + 1) / STEPS.length : h), 0);
}
/** A terrace as the eye sees it, `up` metres over the grass. */
export const drawn = (rings: Ring[], at: Ground['at'], up: number) => rings.map((ring) => `M${ring.map(([a, b]) => at(a, b, up).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');
