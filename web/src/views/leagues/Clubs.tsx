/** Club by club: a league's clubs as a table that sorts; a name opens the club's own page (ClubPage.tsx). */
import type { CSSProperties } from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId, Role } from '../../out.ts';
import { SKILLS } from '../../out.ts';
import { slides } from '../../spatial/core/hold.ts';
import { cards } from '../../ui/cards.ts';
import { fmt } from '../../ui/primitives.tsx';
import { UNSTEADY } from './club.ts';
import { signed2 } from './Even.tsx';
import type { Ends } from './ends.ts';
import type { Club, Strength } from './figures.ts';
import { avg, spreadOf } from './figures.ts';
import { FIN } from './finish.ts';
import type { OfPlayer } from './made.ts';
import { monthsOf, placesFor, playedOf, playersOf, struckOf } from './made.ts';
import type { Opened } from './MadeOf.tsx';
import { MadeOf } from './MadeOf.tsx';
import { usePoint, walk } from './point.tsx';

export interface Col { id: string; head: string; title: string; get: (c: Club) => number; f: (v: number) => string; tint?: boolean; /** Shown, and no order made of it. */ loose?: boolean; /** The same, as one player has it: where a club's is the average of theirs. */ of?: OfPlayer }
const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const sum = (c: Club, k: 'gls' | 'xg' | 'sh') => c.rows.reduce((t, r) => t + (r.totals?.[k] ?? NaN), 0);

/** What the clubs are told by: the scores this season, the finishing in any other. */
export function columns(clubs: readonly Club[], strong: ReadonlyMap<string, Strength> | null, scored: boolean, nBest: number): Col[] {
    const best: Col = { id: 'best', head: `Top ${nBest}`, title: `Players among the best ${nBest}`, get: (c) => c.best, f: String };
    if (scored) return [
      best,
      ...(strong ? [{ id: 'xgd', head: 'xG diff', title: 'Expected goals less the other side’s, a game', get: (c: Club) => strong.get(c.name)?.v ?? NaN, f: signed2 }] : []),
      { id: 'all', head: 'All', title: 'Overall', get: (c) => c.all, f: n1, tint: true, of: (r) => r.all },
      ...SKILLS.map((l) => ({ id: l.id as string, head: l.col, title: l.i === FIN ? 'Finishing: its goals against what its chances were worth' : l.name, get: (c: Club) => c.s[l.i], f: n1, tint: !UNSTEADY.includes(l.id), loose: UNSTEADY.includes(l.id), of: l.i === FIN ? undefined : (r: Ranked) => r.o?.s[l.i] })),
    ];
    const totals = clubs.some((c) => c.rows.some((r) => r.totals));
    return [
      best,
      { id: 'all', head: 'FES', title: 'Average finishing score of its players here', get: (c) => c.all, f: fmt.fes, tint: true },
      ...(totals ? [
        { id: 'gls', head: 'Goals', title: 'Goals by its players here', get: (c: Club) => sum(c, 'gls'), f: (v: number) => String(Math.round(v)) },
        { id: 'xg', head: 'xG', title: 'Their expected goals', get: (c: Club) => sum(c, 'xg'), f: fmt.xg },
        { id: 'gmx', head: 'G − xG', title: 'Goals less expected goals', get: (c: Club) => sum(c, 'gls') - sum(c, 'xg'), f: fmt.signed, tint: true },
        { id: 'conv', head: 'Conv.', title: 'Goals a shot', get: (c: Club) => sum(c, 'gls') / sum(c, 'sh'), f: fmt.rate, tint: true },
      ] : []),
    ];
}

