/**
 * The board of Inchstone: FES's leaderboard (Leaderboard.tsx) with a
 * column for each score. Press a heading to rank by that score, again to turn
 * the list over; a row lights its player up in every chart beside it.
 * Those with too few minutes to rank have a list of their own under it
 * (FewBoard.tsx), in the same rows.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { LENSES, SHORT, SKILLS } from '../out.ts';
import { setHot, useIsHot } from '../charts/link.ts';
import { FindNote } from './Missing.tsx';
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

export const Row = memo(function Row({ r, on, by, onSelect }: { r: Ranked; on: boolean; by: LensId; onSelect: (key: string) => void }) {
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
    <tr tabIndex={0} aria-selected={on} className={`${top(r) ? 'top' : ''}${hot ? ' hot' : ''}`.trim() || undefined}
      onClick={() => onSelect(r.key)} onKeyDown={move} onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot(r.key); }}
      onPointerLeave={() => setHot(null)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHot(r.key); }} onBlur={() => setHot(null)}>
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
      <button type="button" aria-current={on ? 'true' : undefined} onClick={() => onSelect(r.key)}>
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

export function OutBoard({ rows, query, elsewhere, word, selected, onSelect, by, setBy }: {
  rows: readonly Ranked[]; query?: string;
  /** Whom the search finds that this list leaves out. */
  elsewhere?: { key: string; name: string; where: string; go: () => void }[];
  /** What the search itself has to say. */
  word?: string;
  selected: string | null;
  /** The player pressed, and everyone on the list as it stands, in order. */
  onSelect: (key: string, order: string[]) => void;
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
    if (!selected) return;
    const at = sorted.findIndex((r) => r.key === selected);
    if (at >= shown) setShown(Number.isFinite(STEP) ? Math.ceil((at + 1) / STEP) * STEP : Infinity);
  }, [selected, sorted]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = useRef<(key: string) => void>(() => undefined);
  pick.current = (key) => onSelect(key, sorted.map((r) => r.key));
  const [select] = useState(() => (key: string) => pick.current(key));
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
        <button type="button" title={`${l.name}: ${l.what}. Press to rank by it.`} aria-label={l.name}
          onClick={() => { if (l.id !== by) setBy(l.id); else if (byName) setByName(false); else setFlip((f) => !f); }}>{l.col}{on ? arrow : ''}</button>
      </th>
    );
  };
  return (
    <div className="board outboard">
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
          {visible.map((r) => <Row key={r.key} r={r} on={r.key === selected} by={by} onSelect={select} />)}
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
