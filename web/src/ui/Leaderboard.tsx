/**
 * The leaderboard (Round R). A dense, calm table on desktop, a list below
 * 768 px. FES as number + bar, the four components as micro-bars, the
 * few-shots mark, sortable columns, "show more" instead of pages, arrow keys
 * to move, Enter to open. Selection is shared with the chart.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import { FesBar, FewShots, fmt, LeagueTag, MicroBars } from './primitives.tsx';

type SortKey = 'rank' | 'name' | 'gls' | 'xg' | 'sh' | 'gmx' | 'pct';
const STEP = 25;

export function Leaderboard({ rows, selected, onSelect, live: hasTotals, compact }: {
  rows: readonly Ranked[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** 2025/26: totals exist. */
  live: boolean;
  /** A player is open beside the table: keep rank, player, FES and percentile only. */
  compact?: boolean;
}) {
  const live = hasTotals && !compact;
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'rank', desc: false });
  const [shown, setShown] = useState(STEP);
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => setShown(STEP), [rows]);

  const sorted = useMemo(() => {
    const get: Record<SortKey, (r: Ranked) => number | string> = {
      rank: (r) => r.rank, name: (r) => r.name, pct: (r) => r.pct,
      gls: (r) => r.totals?.gls ?? 0, xg: (r) => r.totals?.xg ?? 0, sh: (r) => r.totals?.sh ?? 0,
      gmx: (r) => r.totals?.gMinusXg ?? 0,
    };
    const g = get[sort.k];
    return [...rows].sort((a, b) => {
      const x = g(a);
      const y = g(b);
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - (y as number);
      return sort.desc ? -c : c;
    });
  }, [rows, sort]);

  // the selected row stays visible: grow the list to reach it
  useEffect(() => {
    if (!selected) return;
    const at = sorted.findIndex((r) => r.key === selected);
    if (at >= shown) setShown(Math.ceil((at + 1) / STEP) * STEP);
  }, [selected, sorted]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = sorted.slice(0, shown);
  const head = (k: SortKey, label: string, cls?: string, title?: string) => {
    const on = sort.k === k;
    return (
      <th className={cls} aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : 'none'} scope="col">
        <button type="button" title={title} onClick={() => setSort((s) => (s.k === k
          ? { k, desc: !s.desc } : { k, desc: k !== 'rank' && k !== 'name' }))}>
          {label}{on ? (sort.desc ? ' ↓' : ' ↑') : ''}
        </button>
      </th>
    );
  };
  const move = (e: React.KeyboardEvent<HTMLTableRowElement>, key: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(key);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const tr = (e.key === 'ArrowDown' ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling) as HTMLElement | null;
      tr?.focus();
    }
  };

  if (!rows.length) return <p className="empty">No players match these filters.</p>;

  return (
    <div className="board">
      <table className="lb">
        <thead>
          <tr>
            {head('rank', '#', 'n')}
            {head('name', 'Player', 'l')}
            {!compact && <th scope="col" className="c"><span className="th" title="The four components: overperformance, shot selection, conversion, big chances">Make-up</span></th>}
            {head('rank', 'FES', 'fes', 'Finishing efficiency, 0-10 within this view')}
            {live && head('gls', 'G', 'n', 'Goals')}
            {live && head('xg', 'xG', 'n', 'Expected goals')}
            {live && head('gmx', 'G−xG', 'n', 'Goals minus xG')}
            {live && head('sh', 'Sh', 'n', 'Shots')}
            {head('pct', 'Pctl', 'n', 'Percentile within this view')}
          </tr>
        </thead>
        <tbody ref={body}>
          {visible.map((r) => (
            <tr key={r.key} tabIndex={0} aria-selected={r.key === selected}
              className={r.rank <= 10 ? 'top' : undefined}
              onClick={() => onSelect(r.key)} onKeyDown={(e) => move(e, r.key)}>
              <td className="n rank">{r.rank}</td>
              <td className="l">
                <div className="who">
                  <span className="name">{r.name}<FewShots sh={r.totals?.sh} /></span>
                  <span className="club">{r.squad} · <LeagueTag league={r.league} /></span>
                </div>
              </td>
              {!compact && <td className="c"><MicroBars c={r.comps} /></td>}
              <td className="fes"><FesBar v={r.fes} /></td>
              {live && <td className="n">{r.totals!.gls}</td>}
              {live && <td className="n">{fmt.xg(r.totals!.xg)}</td>}
              {live && <td className="n">{fmt.signed(r.totals!.gMinusXg)}</td>}
              {live && <td className="n">{r.totals!.sh}</td>}
              <td className="n">{fmt.pct(r.pct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ol className="lb-list" aria-label="Players">
        {visible.map((r) => (
          <li key={r.key}>
            <button type="button" aria-current={r.key === selected ? 'true' : undefined} onClick={() => onSelect(r.key)}>
              <span className="num rank">{r.rank}</span>
              <span className="who">
                <span className="name">{r.name}<FewShots sh={r.totals?.sh} /></span>
                <span className="club">{r.squad} · <LeagueTag league={r.league} />
                  {r.totals && <span className="num"> · {r.totals.gls} G · {fmt.xg(r.totals.xg)} xG</span>}</span>
              </span>
              <FesBar v={r.fes} />
            </button>
          </li>
        ))}
      </ol>
      <div className="lb-foot">
        <p className="kicker num">{Math.min(shown, rows.length)} of {rows.length}</p>
        {shown < rows.length && (
          <button type="button" className="pill" onClick={() => setShown((s) => s + STEP)}>Show {Math.min(STEP, rows.length - shown)} more</button>
        )}
      </div>
    </div>
  );
}
