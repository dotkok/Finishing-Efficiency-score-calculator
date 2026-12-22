/**
 * A league's table, worked out from the scores of its matches (`games` in
 * matches.json, own goals and all). Clubs level on points go by goal
 * difference, then goals scored; level on all three, they share a place. Spain
 * and Italy settle ties by the matches between the two once both have been
 * played, and no league's points taken away by a court are known here.
 */
import type { End, Ends } from './ends.ts';
import { avg } from './figures.ts';

export type Cut = 'all' | 'home' | 'away' | 'five';
export interface Standing {
  name: string; n: number; p: number; w: number; d: number; l: number; gf: number; ga: number; gd: number; pts: number;
  /** The last five, oldest first. */
  form: End[];
  /** Expected goals less the other side's, a match. */
  xgd: number;
}
export type Result = 'W' | 'D' | 'L';
export const resultOf = (e: Pick<End, 'gf' | 'ga'>): Result => (e.gf > e.ga ? 'W' : e.gf === e.ga ? 'D' : 'L');
export const RESULT: Record<Result, string> = { W: 'Won', D: 'Drew', L: 'Lost' };

const sum = (v: readonly number[]) => v.reduce((t, x) => t + x, 0);
export function tableOf(clubs: readonly Ends[], cut: Cut = 'all'): Standing[] {
  const rows = clubs.map((c) => {
    const played = c.games.filter((e) => Number.isFinite(e.gf) && Number.isFinite(e.ga));
    const g = cut === 'home' ? played.filter((e) => e.home) : cut === 'away' ? played.filter((e) => !e.home) : cut === 'five' ? played.slice(-5) : played;
    const [w, d, l] = (['W', 'D', 'L'] as const).map((r) => g.filter((e) => resultOf(e) === r).length);
    const [gf, ga] = [sum(g.map((e) => e.gf)), sum(g.map((e) => e.ga))];
    return { name: c.name, n: 0, p: g.length, w, d, l, gf, ga, gd: gf - ga, pts: 3 * w + d, form: g.slice(-5), xgd: avg(g.map((e) => e.xf - e.xa).filter(Number.isFinite)) };
  });
  const above = (a: Standing, b: Standing) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf;
  rows.sort((a, b) => above(a, b) || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.n = i && !above(rows[i - 1], r) ? rows[i - 1].n : i + 1; });
  return rows;
}

/** What the places lead to: straight into the Champions League, down a division, or a play-off to stay up. */
export interface Zone { cup: number; off: number; down: number }
const ZONES: Record<string, Zone> = {
  'Premier League': { cup: 4, off: 0, down: 3 }, 'La Liga': { cup: 4, off: 0, down: 3 }, 'Serie A': { cup: 4, off: 0, down: 3 },
  Bundesliga: { cup: 4, off: 1, down: 2 }, 'Ligue 1': { cup: 3, off: 1, down: 2 },
};
export type Mark = 'cup' | 'off' | 'down' | '';
/** `i`: how far down the table, from 0. */
export function markOf(league: string, i: number, clubs: number): Mark {
  const z = ZONES[league];
  if (!z) return '';
  return i < z.cup ? 'cup' : i >= clubs - z.down ? 'down' : i >= clubs - z.down - z.off ? 'off' : '';
}
