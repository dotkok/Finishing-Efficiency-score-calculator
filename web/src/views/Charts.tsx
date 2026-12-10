/**
 * Charts (Round R2, plan §5.000 items 1–8, 18–19): every chart of the
 * original app, redesigned, plus new ones for both seasons. All of them draw
 * the population the filters define (named at the top), a click on any mark
 * opens that player, and each mounts as it comes near the screen.
 *
 * 2025/26 has totals, so every chart runs. 2015/16 publishes scores, ranks and
 * components only (licence, S2), so the charts built on goals, xG and shots
 * step aside and the component charts take their place; its league-level
 * shot analysis lives in the Shots view.
 *
 * 2026-12-09: the charts answer to each other. Point at a player and they
 * light up in all of them; type a player, club or league and the rest step
 * back (a spotlight: the scores do not move); draw your own at the top.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { scaleLinear, scaleSqrt } from 'd3';
import type { CompKey, Filters, Ranked } from '../model.ts';
import { COMPONENTS, leaguesOf, theLeague, unitOf } from '../model.ts';
import { fmt, Segmented, Sheet } from '../ui/primitives.tsx';
import { Diverging, LeagueFlow, Lollipop, MakeUp } from '../charts/Bars.tsx';
import { Explore } from '../charts/Explore.tsx';
import { ChartPlate, goldRamp, linreg, median } from '../charts/kit.tsx';
import type { SP } from '../charts/Scatter.tsx';
import { Scatter } from '../charts/Scatter.tsx';
import { Beeswarm, RankShift } from '../charts/Shapes.tsx';

const SECTIONS = [
  { id: 'ch-explore', label: 'Your own', live: false },
  { id: 'ch-finish', label: 'Finishing', live: false },
  { id: 'ch-order', label: 'The order', live: false },
  { id: 'ch-leagues', label: 'Leagues', live: false },
  { id: 'ch-parts', label: 'The parts', live: false },
];

const niceMax = (v: number) => scaleLinear().domain([0, Math.max(1, v)]).nice(6).domain()[1] as number;

export function Charts({ board, filters, population, selected, onSelect, rankWith, renderPanel, goLeagueShots, search, setSearch, ex, setEx }: {
  board: readonly Ranked[];
  filters: Filters;
  population: string;
  selected: string | null;
  onSelect: (key: string | null) => void;
  /** The same season and data, scored on other filters (null while loading). */
  rankWith: (patch: Partial<Filters>) => Ranked[] | null;
  renderPanel: (p: Ranked) => ReactNode;
  goLeagueShots: () => void;
  /** The spotlight: what is typed in the bar above, or a league picked in a chart. */
  search: string;
  setSearch: (s: string) => void;
  ex: string | null;
  setEx: (s: string | null) => void;
}) {
  const live = board.some((r) => r.totals);
  const byRank = useMemo(() => [...board].sort((a, b) => a.rank - b.rank), [board]);
  const top5 = useMemo(() => new Set(byRank.slice(0, 5).map((r) => r.key)), [byRank]);
  const sel = (k: string) => onSelect(k);
  const p = selected ? board.find((r) => r.key === selected) ?? null : null;
  const t = (r: Ranked) => r.totals!;

  // ── the finishing scatters (2025/26) ──
  const sizes = useMemo(() => {
    if (!live) return null;
    const mx = (f: (r: Ranked) => number) => Math.max(1, ...board.map(f));
    return {
      gls: scaleSqrt().domain([0, mx((r) => t(r).gls)]).range([2, 8]),
      sh: scaleSqrt().domain([0, mx((r) => t(r).sh)]).range([2, 8]),
      xg: scaleSqrt().domain([0, mx((r) => t(r).xg)]).range([2, 8]),
    };
  }, [board, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const xgMax = live ? niceMax(Math.max(...board.map((r) => Math.max(t(r).xg, t(r).gls)))) : 1;
  const hr: SP[] = live ? board.map((r) => ({ d: r, x: t(r).xg, y: r.fes, r: sizes!.gls(t(r).gls), top: r.rank <= 10 })) : [];
  const bubble: SP[] = live ? board.map((r) => ({ d: r, x: t(r).xg, y: t(r).gls, r: sizes!.sh(t(r).sh), fill: goldRamp(r.fes / 10) })) : [];
  const overUnder = useMemo(() => {
    if (!live) return new Set<string>();
    const s = [...board].sort((a, b) => t(b).gMinusXg - t(a).gMinusXg);
    return new Set([...s.slice(0, 3), ...s.slice(-3)].map((r) => r.key));
  }, [board, live]); // eslint-disable-line react-hooks/exhaustive-deps
  const eff: SP[] = live ? board.map((r) => ({ d: r, x: t(r).gls, y: r.fes, r: sizes!.xg(t(r).xg), top: r.rank <= 10 })) : [];
  const effFit = live ? linreg(board.map((r) => t(r).gls), board.map((r) => r.fes)) : null;
  const shg: SP[] = live ? board.map((r) => ({ d: r, x: t(r).sh, y: t(r).gls, r: 3.2, fill: goldRamp(r.fes / 10) })) : [];
  const shgFit = live ? linreg(board.map((r) => t(r).sh), board.map((r) => t(r).gls)) : null;
  const shMax = live ? niceMax(Math.max(...board.map((r) => t(r).sh))) : 1;
  // 2015/16's H–R: no xG may be published, so shot selection (a published
  // component) stands in for the chances a player got (plan §5.000 item 18)
  const hrSb: SP[] = live ? [] : board.filter((r) => Number.isFinite(r.comps.SSQ))
    .map((r) => ({ d: r, x: r.comps.SSQ, y: r.fes, r: 3.4, top: r.rank <= 10 }));
  const glsMax = live ? niceMax(Math.max(...board.map((r) => t(r).gls))) : 1;

  // ── the component matrix (both seasons) ──
  const [ax, setAx] = useState<{ x: CompKey; y: CompKey }>({ x: 'SSQ', y: 'CE' });
  const nm = (k: CompKey) => COMPONENTS.find((c) => c.k === k)!.short;
  const matrix: SP[] = board.filter((r) => Number.isFinite(r.comps[ax.x]) && Number.isFinite(r.comps[ax.y]))
    .map((r) => ({ d: r, x: r.comps[ax.x], y: r.comps[ax.y], r: 3.2, top: r.rank <= 10 }));

  // ── rank shifts (both seasons) ──
  const leagues = useMemo(() => leaguesOf(board.map((r) => r.league)), [board]);
  const unit = unitOf(leagues);
  const [shiftMode, setShiftMode] = useState<'league' | 'pos'>('league');
  const [shiftLg, setShiftLg] = useState<string | null>(null);
  const lg = shiftLg && leagues.includes(shiftLg) ? shiftLg : filters.leagues.length === 1 ? filters.leagues[0] : leagues[0];
  const shift = useMemo(() => {
    if (shiftMode === 'league') {
      const within = rankWith({ leagues: [lg] });
      const across = rankWith({ leagues: [] });
      if (!within || !across) return null;
      const at = new Map(across.map((r) => [r.key, r.rank]));
      return within.slice(0, 15).filter((r) => at.has(r.key)).map((r) => ({ key: r.key, name: r.name, a: r.rank, b: at.get(r.key)! }));
    }
    const fwd = rankWith({ pos: 'F' });
    const out = rankWith({ pos: 'FMD' });
    if (!fwd || !out) return null;
    const at = new Map(out.map((r) => [r.key, r.rank]));
    return fwd.slice(0, 15).filter((r) => at.has(r.key)).map((r) => ({ key: r.key, name: r.name, a: r.rank, b: at.get(r.key)! }));
  }, [shiftMode, lg, rankWith]);

  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const xgTip = (r: Ranked) => r.totals ? `${r.totals.gls} G · ${fmt.xg(r.totals.xg)} xG · ${r.totals.sh} shots` : '';
  const LegendTop = <span><i className="k-top" />Top 10 by FES</span>;
  const ramp = <span className="ramp"><i style={{ background: goldRamp(0) }} /><i style={{ background: goldRamp(0.5) }} /><i style={{ background: goldRamp(1) }} />colour = FES, low to high</span>;

  return (
    <div className="charts">
      <div className="charts-bar">
        <p className="population kicker">{population}</p>
        <nav className="jump" aria-label="Chart sections">
          {SECTIONS.filter((s) => live || !s.live).map((s) => (
            <button key={s.id} type="button" className="chip" onClick={() => jump(s.id)}>{s.id === 'ch-leagues' && unit === 'competition' ? 'Competitions' : s.label}</button>
          ))}
        </nav>
      </div>

      <section id="ch-explore" className="csec" aria-label="Draw your own chart">
        <div className="cgrid">
          <Explore board={board} live={live} ex={ex} setEx={setEx} selected={selected} onSelect={sel} />
        </div>
      </section>

      {live ? (
        <section id="ch-finish" className="csec" aria-labelledby="ch-finish-h">
          <h2 id="ch-finish-h" className="csec-h">Finishing against the <em>chances</em></h2>
          <div className="cgrid">
            <ChartPlate id="c-hr" title="Chances against finishing"
              guide="Across: xG, the chances a player got. Up: how well they finished them. The dashed lines are the medians; size is goals.">
              {(w) => (
                <Scatter w={w} pts={hr} xDom={[0, xgMax]} yDom={[0, 10]} headroom={0.1} xTitle="xG" yTitle="FES" yFmt={(v) => String(v)}
                  quads={{ x: median(board.map((r) => t(r).xg)), y: median(board.map((r) => r.fes)),
                    names: ['Efficient but quiet', 'Clinical elite', 'Low impact', 'High volume'] }}
                  labelKeys={top5} selected={selected} onSelect={sel} tip={xgTip}
                  aria={`FES against xG for ${hr.length} players, split at the medians into four groups.`}
                  legend={<>{LegendTop}<span><i className="k-pt" />Others · size = goals</span></>} />
              )}
            </ChartPlate>
            <ChartPlate id="c-bubble" title="Goals against expected goals"
              guide="Above the line, a player scored more than their chances were worth. Size is shots; colour is FES.">
              {(w) => (
                <Scatter w={w} pts={bubble} xDom={[0, xgMax]} yDom={[0, xgMax]} xTitle="xG" yTitle="Goals"
                  lines={[{ x1: 0, y1: 0, x2: xgMax, y2: xgMax, cls: 'parity', label: 'goals = xG' }]}
                  labelKeys={overUnder} selected={selected} onSelect={sel} tip={(r) => `${fmt.signed(t(r).gMinusXg)} against xG · ${t(r).sh} shots`}
                  aria={`Goals against xG for ${bubble.length} players; the three furthest above and below the line are named.`}
                  legend={<>{ramp}<span><i className="k-line" />Goals = xG</span></>} />
              )}
            </ChartPlate>
            <ChartPlate id="c-eff" title="Goals against efficiency"
              guide={effFit ? `Do the top scorers finish best? The fitted line explains ${Math.round(effFit.r2 * 100)}% of the spread (R² ${effFit.r2.toFixed(2)}). Size is xG.` : 'Size is xG.'}>
              {(w) => (
                <Scatter w={w} pts={eff} xDom={[0, glsMax]} yDom={[0, 10]} xTitle="Goals" yTitle="FES"
                  lines={effFit ? [{ x1: 0, y1: effFit.intercept, x2: glsMax, y2: effFit.intercept + effFit.slope * glsMax, cls: 'fit', label: `R² ${effFit.r2.toFixed(2)}` }] : []}
                  labelKeys={top5} selected={selected} onSelect={sel} tip={xgTip}
                  aria={`FES against goals for ${eff.length} players${effFit ? `, R squared ${effFit.r2.toFixed(2)}` : ''}.`}
                  legend={<>{LegendTop}<span><i className="k-pt" />Others · size = xG</span><span><i className="k-line" />Fitted line</span></>} />
              )}
            </ChartPlate>
            <ChartPlate id="c-shg" title="Shots against goals"
              guide={shgFit ? `In this view, about 1 goal for every ${Math.round(1 / Math.max(shgFit.slope, 0.001))} shots (R² ${shgFit.r2.toFixed(2)}). Colour is FES: who beats the line, and by how much.` : undefined}>
              {(w) => (
                <Scatter w={w} pts={shg} xDom={[0, shMax]} yDom={[0, glsMax]} xTitle="Shots" yTitle="Goals"
                  lines={shgFit ? [{ x1: 0, y1: Math.max(0, shgFit.intercept), x2: shMax, y2: shgFit.intercept + shgFit.slope * shMax, cls: 'fit', label: `≈ 1 goal per ${Math.round(1 / Math.max(shgFit.slope, 0.001))} shots` }] : []}
                  labelKeys={top5} selected={selected} onSelect={sel} tip={xgTip}
                  aria={`Goals against shots for ${shg.length} players${shgFit ? `: about one goal per ${Math.round(1 / shgFit.slope)} shots` : ''}.`}
                  legend={<>{ramp}<span><i className="k-line" />Fitted line</span></>} />
              )}
            </ChartPlate>
          </div>
        </section>
      ) : (
        <section id="ch-finish" className="csec" aria-labelledby="ch-finish-h">
          <h2 id="ch-finish-h" className="csec-h">Finishing against the <em>chances</em></h2>
          <p className="hint sb-note">
            Charts built on goals, xG and shots need a season with counts (2025/26, 2026/27): StatsBomb's licence lets this app publish 2015/16's scores and
            ranks, not the counts behind them. Here shot selection stands in for the chances.{' '}
            <button type="button" className="link" onClick={goLeagueShots}>2015/16's league shot analysis is under Shots</button>.
          </p>
          <div className="cgrid">
            <ChartPlate id="c-hr" wide title="Chances against finishing"
              guide="Across: shot selection, how good the chances were (0 lowest in view, 1 highest). Up: FES. The dashed lines are the medians.">
              {(w) => (
                <Scatter w={w} pts={hrSb} xDom={[0, 1]} yDom={[0, 10]} headroom={0.1} xTitle="Shot selection" yTitle="FES"
                  xFmt={(v) => v.toFixed(1)} yFmt={(v) => String(v)}
                  quads={{ x: median(hrSb.map((q) => q.x)), y: median(hrSb.map((q) => q.y)),
                    names: ['Beats poor chances', 'Clinical elite', 'Low impact', 'Good chances, wasted'] }}
                  labelKeys={top5} selected={selected} onSelect={sel}
                  tip={(r) => `Shot selection ${r.comps.SSQ.toFixed(2)} · conversion ${r.comps.CE.toFixed(2)}`}
                  aria={`FES against shot selection for ${hrSb.length} players, split at the medians into four groups.`}
                  legend={<>{LegendTop}<span><i className="k-pt" />Others</span></>} />
              )}
            </ChartPlate>
          </div>
        </section>
      )}

      <section id="ch-order" className="csec" aria-labelledby="ch-order-h">
        <h2 id="ch-order-h" className="csec-h">The <em>order</em></h2>
        <div className="cgrid">
          <ChartPlate id="c-lolli" title="The top of the table" guide={live ? 'Rank the field by any number; the dot grows with goals.' : 'Rank the field by the score or any part of it.'} minH={740}>
            {(w) => <Lollipop w={w} board={board} selected={selected} onSelect={sel} />}
          </ChartPlate>
          <ChartPlate id="c-make" title="What the top 30's scores are made of" guide="Each part weighted as the formula weights it; the longer the bar, the higher the score." minH={720}>
            {(w) => <MakeUp w={w} rows={byRank.slice(0, 30)} selected={selected} onSelect={sel} />}
          </ChartPlate>
          {live ? (
            <ChartPlate id="c-div" wide title="Beating the chances" guide="Goals minus xG. A high score is not always a lucky one." minH={940}>
              {(w) => <Diverging w={w} board={board} selected={selected} onSelect={sel} />}
            </ChartPlate>
          ) : null}
        </div>
      </section>

      <section id="ch-leagues" className="csec" aria-labelledby="ch-leagues-h">
        <h2 id="ch-leagues-h" className="csec-h">The <em>{unit}s</em></h2>
        <div className="cgrid">
          <ChartPlate id="c-swarm" title={`Every player, by ${unit}`} guide={`Each dot is a player, placed by FES; the tick is the ${unit}'s median. Press a ${unit} to highlight it in every chart.`} wide minH={420}>
            {(w) => <Beeswarm w={w} board={board} selected={selected} onSelect={sel}
              league={leagues.find((l) => l === search) ?? null} onLeague={(l) => setSearch(l ?? '')} />}
          </ChartPlate>
          <ChartPlate id="c-flow" title={`How each ${unit}'s finishers spread`} guide={`Players by their percentile in this view: the more gold, the more of the ${unit}'s finishers sit near the top.`} wide minH={260}>
            {(w) => <LeagueFlow w={w} board={board} onSelect={sel} />}
          </ChartPlate>
        </div>
      </section>

      <section id="ch-parts" className="csec" aria-labelledby="ch-parts-h">
        <h2 id="ch-parts-h" className="csec-h">The <em>parts</em></h2>
        <div className="cgrid">
          <ChartPlate id="c-matrix" title="Any two parts of the score"
            guide="Each part runs 0 (lowest in view) to 1 (highest). The dashed lines are the medians."
            tools={(
              <div className="axpick">
                <label className="kicker" htmlFor="ax-x">Across</label>
                <select id="ax-x" className="input" value={ax.x} onChange={(e) => setAx((a) => ({ ...a, x: e.target.value as CompKey }))}>
                  {COMPONENTS.filter((c) => c.k !== ax.y).map((c) => <option key={c.k} value={c.k}>{c.name}</option>)}
                </select>
                <label className="kicker" htmlFor="ax-y">Up</label>
                <select id="ax-y" className="input" value={ax.y} onChange={(e) => setAx((a) => ({ ...a, y: e.target.value as CompKey }))}>
                  {COMPONENTS.filter((c) => c.k !== ax.x).map((c) => <option key={c.k} value={c.k}>{c.name}</option>)}
                </select>
              </div>
            )}>
            {(w) => (
              <Scatter w={w} pts={matrix} xDom={[0, 1]} yDom={[0, 1]} headroom={0.1} xTitle={nm(ax.x)} yTitle={nm(ax.y)}
                xFmt={(v) => v.toFixed(1)} yFmt={(v) => v.toFixed(1)}
                quads={{ x: median(matrix.map((q) => q.x)), y: median(matrix.map((q) => q.y)),
                  names: [`${nm(ax.y)} only`, 'Both', 'Neither', `${nm(ax.x)} only`] }}
                labelKeys={top5} selected={selected} onSelect={sel}
                tip={(r) => `${nm(ax.x)} ${fmt.comp(r.comps[ax.x])} · ${nm(ax.y)} ${fmt.comp(r.comps[ax.y])}`}
                aria={`${nm(ax.y)} against ${nm(ax.x)} for ${matrix.length} players.`}
                legend={<>{LegendTop}<span><i className="k-pt" />Others</span></>} />
            )}
          </ChartPlate>
          <ChartPlate id="c-shift" title="Change the field, change the order"
            guide={shiftMode === 'league'
              ? `The top 15 in ${theLeague(lg ?? '')}, then where they rank against every ${unit} at once. A score is only ever relative to its field.`
              : 'The top 15 forwards, then where they rank among all outfield players.'}
            tools={(
              <div className="axpick">
                <Segmented label="Compare" value={shiftMode} onChange={setShiftMode}
                  options={[{ value: 'league', label: unit === 'league' ? 'League → all' : 'Competition → all' }, { value: 'pos', label: 'Forwards → outfield' }]} />
                {shiftMode === 'league' && leagues.length > 1 && (
                  <select className="input" aria-label={unit === 'league' ? 'League' : 'Competition'} value={lg} onChange={(e) => setShiftLg(e.target.value)}>
                    {leagues.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                )}
              </div>
            )} minH={420}>
            {(w) => shift
              ? <RankShift w={w} items={shift} selected={selected} onSelect={sel}
                  aLabel={shiftMode === 'league' ? `In ${theLeague(lg ?? '')}` : 'Among forwards'}
                  bLabel={shiftMode === 'league' ? `All ${unit}s` : 'All outfield'} />
              : <p className="hint">Loading the season…</p>}
          </ChartPlate>
        </div>
      </section>

      {p && (
        <Sheet label={`${p.name}, player profile`} onClose={() => onSelect(null)}>{renderPanel(p)}</Sheet>
      )}
    </div>
  );
}
