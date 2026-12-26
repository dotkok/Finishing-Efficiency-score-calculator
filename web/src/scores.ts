/** What the score was as each goal went in (outfield.py `scorelines`): who was at home, and how it stood with the goal in it. */
import { get } from './out.ts';
import type { Goal } from './out.ts';

export interface Score {
  home: string; away: string;
  /** With this goal counted. */
  h: number; a: number;
  /** The home side scored it. */
  atHome: boolean;
  /** 61, or 90+4. */
  minute: string;
  /** The assister, as the feed writes them. */
  assist: string | null;
}
type Row = [minute: number, added: number, atHome: 0 | 1, scorer: number, h: number, a: number, assist: string | 0];
export type Scores = Map<string, { m: number; s: Score }[]>;

const at = (d: string, scorer: number) => `${d}|${scorer}`;
export function readScores([head, ...games]: any[]): Scores {
  const out: Scores = new Map();
  for (const [d, home, away, goals] of games as [string, number, number, Row[]][]) {
    for (const [m, added, atHome, scorer, h, a, assist] of goals) {
      const k = at(d, scorer);
      if (!out.has(k)) out.set(k, []);
      out.get(k)!.push({ m, s: { home: head.clubs[home], away: head.clubs[away], h, a, atHome: !!atHome, minute: added ? `${m}+${added}` : String(m), assist: assist || null } });
    }
  }
  return out;
}
/** The score for a goal; null if it is not known, or if they scored twice in one written minute and it could be either. */
export function scoreOf(all: Scores | null, g: Pick<Goal, 'd' | 's' | 'm'>): Score | null {
  const theirs = all?.get(at(g.d, g.s)) ?? [];
  const same = theirs.filter((x) => x.m === g.m);
  // the shot file can be a minute out from the moves'
  const near = same.length ? same : theirs.filter((x) => Math.abs(x.m - g.m) <= 1);
  return near.length === 1 ? near[0].s : null;
}

/** How many each side scored in every match with a goal, own goals left out; and the day the list ends, as a match has its date. */
export interface Sides { of: ReadonlyMap<string, readonly [home: number, away: number]>; last: number }
/** `day` is the month and day, as matches.json has it. */
export const matchKey = (day: string, home: string, away: string) => `${day}|${home}|${away}`;
export function readSides([head, ...games]: any[]): Sides {
  const of = new Map<string, readonly [number, number]>();
  let last = 0;
  for (const [d, home, away, goals] of games as [string, number, number, Row[]][]) {
    const h = goals.filter((g) => g[2]).length;
    of.set(matchKey(d.slice(5), head.clubs[home], head.clubs[away]), [h, goals.length - h]);
    last = Math.max(last, Date.parse(`${d}T00:00:00Z`));
  }
  return { of, last };
}

let file: Promise<any[]> | null = null;
/** One fetch for the two of them, and a failure is not kept. */
const read = <T,>(how: (raw: any[]) => T): Promise<T | null> => (file ??= get<any[]>('scores.json')).then(how).catch(() => { file = null; return null; });
let p: Promise<Scores | null> | null = null;
/** Null where there is no such file: a copy of the season from before 2026-12-22. */
export const loadScores = () => (p ??= read(readScores).then((s) => { if (!s) p = null; return s; }));
export const loadSides = () => read(readSides);
