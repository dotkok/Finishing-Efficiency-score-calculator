/**
 * The board of Inchstone: FES's leaderboard (Leaderboard.tsx) with a
 * column for each score. Press a heading to rank by that score, again to turn
 * the list over; a row lights its player up in every chart beside it.
 * Those with too few minutes to rank have a list of their own under it
 * (FewBoard.tsx), in the same rows.
 */
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { LENSES, SHORT, SKILLS } from '../out.ts';
import { easeHot, setHot, useHot, useIsHot } from '../charts/link.ts';
import type { Follower } from '../spatial/core/spring.ts';
import { ALONG, follow } from '../spatial/core/spring.ts';
import { FindNote } from './Missing.tsx';
import { cards } from './cards.ts';
import { askRow, askScore, leave, peek } from './preview/peek.ts';
import { FesBar, LeagueTag, Segmented } from './primitives.tsx';

/** The feed's own position; where it only says "midfielder", the one worked out from where they play. */
export function Tag({ r }: { r: Ranked }) {
  const o = r.o!;
  return o.tag
    ? <span className="ptag" title={o.also.length ? `Listed as ${o.tag}, also ${o.also.join(', ')}` : `Listed as ${o.tag}`}>{o.tag}</span>
    : <span className="ptag out" title="The data gives no exact position, so this is worked out from where they play">{SHORT[o.role]}</span>;
}
const num = (v: number | null | undefined, dp = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(dp));
const val = (r: Ranked, l: (typeof LENSES)[number]) => (l.id === 'all' ? r.all : r.o!.s[l.i]);

/** The first figure on a row: their place, or their minutes where there is no place to give. */
const First = ({ r }: { r: Ranked }) => (r.few ? <>{Math.round(r.o!.c.min)}<span className="sr"> minutes</span></> : <>{r.rank}{r.mix && <span className="mixp">{r.mix}</span>}</>);
const top = (r: Ranked) => !r.few && r.rank <= 10;

export const Row = memo(function Row({ r, on, second, by, onSelect }: { r: Ranked; on: boolean; /** Pinned beside the one chosen. */ second?: boolean; by: LensId; onSelect: (key: string) => void }) {
  const hot = useIsHot(r.key);
  const move = (e: React.KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(r.key);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const tr = (e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling) as HTMLElement | null;
      tr?.focus();
    }
  };
  return (
    <tr tabIndex={0} data-k={r.key} aria-selected={on} className={`${top(r) ? 'top' : ''}${hot ? ' hot' : ''}${second ? ' second' : ''}`.trim() || undefined}
      onClick={() => onSelect(r.key)} onKeyDown={move} onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot(r.key); if (cards('board-players')) askRow.enter(r.key, e); }} onPointerMove={cards('board-players') ? (e) => askRow.move(r.key, e) : undefined}
      onPointerLeave={() => { if (peek.open()?.keyed) return; easeHot(); leave(); }} onBlur={() => { setHot(null); peek.out(); }}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) { setHot(r.key); if (cards('board-players')) peek.now({ kind: 'player', key: r.key, from: 'row', el: e.currentTarget, keyed: true }); } }}>
      <td className="n rank"><First r={r} /></td>
      <td className="l">
        <div className="who">
          <span className="name">{r.name}</span>
          <span className="club"><Tag r={r} />{r.squad} · <LeagueTag league={r.league} short /></span>
        </div>
      </td>
      {LENSES.map((l) => {
        const v = val(r, l);
        return l.id === by
          ? <td key={l.id} className="fes"><FesBar v={l.id === 'fin' ? r.fes : v ?? NaN} dp={l.id === 'fin' ? 2 : 1} /></td>
          : <td key={l.id} className={`n${(v ?? 0) >= 8 ? ' g' : ''}`}>{num(v)}</td>;
      })}
    </tr>
  );
});

