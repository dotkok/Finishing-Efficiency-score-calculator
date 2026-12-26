/** How a league's goals come, one small chart a figure, the leagues in the same order in each; with none chosen, the highest is in ink. */
import type { GoalFigures, Hands } from './figures.ts';

const pc = (v: number) => `${Math.round(v * 100)}%`;
export interface GoalCard { id: string; name: string; what: string; f: (v: number) => string; get: (lg: string) => number }
export function goalCards(goals: ReadonlyMap<string, GoalFigures>, hands: ReadonlyMap<string, Hands> | null, /** Goals a match from the results, own goals and all, where there are results. */ results: ReadonlyMap<string, number> | null = null): GoalCard[] {
  const g = (k: keyof GoalFigures) => (lg: string) => goals.get(lg)?.[k] ?? NaN;
  const all: GoalCard[] = [
    { id: 'gm', name: 'Goals a match', what: 'Both sides together', f: (v) => v.toFixed(2), get: results ? (lg) => results.get(lg) ?? NaN : g('goalsAMatch') },
    { id: 'sm', name: 'Shots a match', what: 'Both sides together', f: (v) => v.toFixed(1), get: g('shotsAMatch') },
    { id: 'xs', name: 'How good a shot is', what: 'Expected goals a shot', f: (v) => v.toFixed(3), get: g('xgAShot') },
    { id: 'cl', name: 'From close in', what: 'Goals from inside 12 m', f: pc, get: g('close') },
    { id: 'fa', name: 'From range', what: 'Goals from 18 m or more', f: pc, get: g('far') },
    { id: 'he', name: 'Headed in', what: 'Share of the goals', f: pc, get: g('headers') },
    { id: 'st', name: 'Corners and free kicks', what: 'Share of the goals', f: pc, get: g('setPieces') },
    { id: 'pe', name: 'Penalties', what: 'Share of the goals', f: pc, get: g('pens') },
    ...(hands ? [
      { id: 'ha', name: 'Players in the move', what: 'Outfield players a goal, no penalties', f: (v: number) => v.toFixed(2), get: (lg: string) => hands.get(lg)?.hands ?? NaN },
    ] : []),
  ];
  return all;
}

export function Goals({ cards, leagues, a, b }: { cards: GoalCard[]; leagues: string[]; a?: string | null; b?: string | null }) {
  return (
    <div className="lx-goals">
      {cards.filter((c) => leagues.some((lg) => Number.isFinite(c.get(lg)))).map((c) => {
        const top = Math.max(...leagues.map(c.get).filter(Number.isFinite));
        return (
          <figure key={c.id}>
            <figcaption>{c.name}<small>{c.what}</small></figcaption>
            <dl>
              {leagues.map((lg, li) => {
                const v = c.get(lg);
                return (
                  <div key={lg} data-lg={a ? undefined : li} className={lg === a ? 'a' : lg === b || (!a && v === top) ? 'b' : undefined}>
                    <dt>{lg}</dt>
                    <dd><span className="bar" aria-hidden="true">{Number.isFinite(v) && <i style={{ width: `${(100 * v) / top}%` }} />}</span><span className="num">{Number.isFinite(v) ? c.f(v) : 'too few'}</span></dd>
                  </div>
                );
              })}
            </dl>
          </figure>
        );
      })}
    </div>
  );
}
