/**
 * The page for every league at once: a league's number opened into its clubs
 * (LeagueMade.tsx), and where the league stands among the others. The picture
 * is the clubs' own (made.ts), with a club to a block in place of a player.
 */
import type { Ranked } from '../../model.ts';
import { seen } from '../../spatial/core/blocks.ts';
import type { Ends } from './ends.ts';
import type { Club, Strength, StyleMeasure } from './figures.ts';
import { avg, byMinutes, movedClub, spreadOf, standing } from './figures.ts';
import type { Laid, Piece, Placed, Size } from './made.ts';
import { cardOf, layOut } from './made.ts';

/** One club behind a league's number. `weight` is its part of it. */
export interface Of { name: string; v: number; weight: number }
export interface Behind {
  league: string;
  /** Every club of the league that has the number, the highest first. */
  list: readonly Of[];
  /** What an ordinary club has: what the blocks stand on. */
  usual: number;
  /** From the lowest club of all the leagues to the highest, so that each league's picture is on one scale. */
  span: readonly [number, number];
}
const down = (l: Of[]) => l.sort((a, b) => b.v - a.v || a.name.localeCompare(b.name));
const spanOf = (v: readonly number[]): [number, number] => [Math.min(...v), Math.max(...v)];

/** How far each club sits from level. */
export function gapBehind(strong: readonly Strength[], league: string): Behind {
  return { league, list: down(strong.filter((c) => c.league === league).map((c) => ({ name: c.name, v: c.v, weight: 1 }))), usual: 0, span: spanOf(strong.map((c) => c.v)) };
}
/** Goals in each club's matches, both sides. A league's is what its clubs' come to, each by the matches it has played. */
export function goalsBehind(ends: readonly Ends[], league: string): Behind {
  const all = ends.filter((e) => e.games.length).map((e) => ({ name: e.name, league: e.league, v: avg(e.games.map((g) => g.gf + g.ga)), weight: e.games.length }));
  return { league, list: down(all.filter((c) => c.league === league).map(({ name, v, weight }) => ({ name, v, weight }))), usual: mean(all), span: spanOf(all.map((c) => c.v)) };
}
/** How many of the best play for each club. Someone who changed club has two, and is in neither: `moved` says how many. */
export function bestBehind(best: readonly Ranked[], names: ReadonlyMap<string, readonly string[]>, league: string): Behind & { moved: number } {
  const has = new Map<string, number>();
  for (const r of best) has.set(`${r.league}|${r.squad}`, (has.get(`${r.league}|${r.squad}`) ?? 0) + 1);
  const all = [...names].flatMap(([lg, cs]) => cs.map((name) => ({ name, lg, v: has.get(`${lg}|${name}`) ?? 0, weight: 1 })));
  return {
    league, list: down(all.filter((c) => c.lg === league).map(({ name, v, weight }) => ({ name, v, weight }))),
    usual: best.length / all.length, span: spanOf(all.map((c) => c.v)), moved: best.filter((r) => r.league === league && movedClub(r.squad)).length,
  };
}
/** A number of how a league plays: its clubs beside the average club of all. The same clubs, and the same averages, as styleOf. */
export function styleBehind(clubs: readonly Club[], m: StyleMeasure, league: string): Behind {
  const all = clubs.filter((c) => !c.thin).map((c) => ({ name: c.name, league: c.league, v: byMinutes(c.rows.map((r) => r.o!), m.get), weight: 1 })).filter((c) => Number.isFinite(c.v));
  return { league, list: down(all.filter((c) => c.league === league).map(({ name, v, weight }) => ({ name, v, weight }))), usual: avg(all.map((c) => c.v)), span: spanOf(all.map((c) => c.v)) };
}