/** The same row on a phone. */
export function Item({ r, on, by, onSelect }: { r: Ranked; on: boolean; by: LensId; onSelect: (key: string) => void }) {
  return (
    <li>
      <button type="button" aria-current={on ? 'true' : undefined} onClick={() => onSelect(r.key)}
        {...(cards('board-players') && { onPointerEnter: (e: React.PointerEvent) => askRow.enter(r.key, e), onPointerMove: (e: React.PointerEvent) => askRow.move(r.key, e), onPointerLeave: leave })}>
        <span className="num rank"><First r={r} /></span>
        <span className="who">
          <span className="name">{r.name}</span>
          <span className="club"><Tag r={r} />{r.squad} · <LeagueTag league={r.league} short /></span>
          <span className="six" aria-hidden="true">{SKILLS.map((l) => <i key={l.id} className={l.id === by ? 'on' : undefined} style={{ height: `${Math.max(1, (r.o!.s[l.i] ?? 0) * 1.6)}px` }} />)}</span>
        </span>
        <FesBar v={r.fes} dp={by === 'fin' ? 2 : 1} />
      </button>
    </li>
  );
}

/**
 * The slip of paper under the row being pointed at. There is one for the whole
 * list: it slides from row to row, and the rows themselves never move, so the
 * columns stay in line. Pointed at from the chart, it goes to that player's
 * row if the list is showing it.
 */