interface Asked { k: Club; c: string }
type On = ReturnType<typeof usePoint<Asked>>['on'];
/** One club's row. Drawn again only when it is its own score that is pointed at, or no longer. */
const Row = memo(function Row({ k, cols, sort, tint, opens, on, stop, open, pop, openClub, side, send }: {
  k: Club; cols: readonly Col[]; sort: Col; tint: (c: Col, k: Club) => CSSProperties | undefined;
  /** The columns that open (MadeOf.tsx), and what a number of theirs listens for. */
  opens: ReadonlyMap<string, Opened>;
  on: On | null;
  /** The Tab key stops here, at the first of them. */
  stop: boolean;
  /** The column of this row whose card is up, and that card. */
  open: string | null; pop?: string; openClub: (c: string) => void;
  /** Which of the two side by side it is (Two.tsx); null is neither, and undefined where there is no such section. */
  side?: 0 | 1 | null; send: (c: string, name: DOMRect) => void;
}) {
  const first = cols.find((c) => opens.has(c.id));
  const point = (c: Col) => {
    if (!on || !opens.has(c.id) || !Number.isFinite(c.get(k))) return undefined;
    // a press is the row's, and opens the club
    const { onClick: _, ...hover } = on(`${k.name}|${c.id}`, { k, c: c.id });
    return { ...hover, 'data-mark': `${k.name}|${c.id}`, 'data-open': c.id === open ? '' : undefined, tabIndex: stop && c === first ? 0 : -1, 'aria-describedby': c.id === open ? pop : undefined };
  };
  return (
    <tr className={k.thin ? 'thin' : undefined} onClick={() => openClub(k.name)}>
      <th scope="row" className="club"><button type="button" onClick={(e) => { e.stopPropagation(); openClub(k.name); }}>{k.name}</button>
        {side !== undefined && (
          <button type="button" className="lx-plus" tabIndex={-1} data-side={side ?? undefined} aria-label={side === null ? `Put ${k.name} side by side with another club` : `${k.name} is one of the two side by side: see them`} title={side === null ? 'Put it side by side' : 'See the two side by side'}
            onClick={(e) => { e.stopPropagation(); send(k.name, e.currentTarget.parentElement!.querySelector('button')!.getBoundingClientRect()); }}>
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d={side === null ? 'M8 3v10M3 8h10' : 'M3 8.5l3.2 3.2L13 4.6'} /></svg>
          </button>
        )}</th>
      {cols.map((c) => <td key={c.id} className={`num${c === sort ? ' by' : ''}${c.loose ? ' loose' : ''}`} style={tint(c, k)} {...point(c)}>{c.f(c.get(k))}</td>)}
    </tr>
  );
});

