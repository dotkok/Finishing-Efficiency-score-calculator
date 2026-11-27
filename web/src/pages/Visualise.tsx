/**
 * pages/visualise.py + the clientside callbacks in app.py, ported: the H-R
 * diagram, then one of seven secondary charts at a time. Population: F+M+D,
 * the chosen leagues, Sh > min shots (default 5), as on Dash.
 */
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import { card, label, leagueToggleColor, SectionHeader, Slider, ToggleRow } from '../components/ui.tsx';

const TABS = [
  { label: 'Bubble', id: 'd3-bubble', fn: 'renderBubble' },
  { label: 'Beeswarm', id: 'd3-beeswarm', fn: 'renderBeeswarm' },
  { label: 'Diverging', id: 'd3-performance', fn: 'renderPerformance' },
  { label: 'Efficiency', id: 'd3-efficiency-scatter', fn: 'renderEfficiencyScatter' },
  { label: 'Shots/Goals', id: 'd3-shots-goals', fn: 'renderShotsGoals' },
  { label: 'Ranking', id: 'd3-global-ranking', fn: 'renderGlobalRanking' },
  { label: 'League Flow', id: 'd3-league-flow', fn: 'renderLeagueFlow' },
] as const;

export function Visualise({ ds, theme, skin, setBoard }: PageProps) {
  const [leagues, setLeagues] = useState<string[]>(ds.leagues);
  const [minShots, setMinShots] = useState(5);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('d3-bubble');

  const players = useMemo(
    () => rankForCharts(queryPlayers(ds.players, { positions: ['F', 'M', 'D'], leagues, minShots })),
    [ds, leagues, minShots],
  );
  useEffect(() => setBoard(players), [players, setBoard]);

  useEffect(() => {
    if (!players.length) return;
    const raf = requestAnimationFrame(() => window._FE.renderHRDiagram('hr-diagram-container', players, theme));
    return () => cancelAnimationFrame(raf);
  }, [players, theme, skin]);

  useEffect(() => {
    if (!players.length) return;
    const t = TABS.find((x) => x.id === tab)!;
    // after the container is displayed, so clientWidth is real
    const raf = requestAnimationFrame(() => window._FE[t.fn](t.id, players, theme));
    return () => cancelAnimationFrame(raf);
  }, [players, tab, theme, skin]);

  return (
    <div className="page-container">
      <SectionHeader eyebrow="DATA VISUALISATION" title="Explore Finishing Patterns"
        subtitle="Interactive charts mapping efficiency, volume, and output across Europe's top leagues." />

      <div style={{ ...card, padding: '14px 20px', marginBottom: '18px', display: 'flex', gap: '18px', flexWrap: 'wrap',
        alignItems: 'center' }}>
        <div>
          <span style={{ ...label, marginBottom: '6px' }}>Leagues</span>
          <ToggleRow options={ds.leagues.map((l) => ({ value: l, label: l }))} selected={leagues} onChange={setLeagues}
            colorOf={leagueToggleColor(theme)} />
        </div>
        <div style={{ minWidth: '120px', flex: '0 0 160px' }}>
          <label htmlFor="vis-min-shots" style={{ ...label, marginBottom: '6px' }}>Min. Shots: {minShots}</label>
          <Slider id="vis-min-shots" min={0} max={80} step={5} value={minShots} onChange={setMinShots} />
        </div>
      </div>

      <div id="hr-diagram-container" className="card-hover chart-card d3-host"
        style={{ ...card, minHeight: '460px', overflow: 'hidden', marginBottom: '18px', padding: '20px' }} />

      <div className="seg-control" role="tablist" aria-label="Chart">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {TABS.map((t) => (
        <div key={t.id} id={t.id} className="card-hover chart-card d3-host" role="tabpanel"
          style={{ ...card, overflow: 'hidden', marginBottom: '14px',
            ...(t.id === tab ? { minHeight: t.id === 'd3-league-flow' ? '200px' : '400px' } : { display: 'none' }) }} />
      ))}
    </div>
  );
}
