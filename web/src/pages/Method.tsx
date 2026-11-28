/**
 * Method, the logbook (plan §5 route 5, §6.3). New in Round 3 part B.
 * Every figure here is computed from the snapshot by the engine at view time;
 * none is typed into the copy. The weighted sum is the engine's own
 * components times its own weights, and it is checked against the engine's
 * score before it is shown (if they ever disagree, the worked rescale hides).
 * The weights playground arrives in Round 6.
 */
import { useEffect, useMemo } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts, starlight, updatedLabel } from '../data.ts';
import { npRound, queryPlayers, rankPopulation, WEIGHTS } from '../engine/fes.ts';
import { PageHead } from '../components/ui.tsx';
import { SAMPLE_FLOOR } from './Home.tsx';

const COMPONENTS = [
  { k: 'WGP', name: 'Goal overperformance', what: 'Goals minus xG, boosted when the shots were harder (low xG per shot).' },
  { k: 'SSQ', name: 'Shot selection quality', what: 'xG per shot times accuracy (shots on target per shot).' },
  { k: 'CE', name: 'Conversion efficiency', what: 'Goals per shot, measured against the league’s average conversion.' },
  { k: 'BCC', name: 'Clinical finishing', what: 'Big chances converted, with a penalty for big chances missed; without big-chance data, non-penalty goals minus xG per game.' },
] as const;

