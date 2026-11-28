/**
 * Home: the answer first (plan §5, §6.1). The first screen is the sky of
 * forwards above the sample floor (D4: more than 20 shots), the featured
 * player named, and the live top five beside it. The scroll tour (§6.2)
 * comes in Round 4; this screen already answers "who finishes best".
 * Every number is computed from the snapshot at view time.
 */
import { useEffect, useMemo } from 'react';
import type { PageProps } from '../App.tsx';
import type { Dataset } from '../data.ts';
import { rankForCharts } from '../data.ts';
import { queryPlayers } from '../engine/fes.ts';
import { keyOf, LeagueShape, SkyView } from '../sky/SkyView.tsx';

/** D4: the default sample floor. queryPlayers keeps Sh > floor, as the Python does. */
export const SAMPLE_FLOOR = 20;

/** Home renders its text before any data arrives (the largest paint must not wait on JSON). */
export function Home({ ds, chartKey, setBoard, openPlayer }: Omit<PageProps, 'ds'> & { ds: Dataset | null }) {
  const board = useMemo(
    () => (ds ? rankForCharts(queryPlayers(ds.players, { positions: ['F'], minShots: SAMPLE_FLOOR })) : []),
    [ds],
  );
  useEffect(() => setBoard(board), [board, setBoard]);
  const featured = board[0];
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;

  return (
    <div className="wrap page">
      <section className="hero">
        <p className="kicker">Finishing efficiency{ds ? ` · ${ds.meta.seasonLabel}` : ''}</p>
        <h1>Who actually <em>finishes</em> their chances?</h1>
        <p className="lede">
          Every light below is one forward's season, placed by chances (xG per 90) and by finishing (FES, 0–10).
          A star's brightness is how many shots it stands on: read the faint ones with care.
        </p>
      </section>

      {!ds && <p className="kicker" style={{ marginBottom: 24 }}>Loading the sky…</p>}
      {ds && (
      <section className="home-sky" aria-label="The sky of forwards">
        <div className="plate chart-plate">
          <SkyView id="home" players={board} height={narrow ? 320 : 440} meta={ds.meta} chartKey={chartKey}
            pinned={featured ? [keyOf(featured)] : []} onPick={openPlayer} tableRows={10}
            label={`A star chart of ${board.length} forwards with more than ${SAMPLE_FLOOR} shots, finishing efficiency against xG per 90. ${featured ? `${featured.Player} leads with ${Number(featured['Finishing Efficiency']).toFixed(2)}.` : ''}`} />
        </div>
        <section className="plate plate-pad top5" aria-label="The top five">
          <p className="kicker">Top five · {board.length} forwards, &gt; {SAMPLE_FLOOR} shots</p>
          <ol>
            {board.slice(0, 5).map((p) => (
              <li key={keyOf(p)}>
                <button type="button" className="top5-row" onClick={() => openPlayer(p)}>
                  <span className="num rank">{p.Rank}</span>
                  <span className="who">
                    <span className="name">{p.Player}</span>
                    <span className="club"><LeagueShape league={p.League} />{p.Squad}</span>
                  </span>
                  <span className="num score">{Number(p['Finishing Efficiency']).toFixed(2)}</span>
                </button>
              </li>
            ))}
          </ol>
          {featured && (
            <p className="hint">
              {featured.Player}: <span className="num">{featured.Gls}</span> goals from{' '}
              <span className="num">{featured.xG.toFixed(1)}</span> xG on <span className="num">{featured.Sh}</span> shots.
            </p>
          )}
          <div className="ctas">
            <a className="pill solid" href="#/rankings">The full rankings</a>
            <a className="pill" href="#/explore">Explore the sky</a>
          </div>
        </section>
      </section>
      )}

      <section className="plate formula-plate" aria-label="The formula">
        <p className="kicker">The formula</p>
        <p className="eq" style={{ marginTop: 8 }}>FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC</p>
        <p className="hint" style={{ marginTop: 10 }}>
          Goal overperformance, shot selection, conversion and clinical finishing, each scaled within the players
          in view. <a href="#/method">How it works</a> · <a href="#/calculator">Score a player</a>
        </p>
      </section>
    </div>
  );
}
