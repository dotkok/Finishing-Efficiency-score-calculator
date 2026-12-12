/**
 * Every number a chart can be drawn from, in one list (2026-12-09): the
 * explorer's axes, the ranking's bars, the board's chart and Compare all pick
 * from it, so a measure has one name and one format wherever it appears.
 * Seasons without totals (2015/16) keep only the score and its four parts.
 */
import { scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import { fmt } from '../ui/primitives.tsx';

export interface Measure {
  id: string;
  /** In a menu. */
  label: string;
  /** On an axis or in a sentence. */
  short: string;
  get: (r: Ranked) => number;
  /** A value, read out. */
  f: (v: number) => string;
  /** A tick. */
  ax: (v: number) => string;
  /** Needs goals, xG or shots. */
  totals: boolean;
  dom?: [number, number];
  /** The lower the better. */
  low?: boolean;
}

const int = (v: number) => (Number.isFinite(v) ? String(Math.round(v)) : '—');
const dp = (n: number) => (v: number) => (Number.isFinite(v) ? v.toFixed(n) : '—');
const pct = (v: number) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
const tick = (v: number) => String(Math.round(v * 1000) / 1000);
const tickPct = (v: number) => `${Math.round(v * 100)}%`;
const t = (f: (x: NonNullable<Ranked['totals']>) => number | null) => (r: Ranked) => (r.totals ? f(r.totals) ?? NaN : NaN);
const per90 = (f: (x: NonNullable<Ranked['totals']>) => number) =>
  t((x) => (x.time && x.time > 0 ? f(x) / (x.time / 90) : null));

export const MEASURES: Measure[] = [
  { id: 'fes', label: 'FES', short: 'FES', get: (r) => r.fes, f: fmt.fes, ax: tick, totals: false, dom: [0, 10] },
  { id: 'gls', label: 'Goals', short: 'Goals', get: t((x) => x.gls), f: int, ax: tick, totals: true },
  { id: 'xg', label: 'Expected goals (xG)', short: 'xG', get: t((x) => x.xg), f: fmt.xg, ax: tick, totals: true },
  { id: 'gmx', label: 'Goals − xG', short: 'Goals − xG', get: t((x) => x.gMinusXg), f: fmt.signed, ax: (v) => (v > 0 ? `+${tick(v)}` : tick(v)), totals: true },
  { id: 'sh', label: 'Shots', short: 'Shots', get: t((x) => x.sh), f: int, ax: tick, totals: true },
  { id: 'conv', label: 'Conversion (goals per shot)', short: 'Conversion', get: t((x) => x.gPerSh), f: pct, ax: tickPct, totals: true },
  { id: 'xgps', label: 'xG per shot', short: 'xG per shot', get: t((x) => x.xgPerSh), f: dp(2), ax: tick, totals: true },
  { id: 'sot', label: 'Shots on target', short: 'On target', get: t((x) => (x.sot === null ? null : x.sot / Math.max(1, x.sh))), f: pct, ax: tickPct, totals: true },
  { id: 'npg', label: 'Goals without penalties', short: 'Non-penalty goals', get: t((x) => x.npg), f: int, ax: tick, totals: true },
  { id: 'bc', label: 'Big chances', short: 'Big chances', get: t((x) => x.bc), f: int, ax: tick, totals: true },
  { id: 'bcr', label: 'Big chances scored', short: 'Big chances scored', get: t((x) => (x.bc && x.bcg !== null ? x.bcg / x.bc : null)), f: pct, ax: tickPct, totals: true },
  { id: 'g90', label: 'Goals per 90 minutes', short: 'Goals per 90', get: per90((x) => x.gls), f: dp(2), ax: tick, totals: true },
  { id: 'xg90', label: 'xG per 90 minutes', short: 'xG per 90', get: per90((x) => x.xg), f: dp(2), ax: tick, totals: true },
  { id: 'sh90', label: 'Shots per 90 minutes', short: 'Shots per 90', get: per90((x) => x.sh), f: dp(2), ax: tick, totals: true },
  { id: 'min', label: 'Minutes played', short: 'Minutes', get: t((x) => x.time), f: (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-GB') : '—'), ax: (v) => v.toLocaleString('en-GB'), totals: true },
  { id: 'WGP', label: 'Goal overperformance (WGP)', short: 'Overperformance', get: (r) => r.comps.WGP, f: fmt.comp, ax: tick, totals: false, dom: [0, 1] },
  { id: 'SSQ', label: 'Shot selection (SSQ)', short: 'Shot selection', get: (r) => r.comps.SSQ, f: fmt.comp, ax: tick, totals: false, dom: [0, 1] },
  { id: 'CE', label: 'Conversion (CE)', short: 'Conversion part', get: (r) => r.comps.CE, f: fmt.comp, ax: tick, totals: false, dom: [0, 1] },
  { id: 'BCC', label: 'Big-chance finishing (BCC)', short: 'Big-chance finishing', get: (r) => r.comps.BCC, f: fmt.comp, ax: tick, totals: false, dom: [0, 1] },
];

/** The measures a season can show: 2015/16 has the score and its parts only. */
export const measuresFor = (live: boolean) => MEASURES.filter((m) => live || !m.totals);
export const measure = (id: string, live: boolean, fallback = 'fes') => {
  const ms = measuresFor(live);
  return ms.find((m) => m.id === id) ?? ms.find((m) => m.id === fallback) ?? ms[0];
};

/** A round-numbered axis that holds every value, from zero unless some are below it. */
export function domainOf(m: Measure, board: readonly Ranked[]): [number, number] {
  if (m.dom) return m.dom;
  let lo = 0;
  let hi = 0;
  for (const r of board) {
    const v = m.get(r);
    if (!Number.isFinite(v)) continue;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return scaleLinear().domain([lo, hi > lo ? hi : lo + 1]).nice(6).domain() as [number, number];
}