export const mean = (l: readonly { v: number; weight: number }[]) => l.reduce((t, c) => t + c.v * c.weight, 0) / l.reduce((t, c) => t + c.weight, 0);
/** What the league's number would be without one club, for the club that makes the most difference to it. */
export function without(list: readonly Of[], how: (l: readonly Of[]) => number): { name: string; v: number } | null {
  if (list.length < 3) return null;
  const now = how(list);
  return list.map((c) => ({ name: c.name, v: how(list.filter((o) => o !== c)) })).reduce((m, c) => (Math.abs(c.v - now) > Math.abs(m.v - now) ? c : m));
}
export const gapOf = (l: readonly Of[]) => spreadOf(l.map((c) => c.v));
/** The club closest to its league's own number. */
export const typical = (list: readonly Of[], v: number): Of | null => list.reduce<Of | null>((m, c) => (!m || Math.abs(c.v - v) < Math.abs(m.v - v) ? c : m), null);

/** Where a league stands, by the numbers as they are written: two that read the same are level. */
export function standsAt(v: ReadonlyMap<string, number>, league: string, f: (v: number) => string, words?: { top: string; low: string; by?: string }): string {
  const read = new Map([...v].map(([l, x]) => [l, Number.isFinite(x) ? Number(f(x).replace('−', '-').replace(/[^\d.-]/g, '')) : NaN]));
  const level = [...read].filter(([l, x]) => l !== league && x === read.get(league)).length;
  const said = standing(read, league, words);
  return level && said ? `level, ${said}` : said;
}

/** Goals a match from the results: own goals count, which the shots do not have. */
export function fromResults(ends: readonly Ends[] | null, leagues: readonly string[]): Map<string, number> | null {
  if (!ends) return null;
  return new Map(leagues.map((l) => { const g = ends.filter((e) => e.league === l).flatMap((e) => e.games); return [l, avg(g.map((x) => x.gf + x.ga))]; }));
}

interface Block extends Piece { of: Of }
export interface Picture {
  m: Laid<Block>;
  /** The highest, the next where there is room for its name, and the lowest where it is the only one. */
  names: (Placed & { of: Of | null })[];
}
const TALL = 5;
export const sizeOf = (w: number, h: number): Size => {
  const c = cardOf(w, h);
  return { ...c, stage: { ...c.stage, right: c.stage.right - 14, deep: 20 }, over: 38, under: 26, point: 99, from: -0.3, to: 0.3, gap: 2, group: 0, names: 0, face: false };
};
/** `places` is the most clubs a league has, so that each league's picture has the same number of blocks. */
export function drawn(b: Behind, size: Size, places: number, f: (v: number) => string): Picture | null {
  const by = TALL / (Math.max(b.span[1], b.usual) - Math.min(b.span[0], b.usual) || 1);
  const at = (v: number) => (v - b.usual) * by;
  const m = layOut(b.list.map((c): Block => ({ of: c, says: '', group: 0, v: at(c.v), weight: c.weight, lines: 1 })), 0, { ...size, from: Math.min(-0.3, at(b.span[0])), to: Math.max(0.3, at(b.span[1])) }, [places], ['']);
  if (!m) return null;
  const [s, back] = [size.stage, -size.stage.deep];
  const top = (i: number) => Math.max(m.pieces[i].top, m.base);
  const [one, two, three] = [0, 1, 2].map((i) => m.pieces[i]);
  const last = m.pieces[m.pieces.length - 1];
  const none = { x: s.left, y: seen(s, 0, m.base)[1], on: false, of: null };
  const first = seen(s, one.at[0], top(0), back);
  const next = two && seen(s, two.at[1], top(1), back);
  const foot = seen(s, last.at[1], Math.min(last.top, m.base));
  return {
    m, names: [
      { x: first[0], y: first[1] - 5, on: true, of: one.p.of },
      // beside its block, so only where the one before is taller by a line of words and the one after is lower by as much
      two && three && top(0) - top(1) >= 9 && top(1) - top(2) >= 11 ? { x: next[0] + 5, y: next[1] + 7, on: true, of: two.p.of } : none,
      last !== one && f(last.p.of.v) !== f(m.pieces[m.pieces.length - 2].p.of.v) ? { x: foot[0], y: foot[1] + 16, on: true, of: last.p.of } : { ...none, x: foot[0] },
    ],
  };
}