/** Who counts as one of the best: them, and how to say it; and what each club of this league would have if they were spread evenly. */
export interface Best { ids: ReadonlySet<string>; which: string; share: number }
export function Clubs({ clubs, strong, ends, by, best, roles, openClub, two, send }: { clubs: Club[]; strong: ReadonlyMap<string, Strength> | null; /** The league's matches from both sides, where there are any. */ ends: readonly Ends[] | null; by: LensId | null; best: Best; /** The positions, where the clubs have the eight scores. */ roles: readonly Role[] | null; openClub: (c: string) => void; /** The two side by side, where that section is; and a club sent there from its row. */ two?: readonly string[]; send?: (c: string, name: DOMRect) => void }) {
  const cols = useMemo(() => columns(clubs, strong, by !== null, best.ids.size), [clubs, strong, by, best]);
  const [picked, setPicked] = useState<string | null>(null);
  const sort = cols.find((c) => c.id === picked) ?? cols.find((c) => c.id === by && !c.loose) ?? cols.find((c) => c.id === 'all')!;
  // a club with too few players here goes under the ones that can be placed
  const rows = useMemo(() => [...clubs].sort((a, b) => Number(a.thin) - Number(b.thin) || (sort.get(b) || -99) - (sort.get(a) || -99)), [clubs, sort]);
  const scale = useMemo(() => new Map(cols.map((c) => { const v = clubs.filter((k) => !k.thin).map(c.get); return [c.id, { m: avg(v), sd: spreadOf(v) || 1 }]; })), [clubs, cols]);
  const tint = useMemo(() => (c: Col, k: Club) => {
    if (!c.tint || k.thin || !Number.isFinite(c.get(k))) return undefined;
    const s = scale.get(c.id)!;
    const z = Math.max(0, Math.min(2, (c.get(k) - s.m) / s.sd));
    return z > 0.25 ? { background: `color-mix(in srgb, var(--gold) ${Math.round(z * 19)}%, transparent)` } : undefined;
  }, [scale]);
  // a number opens into what it is made of (MadeOf.tsx)
  const wanted = roles !== null && cards('club-scores');
  const opens = useMemo(() => new Map(!wanted ? [] : cols.flatMap((c): [string, Opened][] => {
    const n = { of: c.get, f: c.f, loose: c.loose };
    if (c.of) return [[c.id, { ...n, into: 'players', title: c.title, ofPlayer: c.of, usual: scale.get(c.id)!.m, places: placesFor(clubs.map((k) => playersOf(k, c.of!)), roles.length) }]];
    if (c.id === 'best') return [[c.id, { ...n, into: 'best', title: c.title, ...best }]];
    const months = ends ? monthsOf(ends) : [];
    if (c.id === 'fin') return [[c.id, { ...n, into: 'goals', title: 'Finishing', months, places: placesFor(clubs.map((k) => struckOf(k.fin?.games ?? [], months)), months.length) }]];
    if (c.id !== 'xgd' || !ends) return [];
    return [[c.id, { ...n, into: 'matches', title: 'xG difference a match', ends: new Map(ends.map((e) => [e.name, e])), months, places: placesFor(ends.map((e) => playedOf(e, months)), months.length) }]];
  })), [wanted, cols, scale, clubs, roles, ends, best]);
  const { box, on, tip, hide, item, pop } = usePoint<Asked>({ sides: ['right', 'left', 'above', 'below'], gap: 14 });
  useEffect(() => (wanted && box.current ? slides(box.current) : undefined), [wanted, box]);
  // the first of these does all the later ones do, and the rows need not be drawn again for a new one
  const [point, go] = [useRef(on).current, useRef(openClub)];
  go.current = openClub;
  const toClub = useRef((c: string) => go.current(c)).current;
  const toTwo = useRef(send);
  toTwo.current = send;
  const sends = useRef((c: string, name: DOMRect) => toTwo.current?.(c, name)).current;
  if (!rows.length) return <p className="empty">No clubs on these filters.</p>;
  return (
    <div className={`lx-clubs${two ? ' plus' : ''}`}>
      <p className="hint lx-slide">Slide the table sideways for the other scores.</p>
      <div className="lx-scroll" tabIndex={0} role="region" aria-label="Clubs" ref={box}>
        <table role={wanted ? 'grid' : undefined} onKeyDown={wanted ? (e) => { if (e.key === 'Escape') hide(); else walk(e, opens.size); } : undefined}>
          <thead><tr>
            <th scope="col" className="club">Club</th>
            {cols.map((c) => (
              <th key={c.id} scope="col" aria-sort={c === sort ? 'descending' : undefined}>{c.loose ? <span title={`${c.title}: changes too much from match to match to put clubs in order by`}>{c.head}*</span>
                : <button type="button" title={c.title} aria-label={`Sort by ${c.title}`} onClick={() => setPicked(c.id)}>{c.head}</button>}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((k, i) => <Row key={k.name} k={k} cols={cols} sort={sort} tint={tint} opens={opens} on={wanted ? point : null} stop={i === 0} open={item?.k === k ? item.c : null} pop={pop} openClub={toClub} send={sends} side={two && (two.includes(k.name) ? (two.indexOf(k.name) as 0 | 1) : null)} />)}
          </tbody>
        </table>
      </div>
      {cols.some((c) => c.loose) && <p className="hint">* A club’s duels change so much from match to match that an order made of them would be mostly chance.</p>}
      {clubs.some((c) => c.fin) && <p className="hint">Finishing is not an average of the players: it is {clubs.some((c) => c.fin?.games) ? 'the club’s goals' : 'the goals of the players listed'} against what the chances were worth, with own goals left out. It says what has happened, not what comes next: clubs above their chances in half of their matches were hardly likelier than the others to be above them in the rest.</p>}
      {wanted && tip(({ k, c }) => (opens.has(c) ? <MadeOf club={k} it={opens.get(c)!} clubs={clubs} roles={roles} /> : null), true)}
    </div>
  );
}