function Lift({ list }: { list: React.RefObject<HTMLDivElement | null> }) {
  const hot = useHot();
  const slip = useRef<HTMLElement>(null);
  const to = useRef<Follower | null>(null);
  const tall = useRef(0);
  useLayoutEffect(() => {
    const row = hot ? list.current?.querySelector<HTMLElement>(`tr[data-k="${CSS.escape(hot)}"]`) : null;
    const up = row && row.offsetParent ? row : null;
    to.current ??= follow([0, 0, 0], ([y, h, on]) => {
      const el = slip.current;
      if (!el) return;
      el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0) scale(${(0.985 + 0.015 * on).toFixed(4)})`;
      // rows are nearly all as tall as each other, and a new height is a new layout
      if (Math.abs(h - tall.current) > 0.5) el.style.height = `${(tall.current = h)}px`;
      el.style.opacity = on.toFixed(3);
    }, { pace: ALONG, near: 0.01 });
    const [y, h, on] = to.current.now();
    if (!up) return to.current.to([y, h, 0]);
    // it comes up where it is asked for, and only slides once it is up
    if (on < 0.05) to.current.to([up.offsetTop, up.offsetHeight, on], true);
    to.current.to([up.offsetTop, up.offsetHeight, 1]);
  }, [hot, list]);
  useEffect(() => () => to.current?.stop(), []);
  return <i ref={slip} className="lift" aria-hidden="true" />;
}

export function OutBoard({ rows, query, elsewhere, word, selected, second, reach = true, onSelect, onPress, by, setBy }: {
  rows: readonly Ranked[]; query?: string;
  /** Whom the search finds that this list leaves out. */
  elsewhere?: { key: string; name: string; where: string; go: () => void }[];
  /** What the search itself has to say. */
  word?: string;
  selected: string | null;
  /** Pinned beside the one chosen. */
  second?: string | null;
  /** Grow the list until it shows whoever is chosen. */
  reach?: boolean;
  /** The player pressed, and everyone on the list as it stands, in order. */
  onSelect: (key: string, order: string[]) => void;
  /** What pressing a row of the table does, where that is not the same: the page beside it can answer. */
  onPress?: (key: string, order: string[]) => void;
  by: LensId; setBy: (l: LensId) => void;
}) {
  const [flip, setFlip] = useState(false);
  const [byName, setByName] = useState(false);
  const [page, setPage] = useState('25');
  const STEP = page === 'all' ? Infinity : Number(page);
  const [shown, setShown] = useState(STEP);
  useEffect(() => setShown(STEP), [rows, STEP]);
  useEffect(() => {
    setFlip(false);
    setByName(false);
  }, [by]);
  const sorted = useMemo(() => {
    const s = byName ? [...rows].sort((a, b) => a.name.localeCompare(b.name)) : [...rows];
    return flip ? s.reverse() : s;
  }, [rows, flip, byName]);
  // the selected row stays visible: grow the list to reach it
  useEffect(() => {
    if (!selected || !reach) return;
    const at = sorted.findIndex((r) => r.key === selected);
    if (at >= shown) setShown(Number.isFinite(STEP) ? Math.ceil((at + 1) / STEP) * STEP : Infinity);
  }, [selected, sorted, reach]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useRef<(key: string) => void>(() => undefined);
  pick.current = (key) => onSelect(key, sorted.map((r) => r.key));
  const [select] = useState(() => (key: string) => pick.current(key));
  const press = useRef(pick.current);
  press.current = (key) => (onPress ?? onSelect)(key, sorted.map((r) => r.key));
  const [pressed] = useState(() => (key: string) => press.current(key));
  const box = useRef<HTMLDivElement>(null);
  const visible = sorted.slice(0, shown);
  const other = elsewhere?.length ? (
    <p className="elsewhere hint">Not on this list: {elsewhere.map((e) => <button key={e.key} type="button" className="chip" onClick={e.go}>{e.name} <span className="why">{e.where}</span></button>)}</p>
  ) : null;
  if (!rows.length) {
    const t = query?.trim();
    return (
      <div className="empty outboard-none">
        {!t && <p>No players match these filters.</p>}
        {t && !word && <FindNote q={t} lead={`Nobody on this list matches “${t}”.`} />}
        {t && !word && <p className="small-only hint">Nobody on this list matches “{t}”.</p>}
        {word && <p className="word">{word}</p>}
      </div>
    );
  }
  const arrow = flip ? ' ↑' : ' ↓';
  const head = (l: (typeof LENSES)[number]) => {
    const on = l.id === by && !byName;
    return (
      <th key={l.id} scope="col" className={l.id === by ? 'fes' : 'n'} aria-sort={on ? (flip ? 'ascending' : 'descending') : 'none'}>
        <button type="button" title={onPress && cards('board-scores') ? undefined : `${l.name}: ${l.what}. Press to rank by it.`} aria-label={l.name}
          {...(onPress && cards('board-scores') && { ...askScore(l.id, 'head'), onBlur: () => peek.out(), onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) peek.now({ kind: 'score', key: l.id, from: 'head', el: e.currentTarget, keyed: true }); } })}
          onClick={() => { if (l.id !== by) setBy(l.id); else if (byName) setByName(false); else setFlip((f) => !f); }}>{l.col}{on ? arrow : ''}</button>
      </th>
    );
  };
  return (
    <div ref={box} className="board outboard lifts">
      <Lift list={box} />
      <table className="lb">
        <thead>
          <tr>
            <th scope="col" className="n"><span className="th" title={rows[0].mix ? 'Place among their own position, on the score chosen' : 'Rank within the position, on the score chosen'}>#</span></th>
            <th scope="col" className="l" aria-sort={byName ? (flip ? 'descending' : 'ascending') : 'none'}>
              <button type="button" onClick={() => { if (byName) setFlip((f) => !f); else { setByName(true); setFlip(false); } }}>Player{byName ? (flip ? ' ↓' : ' ↑') : ''}</button>
            </th>
            {LENSES.map(head)}
          </tr>
        </thead>
        <tbody>
          {visible.map((r) => <Row key={r.key} r={r} on={r.key === selected} second={r.key === second} by={by} onSelect={pressed} />)}
        </tbody>
      </table>
      <ol className="lb-list" aria-label="Players">
        {visible.map((r) => <Item key={r.key} r={r} on={r.key === selected} by={by} onSelect={select} />)}
      </ol>
      {word && <p className="word">{word}</p>}
      {other}
      <div className="lb-foot">
        <p className="kicker num">{Math.min(shown, rows.length)} of {rows.length}</p>
        <div className="lb-tools">
          {shown < rows.length && <button type="button" className="pill" onClick={() => setShown((s) => s + STEP)}>Show {Math.min(STEP, rows.length - shown)} more</button>}
          <Segmented label="Rows at a time" value={page} onChange={setPage} options={['25', '50', '100', 'all'].map((v) => ({ value: v, label: v === 'all' ? 'All' : v }))} />
        </div>
      </div>
    </div>
  );
}
