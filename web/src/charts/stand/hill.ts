/**
 * A heatmap as a hill standing on the pitch (Hill.tsx draws it): the same sums,
 * spread and colours as the flat map (charts/heat.ts, ramp.ts), so the two
 * always agree. It is cut into terraces, each a shade hotter and a step higher.
 * The colour says how much; the height only says it again. The club pages
 * stand their players on it (views/leagues/Team.tsx).
 */
import { contours } from 'd3';
import type { Plan, Spot } from '../heat.ts';
import { hills, PITCH, pile, planOf } from '../heat.ts';
import type { Ground } from './ground.ts';

/** The pitch and no further, so a hill beside a line is cut off by it. A coarse grid: it is worked out again in every frame it moves. */
export const PLAN = planOf(0, PITCH.long, 0, PITCH.wide, 1.75);
/** Where each terrace starts, as a share of the hottest spot. */
export const STEPS = [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.81, 0.91];
/** How high the hottest spot stands, in metres. */
export const TOP = 7;

/** How often they were where, 1 at the hottest spot. */
export function fieldOf(spots: readonly Spot[], spread: number, plan: Plan = PLAN): Float32Array {
  const f = pile(hills(spots, plan, spread), plan, new Float32Array(plan.cols * plan.rows));
  const top = f.reduce((a, b) => Math.max(a, b), 0);
  return top > 0 ? f.map((v) => v / top) : f;
}
/** One hill on its way to being another. */
export const between = (a: Float32Array, b: Float32Array, t: number): Float32Array => (t <= 0 ? a : t >= 1 ? b : a.map((v, i) => v + (b[i] - v) * t));

export type Ring = (readonly [number, number])[];
const rings = (levels: number[], f: Float32Array, plan: Plan): Ring[][] => {
  const on = (v: number, n: number) => (Math.max(0, Math.min(n - 1, v - 0.5)) / (n - 1)) * 100;
  return (contours().size([plan.cols, plan.rows]).thresholds(levels)(f) as { coordinates: [number, number][][][] }[])
    .map((m) => m.coordinates.flatMap((poly) => poly.map((ring) => ring.map(([c, r]) => [on(c, plan.cols), on(r, plan.rows)] as const))));
};
/** The outline of every terrace, on the pitch: rings of places. */
export const terraces = (f: Float32Array, levels = STEPS, plan: Plan = PLAN) => rings(levels, f, plan);
/** The outline of one level: the line half of everything lies inside. */
export const levelOf = (f: Float32Array, v: number) => rings([v], f, PLAN)[0];

const cell = (v: number, n: number) => (Math.max(0, Math.min(100, v)) / 100) * (n - 1);
const stepOf = (v: number) => STEPS.reduce((h, s, i) => (v >= s ? (i + 1) / STEPS.length : h), 0);
/** How high the terrace under a place is, 0 to 1. */
export const heightAt = (f: Float32Array, along: number, across: number) => stepOf(f[Math.round(cell(across, PLAN.rows)) * PLAN.cols + Math.round(cell(along, PLAN.cols))]);
/** The same with the steps smoothed away, for a line laid over the hill. */
export function slopeAt(f: Float32Array, along: number, across: number, plan: Plan = PLAN): number {
  const [c, r] = [cell(along, plan.cols), cell(across, plan.rows)];
  const [c0, r0] = [Math.min(plan.cols - 2, Math.floor(c)), Math.min(plan.rows - 2, Math.floor(r))];
  const g = (i: number, j: number) => f[(r0 + j) * plan.cols + c0 + i];
  const [u, v] = [c - c0, r - r0];
  return Math.max(0, Math.min(1, ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v - 0.04) / 0.92));
}
/** The place under a point of the drawing: whatever is seen there, up on the hill or down on the grass. */
export function seenAt(f: Float32Array, g: Ground, x: number, y: number) {
  for (let i = STEPS.length; i > 0; i--) {
    const p = g.back(x, y, (TOP * i) / STEPS.length);
    if (heightAt(f, p[0], p[1]) >= i / STEPS.length - 1e-9) return p;
  }
  return g.back(x, y);
}
/** A terrace as the eye sees it, `up` metres over the grass. */
export const drawn = (rs: readonly Ring[], at: Ground['at'], up: number) => rs.map((ring) => `M${ring.map(([a, b]) => at(a, b, up).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`).join('');
/** A line laid over it. */
export const laid = (ring: readonly (readonly [number, number])[], f: Float32Array, at: Ground['at'], k = 1) =>
  `M${ring.map(([a, b]) => at(a, b, slopeAt(f, a, b) * TOP * k).map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
