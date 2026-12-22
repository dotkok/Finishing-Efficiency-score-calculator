/**
 * One club's figures (2026-12-22), beside the league's in figures.ts and held
 * by the same tests. What a club can be told by was tried on its odd and its
 * even matches first (96 clubs, December 2026; 1 = the same story twice):
 * passing 0.86, overall 0.75, ball-winning 0.66, creating 0.63, dribbling
 * 0.49, chances 0.46, duels 0.23. So clubs are never placed by duels.
 * Goals above expected goals came out at 0.02: luck, and called so.
 */
import type { Club, ClubGame, StyleMeasure } from './figures.ts';
import { avg, byMinutes, spreadOf } from './figures.ts';

/** The score, and the shares it is made of, that change too much from match to match to put clubs in order by. */
export const UNSTEADY: readonly string[] = ['duel', 'gw', 'net', 'aw'];

// ── match by match ──────────────────────────────────────────────────────

/** What a match is usually worth to a club's score: per expected goal of the opponent's own strength, and for being at home. */
export interface Effect { opp: number; home: number; n: number; /** The share of clubs' ups and downs the two explain. */ r2: number }
export interface Season { games: readonly ClubGame[]; /** The strength of the club met, by its name. */ strong: ReadonlyMap<string, number> }

/**
 * Fitted over every club at once, each against its own average, so a strong
 * club's easy fixtures are not mistaken for easy fixtures making clubs strong.
 */
export function effectOf(seasons: readonly Season[]): Effect {
  let [aa, bb, ab, ay, by, yy, n] = [0, 0, 0, 0, 0, 0, 0];
  for (const { games, strong } of seasons) {
    const g = games.filter((x) => strong.has(x.opp));
    const [ma, mb, my] = [avg(g.map((x) => strong.get(x.opp)!)), avg(g.map((x) => Number(x.home))), avg(g.map((x) => x.v))];
    for (const x of g) {
      const [a, b, y] = [strong.get(x.opp)! - ma, Number(x.home) - mb, x.v - my];
      aa += a * a; bb += b * b; ab += a * b; ay += a * y; by += b * y; yy += y * y; n += 1;
    }
  }
  const d = aa * bb - ab * ab;
  if (d < 1e-9 || !yy) return { opp: 0, home: 0, n, r2: 0 };
  const [opp, home] = [(ay * bb - by * ab) / d, (by * aa - ay * ab) / d];
  return { opp, home, n, r2: (opp * ay + home * by) / yy };
}

export interface Match extends ClubGame {
  /** The opponent's strength, and its place among the clubs of the league (1 = the strongest). NaN and 0 when it is not known. */
  s: number; at: number;
  /** What this club would usually score against that opponent, there. Over the season it averages what the club did. */
  usual: number;
}
export function matchesOf({ games, strong }: Season, e: Effect): Match[] {
  const order = [...strong].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const mv = avg(games.map((g) => g.v));
  const ms = avg(games.map((g) => strong.get(g.opp) ?? NaN));
  const mh = avg(games.map((g) => Number(g.home)));
  return games.map((g) => {
    const s = strong.get(g.opp) ?? NaN;
    return { ...g, s, at: order.indexOf(g.opp) + 1, usual: mv + (Number.isFinite(s) ? e.opp * (s - ms) : 0) + e.home * (Number(g.home) - mh) };
  });
}

// ── who it leans on ─────────────────────────────────────────────────────

export interface Part { key: string; name: string; v: number; share: number }
export interface Lean { parts: Part[]; total: number; /** The share of the first `n` players together. */ top: number }
/** A club's total of something, by player, the largest first. */
export function leanOf(rows: readonly { key: string; name: string; v: number }[], n = 1): Lean {
  const had = rows.filter((r) => Number.isFinite(r.v) && r.v > 0).sort((a, b) => b.v - a.v);
  const total = had.reduce((t, r) => t + r.v, 0);
  const parts = had.map((r) => ({ ...r, share: r.v / total }));
  return { parts, total, top: total ? parts.slice(0, n).reduce((t, p) => t + p.share, 0) : NaN };
}

// ── who plays like it ───────────────────────────────────────────────────

export const clubKey = (c: { league: string; name: string }) => `${c.league}|${c.name}`;
/** Each club's style as steps from the average club, a measure at a time. Clubs with too few players are left out. */
export function vectorsOf(clubs: readonly Club[], measures: readonly StyleMeasure[]): Map<string, number[]> {
  const kept = clubs.filter((c) => !c.thin);
  const cols = measures.map((m) => {
    const v = kept.map((c) => byMinutes(c.rows.flatMap((r) => (r.o ? [r.o] : [])), m.get));
    const [mean, sd] = [avg(v), spreadOf(v) || 1];
    return v.map((x) => (Number.isFinite(x) ? (x - mean) / sd : 0));
  });
  return new Map(kept.map((c, i) => [clubKey(c), cols.map((v) => v[i])]));
}
export interface Alike { key: string; d: number; /** The share of all pairs of clubs that are closer to each other than these two. */ closer: number }
/** Every other club, the most alike first. */
export function alikeTo(vectors: ReadonlyMap<string, number[]>, key: string): Alike[] {
  const me = vectors.get(key);
  if (!me) return [];
  const gap = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));
  const all = [...vectors];
  const pairs: number[] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) pairs.push(gap(all[i][1], all[j][1]));
  return all.filter(([k]) => k !== key).map(([k, v]) => {
    const d = gap(me, v);
    return { key: k, d, closer: pairs.filter((p) => p < d).length / pairs.length };
  }).sort((a, b) => a.d - b.d);
}
/** Where two clubs are alike and unlike the rest: the measures both are high or both are low in, the furthest first. */
export function inCommon(a: readonly number[], b: readonly number[], n = 3, least = 0.5): { i: number; high: boolean }[] {
  return a.map((x, i) => ({ i, high: x > 0, far: x * b[i] > 0 ? Math.min(Math.abs(x), Math.abs(b[i])) : 0 }))
    .filter((x) => x.far >= least).sort((x, y) => y.far - x.far).slice(0, n).map(({ i, high }) => ({ i, high }));
}

// ── on the pitch ────────────────────────────────────────────────────────

export interface Disc { x: number; y: number; r: number }
/** Discs that overlap are eased apart, each as little as it takes, and kept inside the drawing. */
export function apart<T extends Disc>(discs: readonly T[], w: number, h: number, gap = 2, rounds = 160): T[] {
  const d = discs.map((q) => ({ ...q }));
  const inside = (q: T) => { q.x = Math.max(q.r, Math.min(w - q.r, q.x)); q.y = Math.max(q.r, Math.min(h - q.r, q.y)); };
  d.forEach(inside);
  for (let k = 0; k < rounds; k++) {
    let moved = false;
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
      const [a, b] = [d[i], d[j]];
      let [dx, dy] = [b.x - a.x, b.y - a.y];
      let far = Math.hypot(dx, dy);
      const need = a.r + b.r + gap;
      if (far >= need - 0.01) continue;
      // two in the very same spot have no direction between them: part them across the pitch
      if (far < 0.01) { [dx, dy, far] = [0, 1, 1]; }
      const push = (need - far) / 2;
      a.x -= (dx / far) * push; a.y -= (dy / far) * push;
      b.x += (dx / far) * push; b.y += (dy / far) * push;
      inside(a); inside(b);
      moved = true;
    }
    if (!moved) break;
  }
  return d;
}
