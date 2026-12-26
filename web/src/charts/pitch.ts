/**
 * The sums behind the words of the whole pitch: how many players are ahead of
 * somebody at each score, and which scores they are best at. "Best" goes by
 * how much of the board they are level with or past, not by the score: the
 * scores are not spread alike, so a 7 for finishing can be rarer than a 9 for
 * chances.
 */
import type { Ranked } from '../model.ts';
import { SKILLS } from '../out.ts';

/** The rows from the top of the pitch down: finishing first, ball-winning last. */
export const USUAL: readonly number[] = SKILLS.map((l) => l.i).reverse();
export const scoreOf = (r: Ranked, i: number): number | null => r.o?.s[i] ?? null;

const ladders = new WeakMap<readonly Ranked[], number[][]>();
/** Everybody's score, by score, lowest first. */
export function ladder(board: readonly Ranked[]): readonly number[][] {
  let all = ladders.get(board);
  if (!all) {
    all = [];
    for (const l of SKILLS) all[l.i] = board.map((r) => scoreOf(r, l.i)).filter((v): v is number => v !== null).sort((a, b) => a - b);
    ladders.set(board, all);
  }
  return all;
}
/** How many of a sorted list are above `v`. */
export function above(sorted: readonly number[], v: number): number {
  let [lo, hi] = [0, sorted.length];
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sorted[m] > v + 1e-6) hi = m;
    else lo = m + 1;
  }
  return sorted.length - lo;
}

export interface Standing { v: number; ahead: number; /** Others with exactly this score. */ level: number; of: number }
/** Where somebody stands at one score, or null where they have none. */
export function standing(board: readonly Ranked[], r: Ranked, i: number): Standing | null {
  const v = scoreOf(r, i);
  if (v === null) return null;
  const all = ladder(board)[i];
  const same = all.filter((x) => Math.abs(x - v) <= 1e-6).length;
  return { v, ahead: above(all, v), level: Math.max(0, same - 1), of: all.length };
}
const share = (board: readonly Ranked[], r: Ranked, i: number) => {
  const s = standing(board, r, i);
  return s && s.of ? 1 - s.ahead / s.of : -1;
};
/** Their scores from the strongest down. One they have no number for comes last. */
export const strongest = (board: readonly Ranked[], r: Ranked): number[] => {
  const by = new Map(USUAL.map((i) => [i, share(board, r, i)]));
  return [...USUAL].sort((a, b) => by.get(b)! - by.get(a)!);
};
/** Up to three they are best at, and only where they are past the middle of the board. */
export const best = (board: readonly Ranked[], r: Ranked): number[] => strongest(board, r).slice(0, 3).filter((i) => share(board, r, i) > 0.5);
/** The nearest few above them, nearest first. */
export function justAhead(board: readonly Ranked[], r: Ranked, i: number, few = 3): Ranked[] {
  const v = scoreOf(r, i);
  if (v === null) return [];
  return board.filter((x) => (scoreOf(x, i) ?? -1) > v + 1e-6).sort((a, b) => scoreOf(a, i)! - scoreOf(b, i)!).slice(0, few);
}

export const nth = (n: number) => `${n.toLocaleString('en-GB')}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
export const and = (a: readonly string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
