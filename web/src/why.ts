/**
 * Why a player moved when the weights did. The overall score is the weighted
 * average of the scores, set against the position's own average and spread
 * (out.ts), so the difference between two mixes splits exactly into one piece
 * a score: how far the player is from the position's average on it, times how
 * much more or less it counts.
 */
import type { OutRow } from './out.ts';

export interface Reason {
  /** Which score (OutRow.s). */
  i: number;
  /** The player's own, or null where there is too little behind it and it counts as average. */
  v: number | null;
  /** How much it counts, 0 to 1: before, and now. */
  was: number; now: number;
  /** What that did to the overall, in points. */
  d: number;
}
export interface Why { before: number; after: number; /** The biggest first. */ reasons: Reason[] }

const share = (w: readonly number[]) => {
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((x) => (t ? x / t : 0));
};
const hold = (v: number) => Math.max(0, Math.min(10, v));

/** `rows` is everyone in the player's position: the two scales are theirs. */
export function whyMoved(rows: readonly OutRow[], o: OutRow, own: readonly number[], mine: readonly number[]): Why {
  const [p, q] = [share(own), share(mine)];
  const n = Math.max(1, rows.length);
  const mean = p.map((_, i) => rows.reduce((t, r) => t + (r.s[i] ?? 5), 0) / n);
  const from = (r: OutRow, i: number) => (r.s[i] ?? 5) - mean[i];
  const spread = (w: readonly number[]) => Math.sqrt(rows.reduce((t, r) => t + w.reduce((s, x, i) => s + (x ? x * from(r, i) : 0), 0) ** 2, 0) / n) || 1;
  const [sp, sq] = [spread(p), spread(q)];
  const reasons = p.map((_, i) => ({ i, v: o.s[i] ?? null, was: p[i], now: q[i], d: 1.4 * from(o, i) * (q[i] / sq - p[i] / sp) }));
  const at = (w: readonly number[], s: number) => hold(5 + 1.4 * w.reduce((t, x, i) => t + x * from(o, i), 0) / s);
  return { before: at(p, sp), after: at(q, sq), reasons: reasons.sort((a, b) => Math.abs(b.d) - Math.abs(a.d)) };
}
