/**
 * Overview: the first screen is the data (Round R). A stat strip, the
 * leaderboard and the finishing chart, linked: selecting a player in either
 * opens their page in the board's place (ui/PlayerPanel.tsx, `wide`), and the
 * board waits behind it as it was. Search narrows the list without re-scoring
 * (scores belong to the population the filters define, which is named).
 */
import { useMemo, useRef } from 'react';
import type { Ranked } from '../model.ts';
import { FinishChart } from '../ui/FinishChart.tsx';
import { Leaderboard } from '../ui/Leaderboard.tsx';
import { fmt } from '../ui/primitives.tsx';

export function Overview({ board, population, selected, onOpen, search, spot, sourceNote, csvName, page }: {
  board: readonly Ranked[];
  population: string;
  selected: string | null;
  /** Open someone's page; `list` is everyone on the list they were pressed in, in its order. */
  onOpen: (key: string, list?: string[]) => void;
  csvName: string;
  search: string;
  /** The players the search finds. */
  spot: ReadonlySet<string> | null;
  sourceNote: React.ReactNode;
  /** The page of whoever is open, in the board's place. */
  page: React.ReactNode;
}) {
  const live = board.some((r) => r.totals);
  const rows = useMemo(() => (spot ? board.filter((r) => spot.has(r.key)) : board), [board, spot]);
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

  // a link straight to someone's page never draws the board until it is asked for
  const drawn = useRef(false);
  if (!page) drawn.current = true;

  return (
    <>
    {page}
    {drawn.current && <div className="overview" hidden={!!page}>
      <dl className="strip" aria-label="This view at a glance">
        <div><dt className="kicker">Players</dt><dd className="num">{board.length}</dd></div>
        <div><dt className="kicker">Median FES</dt><dd className="num">{fmt.fes(median)}</dd></div>
        <div><dt className="kicker">Mean FES</dt><dd className="num">{fmt.fes(mean)}</dd></div>
        {leader && (
          <div className="wide">
            <dt className="kicker">Leader</dt>
            <dd><button type="button" className="link" onClick={() => onOpen(leader.key)}>{leader.name}</button>
              <span className="num muted"> {fmt.fes(leader.fes)}</span></dd>
          </div>
        )}
        {over && (
          <div className="wide">
            <dt className="kicker">Most goals above xG</dt>
            <dd><button type="button" className="link" onClick={() => onOpen(over.key)}>{over.name}</button>
              <span className="num muted"> {fmt.signed(over.totals!.gMinusXg)}</span></dd>
          </div>
        )}
        <div className="wide src"><dt className="kicker">Source</dt><dd>{sourceNote}</dd></div>
      </dl>
      <p className="population kicker">{population}</p>

      <div className="ov-grid">
        <section className="ov-board plate" aria-label="Leaderboard">
          <Leaderboard rows={rows} query={search} selected={selected} onSelect={onOpen} live={live} csvName={csvName} />
        </section>
        <aside className="ov-side" aria-label="Finishing chart">
          <div className="plate chart-plate">
            <FinishChart board={board} selected={selected} onSelect={(k) => onOpen(k)} />
          </div>
        </aside>
      </div>
    </div>}
    </>
  );
}
