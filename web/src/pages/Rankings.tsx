/**
 * pages/rankings.py, ported: filters, KPI strip, player spotlight (card,
 * radar, shot timeline), comparison, the ranked table and CSV export.
 * Scoring is the Round 1 engine (bit-identical to fes_engine.py).
 *
 * Gone with the server: the Refresh button and the 15 s poll (the data is a
 * snapshot; its date is in the navbar).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { PageProps } from '../App.tsx';
import type { ChartPlayer, Shot } from '../data.ts';
import { playerShots, rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import {
  card, KpiCard, label, leagueToggleColor, MONO, posToggleColor, SANS, SectionHeader, Slider, ToggleRow,
} from '../components/ui.tsx';

const POSITION_OPTIONS = [
  { label: 'Forwards', value: 'F' },
  { label: 'Midfielders', value: 'M' },
  { label: 'Defenders', value: 'D' },
];
const POS_LABELS: Record<string, string> = { F: 'forwards', M: 'midfielders', D: 'defenders' };
const PAGE = 20;

type Col = { id: keyof ChartPlayer; name: string; fmt?: (v: number) => string; left?: boolean };
const COLUMNS: Col[] = [
  { id: 'Rank', name: '#' },
  { id: 'Player', name: 'Player', left: true },
  { id: 'Squad', name: 'Club', left: true },
  { id: 'League', name: 'League' },
  { id: 'Finishing Efficiency', name: 'Eff. Score', fmt: (v) => v.toFixed(2) },
  { id: 'Gls', name: 'Goals' },
  { id: 'xG', name: 'xG', fmt: (v) => v.toFixed(2) },
  { id: 'Sh', name: 'Shots' },
  { id: 'Percentile', name: 'Percentile', fmt: (v) => v.toFixed(0) },
];
const CSV_COLS = ['Rank', 'Player', 'Squad', 'League', 'Finishing Efficiency', 'Gls', 'xG', 'Sh', 'Percentile'] as const;

function rowTone(pct: number): CSSProperties | null {
  if (pct >= 90) return { backgroundColor: 'rgba(245,158,11,0.08)', color: '#f59e0b', fontWeight: 700 };
  if (pct >= 75) return { backgroundColor: 'rgba(16,185,129,0.06)', color: '#10b981' };
  if (pct >= 50) return { backgroundColor: 'rgba(0,212,255,0.05)', color: '#00d4ff' };
  return null;
}

function clearChart(id: string) {
  const el = document.getElementById(id);
  if (el) {
    el.innerHTML = '';
    el.style.minHeight = '0';
  }
}

function downloadCsv(rows: readonly ChartPlayer[]) {
  const q = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [CSV_COLS.join(','), ...rows.map((r) => CSV_COLS.map((c) => q(r[c])).join(','))].join('\n') + '\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'finishing_efficiency.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A searchable player picker: dcc.Dropdown -> <input list>. */
function PlayerPicker({ id, names, value, onChange, placeholder, style }: {
  id: string; names: string[]; value: string; onChange: (v: string) => void; placeholder: string;
  style?: CSSProperties;
}) {
  return (
    <>
      <input id={id} type="search" list={`${id}-list`} value={value} placeholder={placeholder}
        autoComplete="off" onChange={(e) => onChange(e.target.value)} className="fes-input" style={style} />
      <datalist id={`${id}-list`}>
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>
    </>
  );
}