export function Method({ ds, setBoard }: PageProps) {
  const pop = useMemo(() => queryPlayers(ds.players, { positions: ['F'], minShots: SAMPLE_FLOOR }), [ds]);
  const scored = useMemo(() => rankPopulation(pop), [pop]);
  const board = useMemo(() => rankForCharts(pop), [pop]);
  useEffect(() => setBoard(board), [board, setBoard]);
  const top = scored[0];

  // the weighted sum, from the engine's components; checked against its score
  const work = useMemo(() => {
    const fe = scored.map((s) => WEIGHTS.WGP * s.WGP + WEIGHTS.SSQ * s.SSQ + WEIGHTS.CE * s.CE + WEIGHTS.BCC * s.BCC);
    const finite = fe.filter(Number.isFinite);
    const min = Math.min(...finite);
    const max = Math.max(...finite);
    const agrees = scored.every((s, i) =>
      !Number.isFinite(fe[i]) || Math.abs(npRound(((fe[i] - min) / (max - min)) * 10, 3) - s.fes3) < 1e-9);
    return { fe, min, max, agrees };
  }, [scored]);

  // the relative-score caveat, measured: the same player in two populations
  const everyone = useMemo(() => rankPopulation(queryPlayers(ds.players, { positions: ['F'] })), [ds]);
  const inAll = top ? everyone.find((s) => s.row === top.row) : undefined;
  const top10 = everyone.slice(0, 10);
  const thin = top10.filter((s) => s.row.Sh <= SAMPLE_FLOOR).length;
  const light = starlight(ds.meta.fetchedAt);

  return (
    <div className="wrap page method-page">
      <PageHead kicker="Method" title={<>How the score is <em>made</em></>}
        lede="The formula, a worked example on the live data, and what the number can and cannot tell you." />

      <div className="stack">
        <section className="plate plate-pad" aria-labelledby="m-formula">
          <h2 id="m-formula" className="plate-title">The <em>formula</em></h2>
          <p className="eq num">FES = {WEIGHTS.WGP}×WGP + {WEIGHTS.SSQ}×SSQ + {WEIGHTS.CE}×CE + {WEIGHTS.BCC}×BCC</p>
          <dl className="components">
            {COMPONENTS.map((c) => (
              <div key={c.k}>
                <dt><span className="num gold">{c.k}</span> {c.name} <span className="num weight">× {WEIGHTS[c.k]}</span></dt>
                <dd>{c.what}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            Each component is min-max scaled within the players being compared (0 = the lowest, 1 = the highest),
            the weighted sum is taken, and that sum is rescaled so the population runs from 0 to 10.
          </p>
        </section>

        {top && (
          <section className="plate plate-pad" aria-labelledby="m-work">
            <h2 id="m-work" className="plate-title">A worked <em>example</em></h2>
            <p className="lede" style={{ marginTop: 0 }}>
              {top.row.Player}, the top of {scored.length} forwards with more than {SAMPLE_FLOOR} shots:{' '}
              <span className="num">{top.row.Gls}</span> goals from <span className="num">{top.row.xG.toFixed(2)}</span> xG
              on <span className="num">{top.row.Sh}</span> shots
              {Number.isFinite(top.row.SoT) && <> (<span className="num">{top.row.SoT}</span> on target)</>}
              {Number.isFinite(top.row.BC) && <>, <span className="num">{top.row.BC_Goals}</span> of{' '}
                <span className="num">{top.row.BC}</span> big chances scored</>}.
            </p>
            <table className="board work">
              <thead>
                <tr><th className="l"><span className="th">Component</span></th><th><span className="th">Scaled</span></th>
                  <th><span className="th">× weight</span></th><th><span className="th">= part</span></th></tr>
              </thead>
              <tbody>
                {COMPONENTS.map((c) => (
                  <tr key={c.k}>
                    <td className="l name">{c.k}</td>
                    <td>{top[c.k].toFixed(3)}</td>
                    <td>{WEIGHTS[c.k]}</td>
                    <td>{(top[c.k] * WEIGHTS[c.k]).toFixed(3)}</td>
                  </tr>
                ))}
                <tr className="sum"><td className="l name">Weighted sum</td><td /><td /><td>{work.fe[0].toFixed(3)}</td></tr>
              </tbody>
            </table>
            {work.agrees ? (
              <p className="hint" style={{ marginTop: 12 }}>
                The sums across this population run from <span className="num">{work.min.toFixed(3)}</span> to{' '}
                <span className="num">{work.max.toFixed(3)}</span>. {top.row.Player}&apos;s is the highest, so it maps to{' '}
                <span className="num">10.00</span>: the score says where a player stands among these players, not how
                good a finisher is in absolute terms.
              </p>
            ) : (
              <p className="hint warn" style={{ marginTop: 12 }}>The worked rescale is hidden: it disagreed with the engine.</p>
            )}
          </section>
        )}

        <section className="plate plate-pad" aria-labelledby="m-rel">
          <h2 id="m-rel" className="plate-title">The score is <em>relative</em></h2>
          {top && inAll && (
            <p>
              Change who is being compared and the scores change. {top.row.Player} scores{' '}
              <span className="num">{top.fes.toFixed(2)}</span> among forwards with more than {SAMPLE_FLOOR} shots, and{' '}
              <span className="num">{inAll.fes.toFixed(2)}</span> (rank <span className="num">#{inAll.rank}</span>) among all{' '}
              <span className="num">{everyone.length}</span> forwards with a shot. Every view in this app names its
              population; compare scores only within one.
            </p>
          )}
        </section>

        <section className="plate plate-pad" aria-labelledby="m-floor">
          <h2 id="m-floor" className="plate-title">The sample <em>floor</em></h2>
          <p>
            With no floor, <span className="num">{thin}</span> of the top <span className="num">10</span> forwards have{' '}
            {SAMPLE_FLOOR} shots or fewer: a handful of lucky finishes can top the table. The home page and the
            worked example use forwards with more than <span className="num">{SAMPLE_FLOOR}</span> shots; the rankings let
            you set your own. In the sky, those thin samples are the faint stars.
          </p>
        </section>

        <section className="plate plate-pad" aria-labelledby="m-data">
          <h2 id="m-data" className="plate-title">The <em>data</em></h2>
          <ul className="facts">
            <li>Source: {ds.meta.sources.join(' + ')} (xG, shots and the shot-by-shot record).</li>
            <li>Season {ds.meta.seasonLabel}, a snapshot taken {updatedLabel(ds.meta.fetchedAt).replace('Updated ', '')}:{' '}
              <span className="num">{light.days}</span> days before today.</li>
            <li><span className="num">{ds.meta.counts.players?.toLocaleString('en-GB')}</span> player rows and{' '}
              <span className="num">{ds.meta.counts.shots?.toLocaleString('en-GB')}</span> shots across {ds.meta.leagues.length} leagues.</li>
            <li>A big chance is a shot with xG of at least <span className="num">{ds.meta.bigChanceXg}</span>.</li>
          </ul>
        </section>

        <section className="plate plate-pad" aria-labelledby="m-limits">
          <h2 id="m-limits" className="plate-title">Known <em>limits</em></h2>
          <ul className="facts">
            {ds.meta.caveats.map((c) => <li key={c}>{c}</li>)}
            <li>Scores from different seasons or data sources are never comparable: each is scaled within its own population.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
