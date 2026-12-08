/**
 * Overview: the first screen is the data (Round R). A stat strip, the
 * leaderboard and the finishing chart, linked: selecting a player in either
 * opens their panel, which takes the chart's place on desktop and becomes a
 * full-screen sheet on a phone. Search narrows the list without re-scoring
 * (scores belong to the population the filters define, which is named).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Meta } from '../data.ts';
import type { Ranked } from '../model.ts';
import { FinishChart } from '../ui/FinishChart.tsx';
import { Leaderboard } from '../ui/Leaderboard.tsx';
import { PlayerPanel } from '../ui/PlayerPanel.tsx';
import { fmt, Sheet } from '../ui/primitives.tsx';

function useNarrow() {
  const q = '(max-width: 899px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function Overview({ board, population, selected, onSelect, onCompare, onShots, meta, movers, search, sourceNote, csvName }: {
  board: readonly Ranked[];
  population: string;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onCompare: (key: string) => void;
  onShots: (key: string) => void;
  csvName: string;
  meta: Meta | null;
  movers: ReadonlySet<string>;
  search: string;
  sourceNote: React.ReactNode;
}) {
  const narrow = useNarrow();
  const live = board.some((r) => r.totals);
  const q = search.trim().toLowerCase();
  const rows = useMemo(
    () => (q ? board.filter((r) => r.name.toLowerCase().includes(q) || r.squad.toLowerCase().includes(q)) : board),
    [board, q],
  );
  const p = selected ? board.find((r) => r.key === selected) ?? null : null;
  const leader = board[0];
  const median = useMemo(() => {
    const v = board.map((r) => r.fes).filter(Number.isFinite).sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : NaN;
  }, [board]);
  const mean = useMemo(() => {
    const v = board.map((r) => r.fes).filter(Number.isFinite);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
  }, [board]);
  const over = useMemo(
    () => (live ? [...board].sort((a, b) => b.totals!.gMinusXg - a.totals!.gMinusXg)[0] : null),
    [board, live],
  );

  const panel = p && (
    <PlayerPanel p={p} board={board} population={population} meta={meta} mover={movers.has(p.key)}
      onSelect={(k) => onSelect(k)} onClose={() => onSelect(null)} onCompare={onCompare} onShots={onShots} />
  );

  return (
    <div className="overview">
      <dl className="strip" aria-label="This view at a glance">
        <div><dt className="kicker">Players</dt><dd className="num">{board.length}</dd></div>
        <div><dt className="kicker">Median FES</dt><dd className="num">{fmt.fes(median)}</dd></div>
        <div><dt className="kicker">Mean FES</dt><dd className="num">{fmt.fes(mean)}</dd></div>
        {leader && (
          <div className="wide">
            <dt className="kicker">Leader</dt>
            <dd><button type="button" className="link" onClick={() => onSelect(leader.key)}>{leader.name}</button>
              <span className="num muted"> {fmt.fes(leader.fes)}</span></dd>
          </div>
        )}
        {over && (
          <div className="wide">
            <dt className="kicker">Most goals above xG</dt>
            <dd><button type="button" className="link" onClick={() => onSelect(over.key)}>{over.name}</button>
              <span className="num muted"> {fmt.signed(over.totals!.gMinusXg)}</span></dd>
          </div>
        )}
        <div className="wide src"><dt className="kicker">Source</dt><dd>{sourceNote}</dd></div>
      </dl>
      <p className="population kicker">{population}</p>

      <div className={`ov-grid${p && !narrow ? ' with-panel' : ''}`}>
        <section className="ov-board plate" aria-label="Leaderboard">
          <Leaderboard rows={rows} selected={selected} onSelect={(k) => onSelect(k)} live={live} compact={!!p && !narrow} csvName={csvName} />
        </section>
        <aside className="ov-side" aria-label={p && !narrow ? 'Player' : 'Finishing chart'}>
          {p && !narrow ? (
            <div className="plate panel-plate" key={p.key}>{panel}</div>
          ) : (
            <div className="plate chart-plate">
              <FinishChart board={board} selected={selected} onSelect={(k) => onSelect(k)} />
            </div>
          )}
        </aside>
      </div>

      {p && narrow && (
        <Sheet label={`${p.name}, player profile`} onClose={() => onSelect(null)}>{panel}</Sheet>
      )}
    </div>
  );
}
