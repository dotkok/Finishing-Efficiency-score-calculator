/**
 * The leaderboard (Round R). A dense, calm table on desktop, a list below
 * 768 px. FES as number + bar, the four components as micro-bars, the
 * few-shots mark, sortable columns, "show more" instead of pages, arrow keys
 * to move, Enter to open. Selection is shared with the chart.
 * Round R2: rows per page (25 / 50 / 100 / all) and CSV export are back.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import { setHot, useIsHot } from '../charts/link.ts';
import { FindNote } from './Missing.tsx';
import { FesBar, FewShots, fmt, LeagueTag, MicroBars, Segmented } from './primitives.tsx';

type SortKey = 'rank' | 'name' | 'gls' | 'xg' | 'sh' | 'gmx' | 'pct';

/** The board as CSV: what is on screen, sorted as shown, every row. */
function toCsv(rows: readonly Ranked[]): string {
  const live = rows.some((r) => r.totals);
  const head = ['Rank', 'Player', 'Squad', 'League', 'FES', 'Percentile', 'WGP', 'SSQ', 'CE', 'BCC',
    ...(live ? ['Goals', 'xG', 'Goals - xG', 'Shots', 'Minutes'] : [])];
  const q = (v: string | number) => {
    const t = String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const n = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d) : '');
  const lines = rows.map((r) => [r.rank, r.name, r.squad, r.league, n(r.fes, 2), n(r.pct, 1),
    n(r.comps.WGP, 3), n(r.comps.SSQ, 3), n(r.comps.CE, 3), n(r.comps.BCC, 3),
    ...(r.totals ? [r.totals.gls, n(r.totals.xg, 2), n(r.totals.gMinusXg, 2), r.totals.sh, r.totals.time ?? ''] : [])].map(q).join(','));
  return [head.join(','), ...lines].join(String.fromCharCode(13, 10));
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([String.fromCharCode(0xfeff) + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One row: it lights up when its player is pointed at anywhere else, and lights them there. */
const Row = memo(function Row({ r, on, live, compact, onSelect }: {
  r: Ranked; on: boolean; live: boolean; compact?: boolean; onSelect: (key: string) => void;
}) {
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
    <tr tabIndex={0} aria-selected={on} className={`${r.rank <= 10 ? 'top' : ''}${hot ? ' hot' : ''}`.trim() || undefined}
      onClick={() => onSelect(r.key)} onKeyDown={move} onPointerEnter={(e) => { if (e.pointerType !== 'touch') setHot(r.key); }}
      onPointerLeave={() => setHot(null)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setHot(r.key); }} onBlur={() => setHot(null)}>
      <td className="n rank">{r.rank}</td>
      <td className="l">
        <div className="who">
          <span className="name">{r.name}<FewShots sh={r.totals?.sh} league={r.league} /></span>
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
  );
});

export function Leaderboard({ rows, query, selected, onSelect, live: hasTotals, compact, csvName }: {
  rows: readonly Ranked[];
  /** What is typed in the search: when it empties the list, the way back says so. */
  query?: string;
  selected: string | null;
  onSelect: (key: string) => void;
  /** 2025/26: totals exist. */
  live: boolean;
  /** A player is open beside the table: keep rank, player, FES and percentile only. */
  compact?: boolean;
  /** The export's file name. */
  csvName: string;
}) {
  const live = hasTotals && !compact;
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'rank', desc: false });
  const [page, setPage] = useState('25');
  const STEP = page === 'all' ? Infinity : Number(page);
  const [shown, setShown] = useState(STEP);
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => setShown(STEP), [rows, STEP]);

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
    if (at >= shown) setShown(Number.isFinite(STEP) ? Math.ceil((at + 1) / STEP) * STEP : Infinity);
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
  // one function for every row, so a re-render above does not re-render them all
  const pick = useRef(onSelect);
  pick.current = onSelect;
  const [select] = useState(() => (key: string) => pick.current(key));

  if (!rows.length) {
    const t = query?.trim();
    return t ? <div className="empty"><FindNote q={t} lead={`Nobody in this view matches “${t}”.`} /></div> : <p className="empty">No players match these filters.</p>;
  }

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
          {visible.map((r) => <Row key={r.key} r={r} on={r.key === selected} live={live} compact={compact} onSelect={select} />)}
        </tbody>
      </table>
      <ol className="lb-list" aria-label="Players">
        {visible.map((r) => (
          <li key={r.key}>
            <button type="button" aria-current={r.key === selected ? 'true' : undefined} onClick={() => onSelect(r.key)}>
              <span className="num rank">{r.rank}</span>
              <span className="who">
                <span className="name">{r.name}<FewShots sh={r.totals?.sh} league={r.league} /></span>
                <span className="club">{r.squad} · <LeagueTag league={r.league} short />
                  {r.totals && <span className="num"> · {r.totals.gls} G · {fmt.xg(r.totals.xg)} xG</span>}</span>
              </span>
              <FesBar v={r.fes} />
            </button>
          </li>
        ))}
      </ol>
      <div className="lb-foot">
        <p className="kicker num">{Math.min(shown, rows.length)} of {rows.length}</p>
        <div className="lb-tools">
          {shown < rows.length && (
            <button type="button" className="pill" onClick={() => setShown((s) => s + STEP)}>Show {Math.min(STEP, rows.length - shown)} more</button>
          )}
          <Segmented label="Rows at a time" value={page} onChange={setPage}
            options={['25', '50', '100', 'all'].map((v) => ({ value: v, label: v === 'all' ? 'All' : v }))} />
          <button type="button" className="pill" onClick={() => download(csvName, toCsv(sorted))}
            title="Every row of this view, sorted as shown">Export CSV</button>
        </div>
      </div>
    </div>
  );
}
