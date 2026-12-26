/**
 * Every league at a glance: a table where there is room for one, and on a
 * phone a card a league (spatial/components/Deck.tsx) where the page has them.
 * A number of a league opens into its clubs, where `into` has it.
 */
import type { MouseEvent } from 'react';
import { Deck } from '../../spatial/components/Deck.tsx';
import { LEAGUE_ABBR } from '../../model.ts';
import { standsAt } from './five.ts';
import type { Held } from './held.tsx';
import { Reads } from './held.tsx';
import type { Into } from './LeagueMade.tsx';
import { LeagueMade } from './LeagueMade.tsx';
import { usePoint, walk } from './point.tsx';

/** One of the figures: every league's, how it is written, and how its two ends read. */
export interface Line { id: string; name: string; v: ReadonlyMap<string, number>; f: (v: number) => string; words: { top: string; low: string; by?: string } }
export interface GlanceProps {
  leagues: readonly string[]; unit: string;
  /** How many of the best, of how many, and an even share for its number of clubs. */
  n: number; has: ReadonlyMap<string, number>; even: ReadonlyMap<string, number>;
  clubs: ReadonlyMap<string, number>; players: ReadonlyMap<string, number>;
  lines: readonly Line[];
  /** What each stands out for; null when that is not known here. */
  known: ((lg: string) => string) | null;
  open: (lg: string) => void;
  /** By the id of a figure, or 'best'; null where the numbers have no card. */
  into: ReadonlyMap<string, Into> | null;
  /** On a phone, the cards: which way they are laid out, and which league is in front. */
  deck: { how: Held<'pack' | 'row'>; at: string; onAt: (lg: string) => void } | null;
}
type Asked = { lg: string; id: string };

export function Glance(props: GlanceProps) {
  const { leagues, unit, n, has, even, clubs, players, lines, known, open, into, deck } = props;
  const p = usePoint<Asked>({ sides: deck ? ['above', 'below'] : ['below', 'above'], gap: 8 });
  const places = Math.max(...clubs.values());
  /** What a number listens for, where it opens. `go` is what a press does there. */
  const opens = (lg: string, id: string, go?: () => void) => {
    if (!into?.has(id)) return {};
    const { onClick, ...rest } = p.on(`${lg}|${id}`, { lg, id }, go);
    // a tap that only asks is not the row's
    return { 'data-mark': '', 'aria-describedby': p.id === `${lg}|${id}` ? p.pop : undefined, ...rest, onClick: (e: MouseEvent) => { e.stopPropagation(); onClick(e); } };
  };
  const tip = into && p.tip((a) => (into.has(a.id) ? <LeagueMade league={a.lg} it={into.get(a.id)!} places={places} /> : null), true);
  const top = Math.max(...has.values(), ...even.values());

  if (deck) return (
    <div ref={p.box}>
      <Reads of={deck.how}>{(how) => (
        <Deck label="The leagues, a card each" look={how} at={deck.at} onAt={deck.onAt} onSlide={p.hide} cards={leagues.map((l) => ({
          id: l, name: l, short: LEAGUE_ABBR[l] ?? l, figure: `${has.get(l)} of ${n}`,
          body: (
            <div className="lx-face">
              <h3>{l}</h3>
              <p className="sub">{clubs.get(l)} clubs, {players.get(l)} players</p>
              <p className="most" {...asks(l, 'best')}><b className="num">{has.get(l)}</b> of the best {n} players</p>
              <dl>{lines.map((x) => (
                <div key={x.id} {...asks(l, x.id)}>
                  <dt>{x.name}</dt><dd className="num">{x.f(x.v.get(l) ?? NaN)}</dd>
                  <dd className="sub">{standsAt(x.v, l, x.f, x.words)}</dd><dd><Ticks v={x.v} lg={l} /></dd>
                </div>
              ))}</dl>
              {known && <p className="say"><b>Stands out for</b> {known(l) || 'nothing beyond chance'}</p>}
              <button type="button" className="pill" onClick={() => open(l)}>Open {l}</button>
            </div>
          ),
        }))} />
      )}</Reads>
      {tip}
    </div>
  );
  /** In a card a number is reached by itself; in the table it is a cell of the grid. */
  function asks(l: string, id: string) { return into?.has(id) ? { tabIndex: 0, ...opens(l, id) } : {}; }

  const across = into ? ['best', ...lines.map((x) => x.id)].filter((id) => into.has(id)) : [];
  const cell = (l: string, id: string) => (into?.has(id) ? { tabIndex: l === leagues[0] && id === across[0] ? 0 : -1, ...opens(l, id, () => open(l)) } : {});
  const table = (
    <table className="lx-glance" role={across.length ? 'grid' : undefined} onKeyDown={across.length ? (e) => { if (e.key === 'Escape') p.hide(); else walk(e, across.length); } : undefined}>
      <thead><tr>
        <th scope="col">{unit === 'league' ? 'League' : 'Competition'}</th><th scope="col">Of the best {n}</th>
        {lines.map((x) => <th key={x.id} scope="col">{x.name}</th>)}{known && <th scope="col">Stands out for</th>}
      </tr></thead>
      <tbody>
        {leagues.map((l, i) => (
          <tr key={l} data-lg={i} onClick={() => open(l)}>
            <th scope="row"><button type="button" onClick={(e) => { e.stopPropagation(); open(l); }}>{l}</button><small>{clubs.get(l)} clubs, {players.get(l)} players</small></th>
            <td data-l={`Of the best ${n}`} {...cell(l, 'best')}><span className="has"><b className="num">{has.get(l)}</b><span className="bar" aria-hidden="true"><i style={{ width: `${(100 * (has.get(l) ?? 0)) / top}%` }} /><s style={{ left: `${(100 * (even.get(l) ?? 0)) / top}%` }} /></span></span></td>
            {lines.map((x) => <td key={x.id} data-l={x.name} className="num" {...cell(l, x.id)}>{x.f(x.v.get(l) ?? NaN)}</td>)}
            {known && <td data-l="Stands out for" className="say">{known(l).replace(/^./, (c) => c.toUpperCase()) || 'Nothing beyond chance'}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return tip ? <div ref={p.box}>{table}{tip}</div> : table;
}

/** Where the league is among the others, on one short line. */
function Ticks({ v, lg }: { v: ReadonlyMap<string, number>; lg: string }) {
  const all = [...v].filter(([, x]) => Number.isFinite(x));
  const [lo, hi] = [Math.min(...all.map(([, x]) => x)), Math.max(...all.map(([, x]) => x))];
  const x = (q: number) => 5 + (hi > lo ? (q - lo) / (hi - lo) : 0.5) * 74;
  const me = v.get(lg);
  return (
    <svg width={84} height={14} aria-hidden="true">
      <line x1={5} x2={79} y1={7} y2={7} />
      {all.map(([l, q]) => l !== lg && <line key={l} className="t" x1={x(q)} x2={x(q)} y1={3} y2={11} />)}
      {me !== undefined && Number.isFinite(me) && <circle cx={x(me)} cy={7} r={4} />}
    </svg>
  );
}