export function Rankings({ ds, theme, skin, setBoard, openPlayer }: PageProps) {
  const [leagues, setLeagues] = useState<string[]>(ds.leagues);
  const [positions, setPositions] = useState<string[]>(['F']);
  const [clubText, setClubText] = useState('');
  const [club, setClub] = useState('');
  const [minShots, setMinShots] = useState(0);
  const [minMinutes, setMinMinutes] = useState(0);
  const [topN, setTopN] = useState(30);
  const [sort, setSort] = useState<{ col: keyof ChartPlayer; dir: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(0);
  const [selectedRow, setSelectedRow] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [cmpA, setCmpA] = useState('');
  const [cmpB, setCmpB] = useState('');
  const [shots, setShots] = useState<Record<string, Shot[] | null>>({});

  const ranked = useMemo(
    () => rankForCharts(queryPlayers(ds.players, { positions, leagues, club: club || null, minShots, minMinutes })),
    [ds, positions, leagues, club, minShots, minMinutes],
  );
  useEffect(() => setBoard(ranked), [ranked, setBoard]);
  useEffect(() => setPage(0), [ranked, topN]);

  const top = useMemo(() => ranked.slice(0, topN), [ranked, topN]);
  const names = useMemo(() => [...new Set(ranked.map((p) => p.Player))].sort(), [ranked]);
  const byName = useMemo(() => {
    const m = new Map<string, ChartPlayer>();
    for (const p of ranked) if (!m.has(p.Player)) m.set(p.Player, p);
    return m;
  }, [ranked]);

  const tableRows = useMemo(() => {
    const rows = [...top];
    if (sort) {
      rows.sort((a, b) => {
        const x = a[sort.col];
        const y = b[sort.col];
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
        return sort.dir === 'asc' ? c : -c;
      });
    }
    return rows;
  }, [top, sort]);
  const pageCount = Math.max(1, Math.ceil(tableRows.length / PAGE));
  const pageRows = tableRows.slice(page * PAGE, page * PAGE + PAGE);

  // shots for whoever the spotlight and comparison show
  const spotlight = byName.get(search) ?? null;
  const playerA = byName.get(cmpA) ?? null;
  const playerB = byName.get(cmpB) ?? null;
  const requested = useRef(new Set<string>());
  useEffect(() => {
    for (const p of [spotlight, playerA, playerB]) {
      if (p && !requested.current.has(p.Player)) {
        requested.current.add(p.Player);
        playerShots(ds, p.Player).then((s) => setShots((m) => ({ ...m, [p.Player]: s })),
          () => setShots((m) => ({ ...m, [p.Player]: null })));
      }
    }
  }, [ds, spotlight, playerA, playerB]);

  // the spotlight search opens the modal too, as on Dash
  useEffect(() => {
    if (spotlight) openPlayer(spotlight);
  }, [spotlight?.Player]); // eslint-disable-line react-hooks/exhaustive-deps

  const spotShots = spotlight ? shots[spotlight.Player] : undefined;
  useEffect(() => {
    if (!spotlight) {
      ['d3-player-card', 'd3-radar-chart', 'd3-shot-timeline'].forEach(clearChart);
      return;
    }
    const raf = requestAnimationFrame(() => {
      const card = document.getElementById('d3-player-card');
      if (card) card.style.minHeight = '220px';
      window._FE.renderPlayerCard('d3-player-card', spotlight, ranked, theme, spotShots ?? null);
      window._FE.renderRadar('d3-radar-chart', spotlight, ranked, theme);
      if (spotShots) window._FE.renderShotTimeline('d3-shot-timeline', spotShots, spotlight, theme);
      else clearChart('d3-shot-timeline');
    });
    return () => cancelAnimationFrame(raf);
  }, [spotlight, spotShots, ranked, theme, skin]);

  const shotsA = playerA ? shots[playerA.Player] : undefined;
  const shotsB = playerB ? shots[playerB.Player] : undefined;
  useEffect(() => {
    if (!playerA || !playerB) {
      clearChart('d3-comparison');
      return;
    }
    const raf = requestAnimationFrame(() =>
      window._FE.renderComparison('d3-comparison', playerA, playerB, ranked, theme, shotsA ?? null, shotsB ?? null));
    return () => cancelAnimationFrame(raf);
  }, [playerA, playerB, shotsA, shotsB, ranked, theme, skin]);

  const posLabel = [...positions].sort().map((p) => POS_LABELS[p] ?? p).join(' + ');
  const nLeagues = new Set(ranked.map((p) => p.League)).size;
  const best = ranked[0];
  const avg = ranked.length ? ranked.reduce((s, p) => s + Number(p['Finishing Efficiency'] ?? 0), 0) / ranked.length : 0;

  const sliderBox: CSSProperties = { flex: 1 };

  return (
    <div className="page-container">
      <SectionHeader eyebrow="LEADERBOARD" title="Player Rankings"
        subtitle="Filter by league, position, and club to explore finishing efficiency across Europe's top 5 leagues." />

      <div className="filter-bar" style={{ ...card, padding: '18px 24px', marginBottom: '18px', display: 'flex', gap: '24px',
        flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <span style={label}>Leagues</span>
          <ToggleRow options={ds.leagues.map((l) => ({ value: l, label: l }))} selected={leagues} onChange={setLeagues}
            colorOf={leagueToggleColor(theme)} />
        </div>
        <div>
          <span style={label}>Positions</span>
          <ToggleRow options={POSITION_OPTIONS} selected={positions} onChange={setPositions} colorOf={posToggleColor} />
        </div>
        <div style={{ flex: 1, minWidth: '150px' }}>
          <label htmlFor="club-filter" style={label}>Club</label>
          <input id="club-filter" type="text" placeholder="Search club…" value={clubText} className="fes-input"
            onChange={(e) => setClubText(e.target.value)} onBlur={() => setClub(clubText.trim())}
            onKeyDown={(e) => e.key === 'Enter' && setClub(clubText.trim())}
            style={{ width: '100%', padding: '7px 12px' }} />
        </div>
        <div style={{ ...sliderBox, minWidth: '180px' }}>
          <label htmlFor="min-shots" style={{ ...label, marginBottom: '14px' }}>Min. Shots: {minShots}</label>
          <Slider id="min-shots" min={0} max={60} step={5} value={minShots} onChange={setMinShots} marks={[0, 15, 30, 45, 60]} />
        </div>
        <div style={{ ...sliderBox, minWidth: '200px' }}>
          <label htmlFor="min-minutes" style={{ ...label, marginBottom: '14px' }}>Min. Minutes: {minMinutes}</label>
          <Slider id="min-minutes" min={0} max={2000} step={100} value={minMinutes} onChange={setMinMinutes}
            marks={[0, 500, 1000, 1500, 2000]} />
        </div>
        <div style={{ width: '110px' }}>
          <label htmlFor="top-n" style={label}>Top N</label>
          <select id="top-n" className="fes-input" value={topN} onChange={(e) => setTopN(Number(e.target.value))}
            style={{ width: '100%', padding: '7px 10px' }}>
            {[10, 20, 30, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <div>
          <span style={{ ...label, fontSize: '10px' }}>&nbsp;</span>
          <button type="button" className="accent-btn" onClick={() => top.length && downloadCsv(top)}>⬇ Export CSV</button>
        </div>
      </div>

      <div className="kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '14px', marginBottom: '18px' }}>
        {!best ? (
          <KpiCard icon="⚽" title="Players" value="0" color="#3d195b" />
        ) : (
          <>
            <KpiCard icon="👥" title="Players" value={String(ranked.length)}
              subtitle={`${nLeagues} league${nLeagues > 1 ? 's' : ''}`} />
            <KpiCard icon="📊" title="Avg Efficiency" value={avg.toFixed(2)} subtitle="mean score" color="#22d3ee" />
            <KpiCard icon="⭐" title="Top Player" value={best.Player} subtitle={best.Squad} color="#fbbf24" />
            <KpiCard icon="🎯" title="Best Score" value={Number(best['Finishing Efficiency']).toFixed(2)}
              subtitle={`${best.Percentile.toFixed(0)}th percentile`} color="#34d399" />
          </>
        )}
      </div>

      <div style={{ ...card, padding: '18px 24px', marginBottom: '18px' }}>
        <label htmlFor="player-search" style={label}>Player Spotlight</label>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <PlayerPicker id="player-search" names={names} value={search} onChange={setSearch}
            placeholder="Search a player by name…" style={{ flex: 1, maxWidth: '420px', padding: '8px 12px' }} />
          <span style={{ color: 'var(--text3)', fontSize: '12px' }}>← select a player to open their card</span>
        </div>
        <div id="d3-player-card" className="d3-host" style={{ minHeight: 0, marginTop: '14px', overflow: 'hidden', transition: 'min-height 0.3s' }} />
        <div id="d3-radar-chart" className="d3-host" style={{ minHeight: 0, marginTop: '14px', overflow: 'hidden' }} />
        <div id="d3-shot-timeline" className="d3-host" style={{ minHeight: 0, marginTop: '14px', overflow: 'hidden' }} />
      </div>

      <div style={{ ...card, padding: '18px 24px', marginBottom: '18px' }}>
        <span style={{ fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '2px', color: 'var(--accent)',
          background: 'var(--surface2)', padding: '4px 12px', borderRadius: '3px', fontFamily: MONO }}>Player Comparison</span>
        <div className="comparison-row" style={{ display: 'flex', gap: '12px', marginTop: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <PlayerPicker id="compare-player-a" names={names} value={cmpA} onChange={setCmpA} placeholder="Player A…"
            style={{ flex: 1, minWidth: '200px', padding: '8px 12px' }} />
          <span style={{ color: 'var(--text3)', fontSize: '14px', fontWeight: 800 }}>vs</span>
          <PlayerPicker id="compare-player-b" names={names} value={cmpB} onChange={setCmpB} placeholder="Player B…"
            style={{ flex: 1, minWidth: '200px', padding: '8px 12px' }} />
        </div>
        <div id="d3-comparison" className="d3-host" style={{ minHeight: 0, marginTop: '14px', overflow: 'hidden' }} />
      </div>

      <div className="table-wrap" style={{ ...card, padding: '20px', overflowX: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', gap: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 800, color: 'var(--text)', fontFamily: SANS, letterSpacing: '-.01em' }}>
            Ranked Players
          </h3>
          <span style={{ color: 'var(--text3)', fontSize: '12px' }}>
            {ranked.length ? `Top ${top.length} of ${ranked.length} ${posLabel}` : ''}
          </span>
        </div>
        <table className="fes-table">
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const on = sort?.col === c.id;
                return (
                  <th key={c.id} aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => {
                      setSort((s) => (s?.col !== c.id ? { col: c.id, dir: 'asc' }
                        : s.dir === 'asc' ? { col: c.id, dir: 'desc' } : null));
                      setPage(0);
                    }}>
                      {c.name} <span aria-hidden>{on ? (sort!.dir === 'asc' ? '▲' : '▼') : '⇕'}</span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r, i) => {
              const key = `${r.Player}|${r.Squad}|${r.League}`;
              const selected = selectedRow === key;
              const tone = rowTone(r.Percentile);
              return (
                <tr key={key} tabIndex={0}
                  style={{ ...(i % 2 ? { backgroundColor: 'var(--surface2)' } : null), ...tone,
                    ...(selected ? { backgroundColor: 'rgba(0,212,255,0.12)', outline: '1px solid rgba(0,212,255,0.4)' } : null) }}
                  onClick={() => { setSelectedRow(key); openPlayer(r); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { setSelectedRow(key); openPlayer(r); } }}>
                  {COLUMNS.map((c) => {
                    const v = r[c.id];
                    const text = c.fmt && typeof v === 'number' ? c.fmt(v) : v === null ? '' : String(v);
                    return (
                      <td key={c.id} style={c.id === 'Player'
                        ? { textAlign: 'left', fontWeight: 600, fontFamily: SANS, ...(tone ? null : { color: 'var(--text)' }) }
                        : c.left ? { textAlign: 'left', ...(tone ? null : { color: 'var(--text2)' }) } : undefined}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {pageCount > 1 && (
          <div className="fes-pager">
            <button type="button" onClick={() => setPage(0)} disabled={page === 0} aria-label="First page">«</button>
            <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page === 0} aria-label="Previous page">‹</button>
            <span>{page + 1} / {pageCount}</span>
            <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= pageCount - 1} aria-label="Next page">›</button>
            <button type="button" onClick={() => setPage(pageCount - 1)} disabled={page >= pageCount - 1} aria-label="Last page">»</button>
          </div>
        )}
      </div>
    </div>
  );
}
