/**
 * A club's finishing (2026-12-26): its goals against what its chances were
 * worth, a match. A club's other scores are its players' averaged by their
 * minutes (figures.ts). This one was too, and could say the opposite of what
 * the club had done: Sunderland stood 4th of 20 with 14 goals from chances
 * worth 22.6. Only players with more than ten shots have a finishing score,
 * each is scored against their own position, and minutes are not shots.
 *
 * It is put out of ten as the overall score is (out.ts): 5 is the average club
 * of all the leagues, and 1.4 a usual step from it. The goals are from
 * scores.json and the chances from matches.json, so own goals are out and
 * someone who changed clubs counts for whoever they were playing for. With one
 * position chosen, or a copy of the season without those files, it is the
 * goals and chances of the players listed.
 *
 * It says what has happened, and not what comes next (ends.ts).
 */
import type { Sides } from '../../scores.ts';
import { matchKey } from '../../scores.ts';
import type { Ends } from './ends.ts';
import type { Club } from './figures.ts';
import { avg, spreadOf } from './figures.ts';

/** One match: the club's goals from its own shots, and what those were worth. */
export interface Struck { day: string; date: number; opp: string; g: number; x: number }
export interface Finishing {
  g: number; x: number;
  /** The two apart, a match: what clubs are put in order by. */
  v: number;
  /** Null where it is told from the players listed. */
  games: Struck[] | null;
}
/** What FES asks of a player before it scores them, asked here of a club's players in one position together. */
const MORE_THAN = 10;

const told = (g: number, x: number, matches: number, games: Struck[] | null): Finishing => ({ g, x, v: (g - x) / (matches || 1), games });
const sum = (v: readonly number[]) => v.reduce((t, x) => t + (x || 0), 0);

/** The whole club's, match by match. Null when no match of its can be told. */
export function finishingOf(e: Ends, sides: Sides): Finishing | null {
  const games = e.games.flatMap((m): Struck[] => {
    if (!Number.isFinite(m.xf)) return [];
    const row = sides.of.get(m.home ? matchKey(m.day, e.name, m.opp) : matchKey(m.day, m.opp, e.name));
    // a match without a row had no goals, or own goals alone; unless the list is an older one, and has not got to it
    if (!row && m.gf + m.ga > 0 && m.date >= sides.last) return [];
    const n = row?.[m.home ? 0 : 1] ?? 0;
    // the feed has kept a goal that did not stand: never more than the score
    return [{ day: m.day, date: m.date, opp: m.opp, g: Number.isFinite(m.gf) ? Math.min(n, m.gf) : n, x: m.xf }];
  });
  return games.length ? told(sum(games.map((m) => m.g)), sum(games.map((m) => m.x)), games.length, games) : null;
}
/** The listed players' together, whether or not each has a finishing score. */
function ofPlayers(c: Club, matches: number): Finishing | null {
  const of = (k: 'gls' | 'xg' | 'sh') => sum(c.rows.map((r) => r.o?.c[k] ?? 0));
  return of('sh') > MORE_THAN ? told(of('gls'), of('xg'), matches, null) : null;
}

/** Where it stands in a club's seven scores. */
export const FIN = 6;
/**
 * The clubs with their finishing put right. `sides` is null where it is to be
 * told from the players listed, and undefined while it is on its way: a figure
 * that is not known yet is not shown as another one first.
 */
export function withFinishing(clubs: readonly Club[], ends: readonly Ends[] | null, sides: Sides | null | undefined): Club[] {
  const key = (c: { league: string; name: string }) => `${c.league}|${c.name}`;
  const by = new Map<string, Finishing>();
  const all: number[] = [];
  const put = (k: string, f: Finishing | null, counts = true) => { if (f) { by.set(k, f); if (counts) all.push(f.v); } };
  if (ends && sides) for (const e of ends) put(key(e), finishingOf(e, sides));
  else if (sides !== undefined) {
    const played = new Map(ends?.map((e) => [key(e), e.games.length]));
    for (const c of clubs) put(key(c), ofPlayers(c, played.get(key(c)) ?? 1), !c.thin);
  }
  const [mean, sd] = [avg(all), spreadOf(all) || 1];
  return clubs.map((c) => {
    if (!c.s.length) return c;
    const fin = by.get(key(c)) ?? null;
    return { ...c, fin, s: c.s.map((v, i) => (i !== FIN ? v : fin ? Math.max(0, Math.min(10, 5 + 1.4 * (fin.v - mean) / sd)) : NaN)) };
  });
}

/** Goals less chances, as a sentence ends. */
export const against = (gap: number) => (Math.abs(gap) < 1 ? 'about what they were worth' : `${Math.abs(gap).toFixed(1)} ${gap > 0 ? 'more' : 'fewer'} than an ordinary finisher would have`);
