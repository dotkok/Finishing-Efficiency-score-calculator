/**
 * Rankings (pages/rankings.py): filters, the stat strip, the player
 * spotlight (card, radar, shot timeline), comparison, the board and CSV.
 * Scoring is the Round 1 engine (bit-identical to fes_engine.py); the look is
 * the portfolio's (Round 3 part A). Behaviour is unchanged from Round 2.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PageProps } from '../App.tsx';
import type { ChartPlayer, Shot } from '../data.ts';
import { playerShots, rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import { withCharts } from '../charts.ts';
import { LeagueName, leagueDot, PageHead, Range, Stat, ToggleRow } from '../components/ui.tsx';
import { Spark4 } from '../components/glyphs.tsx';
import { SAMPLE_FLOOR } from './Home.tsx';

/** A low-sample row carries a faint star (plan §6.3): its score rests on few shots. */
function Thin({ p }: { p: ChartPlayer }) {
  if (p.Sh > SAMPLE_FLOOR) return null;
  return (
    <span className="thin" title={`Only ${p.Sh} shots: read this score with care`}>
      <Spark4 /><span className="sr">, few shots</span>
    </span>
  );
}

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
  { id: 'League', name: 'League', left: true },
  { id: 'Finishing Efficiency', name: 'FES', fmt: (v) => v.toFixed(2) },
  { id: 'Gls', name: 'Goals' },
  { id: 'xG', name: 'xG', fmt: (v) => v.toFixed(2) },
  { id: 'Sh', name: 'Shots' },
  { id: 'Percentile', name: 'Pctl', fmt: (v) => v.toFixed(0) },
];
const CSV_COLS = ['Rank', 'Player', 'Squad', 'League', 'Finishing Efficiency', 'Gls', 'xG', 'Sh', 'Percentile'] as const;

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

