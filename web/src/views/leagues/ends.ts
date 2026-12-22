/**
 * Both ends of a club's season (2026-12-22): what it makes of a match and what
 * it gives away, from `games` in matches.json. Tried on the odd and the even
 * matches of each league first, like the rest of club.ts (1 = the same story
 * twice): chances made 0.52, given up 0.42; shots 0.46 and 0.51. Goals
 * against chances came out at 0.07 and −0.06, so those are called luck.
 */
import type { Meeting } from '../../out.ts';
import type { Strength } from './figures.ts';
import { avg } from './figures.ts';

/** One match from one side: xG, shots and goals, its own (f) and the other side's (a). The xG and shots are NaN when the feed has lost them. */
export interface End { day: string; date: number; opp: string; home: boolean; xf: number; xa: number; nf: number; na: number; gf: number; ga: number }
/** A club's season at both ends: a match on average, but the goals and `x…` are the season's sums over the matches with shots. */
export interface Ends { name: string; league: string; games: End[]; f: number; a: number; nf: number; na: number; gf: number; ga: number; xf: number; xa: number }

const sum = (v: readonly number[]) => v.reduce((t, x) => t + x, 0);
/** Every club's matches, oldest first. A club the league is not known for is left out. */
export function endsOf(games: readonly Meeting[], leagueOf: (club: string) => string | undefined): Ends[] {
  const by = new Map<string, End[]>();
  const put = (club: string, e: End) => by.set(club, [...(by.get(club) ?? []), e]);
  for (const m of games) {
    const [h, a] = [m.h, m.a];
    put(m.home, { day: m.day, date: m.date, opp: m.away, home: true, xf: h.xg, xa: a.xg, nf: h.n, na: a.n, gf: h.g, ga: a.g });
    put(m.away, { day: m.day, date: m.date, opp: m.home, home: false, xf: a.xg, xa: h.xg, nf: a.n, na: h.n, gf: a.g, ga: h.g });
  }
  return [...by].flatMap(([name, all]) => {
    const league = leagueOf(name);
    const g = all.filter((e) => Number.isFinite(e.xf) && Number.isFinite(e.xa));
    if (!league || !g.length) return [];
    const of = (k: 'xf' | 'xa' | 'nf' | 'na' | 'gf' | 'ga') => g.map((e) => e[k]);
    return [{ name, league, games: all.sort((x, y) => x.date - y.date), f: avg(of('xf')), a: avg(of('xa')), nf: avg(of('nf')), na: avg(of('na')),
      gf: sum(of('gf')), ga: sum(of('ga')), xf: sum(of('xf')), xa: sum(of('xa')) }];
  });
}
/** A club's strength is the one less the other: the same figure wherever the app shows it. */
export const strengthsOf = (ends: readonly Ends[]): Strength[] => ends.map((e) => ({ name: e.name, league: e.league, v: e.f - e.a }));
/** Its place by one figure, 1 the most (or, turned round, the fewest). */
export const placeBy = (all: readonly Ends[], me: Ends, get: (e: Ends) => number, fewest = false) =>
  1 + all.filter((e) => (fewest ? get(e) < get(me) : get(e) > get(me))).length;
