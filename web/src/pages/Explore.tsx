/**
 * Explore (was Visualise; plan §5): the sky is the centrepiece and replaces
 * the old H-R renderer. The seven companion charts stay under it until D8
 * decides which survive (the recommendation keeps beeswarm and league flow).
 * Population as on Dash: F+M+D, the chosen leagues, Sh > min shots (default 5).
 * Changing a filter moves the stars that stay (object constancy).
 * Pan, zoom and brushing come in Round 4.
 */
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import { withCharts } from '../charts.ts';
import { leagueDot, PageHead, Range, ToggleRow } from '../components/ui.tsx';
import { SkyView } from '../sky/SkyView.tsx';

const TABS = [
  { label: 'Beeswarm', id: 'd3-beeswarm', fn: 'renderBeeswarm' },
  { label: 'League flow', id: 'd3-league-flow', fn: 'renderLeagueFlow' },
  { label: 'Bubble', id: 'd3-bubble', fn: 'renderBubble' },
  { label: 'Diverging', id: 'd3-performance', fn: 'renderPerformance' },
  { label: 'Efficiency', id: 'd3-efficiency-scatter', fn: 'renderEfficiencyScatter' },
  { label: 'Shots / goals', id: 'd3-shots-goals', fn: 'renderShotsGoals' },
  { label: 'Ranking', id: 'd3-global-ranking', fn: 'renderGlobalRanking' },
] as const;

const POSITION_OPTIONS = [
  { label: 'Forwards', value: 'F' },
  { label: 'Midfielders', value: 'M' },
  { label: 'Defenders', value: 'D' },
];

export function Explore({ ds, mode, chartKey, setBoard, openPlayer }: PageProps) {
  const [leagues, setLeagues] = useState<string[]>(ds.leagues);
  const [positions, setPositions] = useState<string[]>(['F', 'M', 'D']);
  const [minShots, setMinShots] = useState(5);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('d3-beeswarm');
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;

  const players = useMemo(
    () => rankForCharts(queryPlayers(ds.players, { positions, leagues, minShots })),
    [ds, positions, leagues, minShots],
  );
  useEffect(() => setBoard(players), [players, setBoard]);

  useEffect(() => {
    if (!players.length) return;
    const t = TABS.find((x) => x.id === tab)!;
    return withCharts(() => window._FE[t.fn](t.id, players, mode));
  }, [players, tab, mode, chartKey]);

  return (
    <div className="wrap page">
      <PageHead kicker="Explore" title={<>The <em>sky</em></>}
        lede="Every player in view is a star: placed by chances and finishing, as bright as the shots behind the score. Move the pointer to read names; click a star to open the player." />

      <div className="stack">
        <section className="plate plate-pad filters" aria-label="Filters">
          <ToggleRow label="Leagues" options={ds.leagues.map((l) => ({ value: l, label: l }))} selected={leagues}
            onChange={setLeagues} dot={leagueDot} />
          <ToggleRow label="Positions" options={POSITION_OPTIONS} selected={positions} onChange={setPositions} />
          <Range id="vis-min-shots" label={<>More than <span className="num">{minShots}</span> shots</>} min={0} max={80}
            step={5} value={minShots} onChange={setMinShots} marks={[0, 20, 40, 60, 80]} />
        </section>

        <section className="plate chart-plate" aria-label="The sky">
          <SkyView id="explore" players={players} height={narrow ? 360 : 520} meta={ds.meta} chartKey={chartKey}
            onPick={openPlayer}
            label={`A star chart of ${players.length} players: finishing efficiency against xG per 90, brightness by shots taken.`} />
        </section>
      </div>

      <h2 className="plate-title" style={{ marginTop: 32 }}>Companion <em>charts</em></h2>
      <p className="hint">Which of these stay is decision D8; until then all seven are here.</p>
      <div className="tabs" role="tablist" aria-label="Companion chart">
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