/** A searchable player picker (<input list>). */
function PlayerPicker({ id, label, names, value, onChange, placeholder }: {
  id: string; label: string; names: string[]; value: string; onChange: (v: string) => void; placeholder: string;
}) {
  return (
    <div className="field" style={{ flex: '1 1 220px' }}>
      <label htmlFor={id} className="kicker">{label}</label>
      <input id={id} type="search" list={`${id}-list`} value={value} placeholder={placeholder} autoComplete="off"
        className="input" onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-list`}>
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>
    </div>
  );
}

export function Rankings({ ds, mode, chartKey, setBoard, openPlayer }: PageProps) {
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

  // the spotlight search opens the panel too, as on Dash
  useEffect(() => {
    if (spotlight) openPlayer(spotlight);
  }, [spotlight?.Player]); // eslint-disable-line react-hooks/exhaustive-deps

  const spotShots = spotlight ? shots[spotlight.Player] : undefined;
  useEffect(() => {
    if (!spotlight) {
      ['d3-player-card', 'd3-radar-chart', 'd3-shot-timeline'].forEach(clearChart);
      return;
    }
    return withCharts(() => {
      const card = document.getElementById('d3-player-card');
      if (card) card.style.minHeight = '220px';
      window._FE.renderPlayerCard('d3-player-card', spotlight, ranked, mode, spotShots ?? null);
      window._FE.renderRadar('d3-radar-chart', spotlight, ranked, mode);
      if (spotShots) window._FE.renderShotTimeline('d3-shot-timeline', spotShots, spotlight, mode);
      else clearChart('d3-shot-timeline');
    });
  }, [spotlight, spotShots, ranked, mode, chartKey]);

  const shotsA = playerA ? shots[playerA.Player] : undefined;
  const shotsB = playerB ? shots[playerB.Player] : undefined;
  useEffect(() => {
    if (!playerA || !playerB) {
      clearChart('d3-comparison');
      return;
    }
    return withCharts(() =>
      window._FE.renderComparison('d3-comparison', playerA, playerB, ranked, mode, shotsA ?? null, shotsB ?? null));
  }, [playerA, playerB, shotsA, shotsB, ranked, mode, chartKey]);

  const posLabel = [...positions].sort().map((p) => POS_LABELS[p] ?? p).join(' + ');
  const nLeagues = new Set(ranked.map((p) => p.League)).size;
  const best = ranked[0];
  const avg = ranked.length ? ranked.reduce((s, p) => s + Number(p['Finishing Efficiency'] ?? 0), 0) / ranked.length : 0;

  return (
    <div className="wrap page">
      <PageHead kicker="Leaderboard" title={<>Player <em>rankings</em></>}
        lede="Filter by league, position and club to explore finishing efficiency across Europe's top five leagues." />

      <div className="stack">
        <section className="plate plate-pad filters" aria-label="Filters">
          <ToggleRow label="Leagues" options={ds.leagues.map((l) => ({ value: l, label: l }))} selected={leagues}
            onChange={setLeagues} dot={leagueDot} />
          <ToggleRow label="Positions" options={POSITION_OPTIONS} selected={positions} onChange={setPositions} />
          <div className="field" style={{ flex: '1 1 160px' }}>
            <label htmlFor="club-filter" className="kicker">Club</label>
            <input id="club-filter" type="text" placeholder="Search club…" value={clubText} className="input"
              onChange={(e) => setClubText(e.target.value)} onBlur={() => setClub(clubText.trim())}
              onKeyDown={(e) => e.key === 'Enter' && setClub(clubText.trim())} />
          </div>
          <Range id="min-shots" label={<>Min. shots: <span className="num">{minShots}</span></>} min={0} max={60} step={5}
            value={minShots} onChange={setMinShots} marks={[0, 15, 30, 45, 60]} />
          <Range id="min-minutes" label={<>Min. minutes: <span className="num">{minMinutes}</span></>} min={0} max={2000}
            step={100} value={minMinutes} onChange={setMinMinutes} marks={[0, 500, 1000, 1500, 2000]} />
          <div className="field" style={{ width: 110 }}>
            <label htmlFor="top-n" className="kicker">Top N</label>
            <select id="top-n" className="input" value={topN} onChange={(e) => setTopN(Number(e.target.value))}>
              {[10, 20, 30, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <button type="button" className="pill" onClick={() => top.length && downloadCsv(top)}>Export CSV</button>
        </section>

        <section className="stats" aria-label="Summary">
          {!best ? (
            <Stat label="Players" value="0" />
          ) : (
            <>
              <Stat label="Players" value={<span className="num">{ranked.length}</span>}
                sub={`${nLeagues} league${nLeagues > 1 ? 's' : ''}`} />
              <Stat label="Average FES" value={<span className="num">{avg.toFixed(2)}</span>} sub="mean score" />
              <Stat label="Top player" value={best.Player} sub={best.Squad} />
              <Stat label="Best score" value={<span className="num">{Number(best['Finishing Efficiency']).toFixed(2)}</span>}
                sub={`${best.Percentile.toFixed(0)}th percentile`} />
            </>
          )}
        </section>

        <section className="plate plate-pad" aria-label="Player spotlight">
          <h2 className="plate-title">Player <em>spotlight</em></h2>
          <PlayerPicker id="player-search" label="Search a player" names={names} value={search} onChange={setSearch}
            placeholder="Search a player by name…" />
          <div id="d3-player-card" className="d3-host" style={{ minHeight: 0, marginTop: 14, overflow: 'hidden' }} />
          <div id="d3-radar-chart" className="d3-host" style={{ minHeight: 0, marginTop: 14, overflow: 'hidden' }} />
          <div id="d3-shot-timeline" className="d3-host" style={{ minHeight: 0, marginTop: 14, overflow: 'hidden' }} />
        </section>

        <section className="plate plate-pad" aria-label="Player comparison">
          <h2 className="plate-title">Compare <em>two</em> players</h2>
          <div className="filters">
            <PlayerPicker id="compare-player-a" label="Player A" names={names} value={cmpA} onChange={setCmpA} placeholder="Player A…" />
            <PlayerPicker id="compare-player-b" label="Player B" names={names} value={cmpB} onChange={setCmpB} placeholder="Player B…" />
          </div>
          <div id="d3-comparison" className="d3-host" style={{ minHeight: 0, marginTop: 14, overflow: 'hidden' }} />
        </section>

        <section className="plate plate-pad" aria-label="Ranked players">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <h2 className="plate-title">The <em>board</em></h2>
            <p className="kicker">{ranked.length ? `Top ${top.length} of ${ranked.length} ${posLabel}` : ''}</p>
          </div>
          <div className="board-wrap desk">
            <table className="board">
              <thead>
                <tr>
                  {COLUMNS.map((c) => {
                    const on = sort?.col === c.id;
                    return (
                      <th key={c.id} className={c.left ? 'l' : undefined}
                        aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                        <button type="button" onClick={() => {
                          setSort((s) => (s?.col !== c.id ? { col: c.id, dir: 'asc' }
                            : s.dir === 'asc' ? { col: c.id, dir: 'desc' } : null));
                          setPage(0);
                        }}>
                          {c.name}{on ? (sort!.dir === 'asc' ? ' ↑' : ' ↓') : ''}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => {
                  const key = `${r.Player}|${r.Squad}|${r.League}`;
                  const open = () => { setSelectedRow(key); openPlayer(r); };
                  return (
                    <tr key={key} tabIndex={0} className={r.Percentile >= 90 ? 'elite' : undefined}
                      aria-selected={selectedRow === key} onClick={open}
                      onKeyDown={(e) => { if (e.key === 'Enter') open(); }}>
                      {COLUMNS.map((c) => {
                        const v = r[c.id];
                        const text = c.fmt && typeof v === 'number' ? c.fmt(v) : v === null ? '' : String(v);
                        if (c.id === 'League') return <td key={c.id} className="l"><LeagueName league={r.League} /></td>;
                        if (c.id === 'Player') return <td key={c.id} className="l name">{text}<Thin p={r} /></td>;
                        return (
                          <td key={c.id} className={[c.left ? 'l' : '', c.id === 'Rank' ? 'rank' : ''].join(' ').trim() || undefined}>{text}</td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ol className="cards" aria-label="Ranked players">
            {pageRows.map((r) => (
              <li key={`${r.Player}|${r.Squad}|${r.League}`}>
                <button type="button" className="card-row" onClick={() => openPlayer(r)}>
                  <span className="num rank">{r.Rank}</span>
                  <span className="who">
                    <span className="name">{r.Player}<Thin p={r} /></span>
                    <span className="club"><LeagueName league={r.League} /> · {r.Squad}</span>
                    <span className="nums num">{r.Gls} goals · {r.xG.toFixed(1)} xG · {r.Sh} shots</span>
                  </span>
                  <span className="num score">{Number(r['Finishing Efficiency']).toFixed(2)}</span>
                </button>
              </li>
            ))}
          </ol>
          {pageCount > 1 && (
            <div className="pager">
              <button type="button" className="pill" onClick={() => setPage((p) => p - 1)} disabled={page === 0}
                aria-label="Previous page">←</button>
              <span className="num">{page + 1} / {pageCount}</span>
              <button type="button" className="pill" onClick={() => setPage((p) => p + 1)} disabled={page >= pageCount - 1}
                aria-label="Next page">→</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
