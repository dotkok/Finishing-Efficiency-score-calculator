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

let p: Promise<Scores | null> | null = null;
/** Null where there is no such file: a copy of the season from before 2026-12-22. */
export const loadScores = () => (p ??= get<any[]>('scores.json').then(readScores).catch(() => { p = null; return null; }));
