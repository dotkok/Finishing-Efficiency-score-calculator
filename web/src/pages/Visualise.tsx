/**
 * Visualise (pages/visualise.py): the H-R diagram, then one of seven charts
 * at a time. Population F+M+D, chosen leagues, Sh > min shots (default 5),
 * as on Dash. The renderers draw in the portfolio's palette (part A).
 */
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import { withCharts } from '../charts.ts';
import { leagueDot, PageHead, Range, ToggleRow } from '../components/ui.tsx';

const TABS = [
  { label: 'Bubble', id: 'd3-bubble', fn: 'renderBubble' },
  { label: 'Beeswarm', id: 'd3-beeswarm', fn: 'renderBeeswarm' },
  { label: 'Diverging', id: 'd3-performance', fn: 'renderPerformance' },
  { label: 'Efficiency', id: 'd3-efficiency-scatter', fn: 'renderEfficiencyScatter' },
  { label: 'Shots / goals', id: 'd3-shots-goals', fn: 'renderShotsGoals' },
  { label: 'Ranking', id: 'd3-global-ranking', fn: 'renderGlobalRanking' },
  { label: 'League flow', id: 'd3-league-flow', fn: 'renderLeagueFlow' },
] as const;

export function Visualise({ ds, mode, chartKey, setBoard }: PageProps) {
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
    return withCharts(() => window._FE.renderHRDiagram('hr-diagram-container', players, mode));
  }, [players, mode, chartKey]);

  useEffect(() => {
    if (!players.length) return;
    const t = TABS.find((x) => x.id === tab)!;
    return withCharts(() => window._FE[t.fn](t.id, players, mode));
  }, [players, tab, mode, chartKey]);

  return (
    <div className="wrap page">
      <PageHead kicker="Data visualisation" title={<>Explore finishing <em>patterns</em></>}
        lede="Efficiency, volume and output across Europe's top five leagues. Click any point to open the player." />

      <div className="stack">
        <section className="plate plate-pad filters" aria-label="Filters">
          <ToggleRow label="Leagues" options={ds.leagues.map((l) => ({ value: l, label: l }))} selected={leagues}
            onChange={setLeagues} dot={leagueDot} />
          <Range id="vis-min-shots" label={<>Min. shots: <span className="num">{minShots}</span></>} min={0} max={80}
            step={5} value={minShots} onChange={setMinShots} />
        </section>

        <section className="plate chart-plate" aria-label="H-R diagram">
          <div id="hr-diagram-container" className="d3-host" style={{ minHeight: 460 }} />
        </section>
      </div>

      <div className="tabs" role="tablist" aria-label="Chart">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} aria-controls={t.id}
            onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {TABS.map((t) => (
        <section key={t.id} className="plate chart-plate" role="tabpanel" aria-label={t.label}
          style={t.id === tab ? undefined : { display: 'none' }}>
          <div id={t.id} className="d3-host" style={{ minHeight: t.id === 'd3-league-flow' ? 200 : 400 }} />
        </section>
      ))}
    </div>
  );
}
