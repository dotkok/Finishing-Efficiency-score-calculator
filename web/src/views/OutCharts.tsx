/**
 * Charts (Outfield impact): FES's own chart page for any score. The same
 * behaviour throughout: point at a player and they light up in every chart,
 * type a name to spotlight, drag a box to zoom, press to open the player.
 * Each score brings one chart of its own, drawn for the question it raises.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import { leaguesOf } from '../model.ts';
import type { LensId, OutData } from '../out.ts';
import { ALL, lensOf, outMeasure, PART_NAMES, PART_W, roleOf } from '../out.ts';
import type { Part } from '../charts/Bars.tsx';
import { Diverging, LeagueFlow, Lollipop, MakeUp } from '../charts/Bars.tsx';
import { Explore } from '../charts/Explore.tsx';
import type { Zone } from '../charts/field.tsx';
import { inZone, WhereMap } from '../charts/field.tsx';
import { GoalMoves } from '../charts/GoalMoves.tsx';
import { ChartPlate, median } from '../charts/kit.tsx';
import { SpotContext } from '../charts/link.ts';
import { MatchByMatch } from '../charts/matches.tsx';
import type { RefLine, SP } from '../charts/Scatter.tsx';
import { Scatter } from '../charts/Scatter.tsx';
import { Beeswarm } from '../charts/Shapes.tsx';
import { Peek } from '../ui/preview/Peek.tsx';
import { hush, PeekHere } from '../ui/preview/peek.ts';
import { say, Segmented, Sheet, topTen } from '../ui/primitives.tsx';

const niceMax = (v: number) => scaleLinear().domain([0, Math.max(1e-6, v)]).nice(6).domain()[1] as number;
const fit = (v: number[], lo: number, hi: number): [number, number] => {
  const d = scaleLinear().domain([Math.min(...v), Math.max(...v)]).nice(6).domain() as [number, number];
  return [Math.max(lo, d[0]), Math.min(hi, d[1])];
};
const pct = (v: number) => `${Math.round(v * 100)}%`;
const n1 = (v: number) => v.toFixed(1);
type Props = { board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void };
const c = (r: Ranked) => r.o!.c;
const top5 = (board: readonly Ranked[]) => new Set(board.slice(0, 5).map((r) => r.key));
const Key = ({ board, by }: { board: readonly Ranked[]; by: LensId }) => <><span><i className="k-top" />{topTen(board)} by {lensOf(by).name.toLowerCase()}</span><span><i className="k-pt" />Others</span></>;

// ── one chart for each score ────────────────────────────────────────────

/** Ball-winning: who steps in, and who stands behind. */
function FrontFoot({ board, selected, onSelect }: Props) {
  const [adj, setAdj] = useState(false);
  const [a, b] = adj ? ['ffa', 'lla'] : ['ff', 'll'];
  const pts: SP[] = board.map((r) => ({ d: r, x: c(r)[a], y: c(r)[b], r: 3.4, top: r.rank <= 10 }));
  const dx = niceMax(Math.max(...pts.map((p) => p.x)));
  const dy = niceMax(Math.max(...pts.map((p) => p.y)));
  return (
    <ChartPlate id="c-sig" wide title={<>Front foot or <em>last line?</em></>} minH={520}
      guide="Across: tackles and interceptions a game, stepping in. Up: clearances and blocks, standing behind. The dashed lines are the medians."
      tools={<Segmented label="Counted" value={adj ? 'adj' : 'raw'} onChange={(v) => setAdj(v === 'adj')} options={[{ value: 'raw', label: 'As it happened' }, { value: 'adj', label: 'Sharing the ball evenly', title: 'Adjusted for how much of the ball the team has: a team without it defends more' }]} />}>
      {(w) => (
        <Scatter w={w} pts={pts} xDom={[0, dx]} yDom={[0, dy]} headroom={0.08} xTitle="Tackles + interceptions" yTitle="Clearances + blocks" xVal={n1} yVal={n1}
          quads={{ x: median(pts.map((p) => p.x)), y: median(pts.map((p) => p.y)), names: ['Last line', 'Both', 'Quiet', 'Front foot'] }}
          labelKeys={top5(board)} selected={selected} onSelect={onSelect} tip={(r) => `${n1(c(r)[a])} stepping in · ${n1(c(r)[b])} last line`}
          aria={`Tackles and interceptions against clearances and blocks for ${pts.length} players.`} legend={<Key board={board} by="ball" />} />
      )}
    </ChartPlate>
  );
}

/** How far a share of wins strays from the position's, and whether luck alone could take it there. */
function band(rows: readonly Ranked[], n: string, won: string, max: number) {
  const tries = rows.reduce((t, r) => t + c(r)[n], 0);
  const p = tries ? rows.reduce((t, r) => t + c(r)[n] * c(r)[won], 0) / tries : 0.5;
  const edge = (s: 1 | -1) => Array.from({ length: 60 }, (_, i): [number, number] => {
    const k = 3 + ((max - 3) * i) / 59;
    return [k, p + s * 1.96 * Math.sqrt((p * (1 - p)) / k)];
  });
  const z = (r: Ranked) => (c(r)[won] - p) / Math.sqrt((p * (1 - p)) / Math.max(1, c(r)[n]));
  return { p, curves: [1, -1].map((s) => ({ pts: edge(s as 1 | -1), cls: 'luck' })), z };
}
function Luck({ board, selected, onSelect, n, won, what, tries, by }: Props & { n: string; won: string; what: string; tries: string; by: LensId }) {
  const rows = board.filter((r) => c(r)[n] >= 8 && Number.isFinite(c(r)[won]));
  const max = niceMax(Math.max(8, ...rows.map((r) => c(r)[n])));
  const { p, curves, z } = useMemo(() => band(rows, n, won, max), [board, n, won, max]); // eslint-disable-line react-hooks/exhaustive-deps
  const pts: SP[] = rows.map((r) => ({ d: r, x: c(r)[n], y: c(r)[won], r: 3.4, top: Math.abs(z(r)) > 1.96 }));
  const far = new Set([...rows].sort((x, y) => Math.abs(z(y)) - Math.abs(z(x))).slice(0, 8).filter((r) => Math.abs(z(r)) > 1.96).map((r) => r.key));
  const dom = fit(pts.map((q) => q.y), 0, 1);
  const out = rows.filter((r) => Math.abs(z(r)) > 1.96);
  return (w: number) => (
    <>
      <Scatter w={w} pts={pts} xDom={[0, max]} yDom={dom} xTitle={tries} yTitle={what} yFmt={pct} yVal={pct} xVal={(v) => String(Math.round(v))} curves={curves}
        lines={[{ x1: 0, y1: p, x2: max, y2: p, cls: 'fit', label: `average ${pct(p)}` } as RefLine]}
        labelKeys={far} selected={selected} onSelect={onSelect} tip={(r) => `${Math.round(c(r)[n] * c(r)[won])} of ${c(r)[n]} won`}
        aria={`${what} against ${tries.toLowerCase()} for ${pts.length} players. ${out.length} are further from the average than luck alone would take them.`}
        legend={<><span><i className="k-top" />Further than luck would take them ({out.filter((r) => z(r) > 0).length} above, {out.filter((r) => z(r) < 0).length} below)</span><span><i className="k-pt" />Could be luck</span><span><i className="k-line" />The edge of luck</span></>} />
      <p className="hint">Anyone between the dashed lines could be there by luck: with few tries a share swings widely. {by === 'duel' ? 'Players with at least 8 duels.' : 'Players with at least 8 tries.'}</p>
    </>
  );
}
function Skill(props: Props) {
  const [kind, setKind] = useState<'gt' | 'at'>('gt');
  const draw = Luck({ ...props, by: 'duel', n: kind, won: kind === 'gt' ? 'gw' : 'aw', what: kind === 'gt' ? 'Ground duels won' : 'Headers won', tries: kind === 'gt' ? 'Ground duels' : 'Headers challenged for' });
  return (
    <ChartPlate id="c-sig" wide title={<>Skill or <em>luck?</em></>} minH={520} guide="Across: how many duels. Up: the share won. The more they fight, the less luck can explain."
      tools={<Segmented label="Which duels" value={kind} onChange={setKind} options={[{ value: 'gt', label: 'On the ground' }, { value: 'at', label: 'In the air' }]} />}>
      {draw}
    </ChartPlate>
  );
}
function Risk(props: Props) {
  const [kind, setKind] = useState<'won' | 'lost'>('won');
  const draw = Luck({ ...props, by: 'drib', n: 'dt', won: 'dw', what: 'Dribbles won', tries: 'Dribbles tried' });
  const rows = props.board.filter((r) => Number.isFinite(c(r).lost));
  const pts: SP[] = rows.map((r) => ({ d: r, x: c(r).dt90, y: c(r).lost, r: 3.4, top: r.rank <= 10 }));
  return (
    <ChartPlate id="c-sig" wide title={<>Worth the <em>risk?</em></>} minH={520}
      guide={kind === 'won' ? 'Across: dribbles tried this season. Up: the share won.' : 'Across: dribbles tried a game. Up: balls lost for every 100 touches. Bottom right is trying a lot and keeping it.'}
      tools={<Segmented label="Set against" value={kind} onChange={setKind} options={[{ value: 'won', label: 'Share won' }, { value: 'lost', label: 'Balls lost' }]} />}>
      {kind === 'won' ? draw : (w) => (
        <Scatter w={w} pts={pts} xDom={[0, niceMax(Math.max(...pts.map((p) => p.x)))]} yDom={[0, niceMax(Math.max(...pts.map((p) => p.y)))]} headroom={0.08} xTitle="Dribbles tried a game" yTitle="Balls lost per 100" xVal={n1} yVal={n1}
          quads={{ x: median(pts.map((p) => p.x)), y: median(pts.map((p) => p.y)), names: ['Careless', 'High risk', 'Safe', 'Worth it'] }}
          labelKeys={top5(props.board)} selected={props.selected} onSelect={props.onSelect} tip={(r) => `${n1(c(r).dt90)} tried · ${n1(c(r).lost)} lost per 100`}
          aria={`Balls lost against dribbles tried for ${pts.length} players.`} legend={<Key board={props.board} by="drib" />} />
      )}
    </ChartPlate>
  );
}

/** Passing: what a pass is worth against how hard it was. */
function Better({ board, selected, onSelect }: Props) {
  const rows = board.filter((r) => Number.isFinite(c(r).exp) && Number.isFinite(c(r).cmp));
  const pts: SP[] = rows.map((r) => ({ d: r, x: c(r).exp, y: c(r).cmp, r: 3.4, top: r.rank <= 10 }));
  const far = new Set([...rows].sort((a, b) => Math.abs(c(b).cmp - c(b).exp) - Math.abs(c(a).cmp - c(a).exp)).slice(0, 6).map((r) => r.key));
  const all = fit(pts.flatMap((p) => [p.x, p.y]), 0, 1);
  return (
    <>
      <ChartPlate id="c-sig" wide title={<>More passes than <em>expected</em></>} minH={520} guide="Across: the share of passes like theirs that is usually completed. Up: the share they completed. Above the line is better than expected.">
        {(w) => (
          <Scatter w={w} pts={pts} xDom={all} yDom={all} xTitle="Expected" yTitle="Completed" xFmt={pct} yFmt={pct} xVal={pct} yVal={pct}
            lines={[{ x1: all[0], y1: all[0], x2: all[1], y2: all[1], cls: 'parity', label: 'as expected' }]}
            labelKeys={far} selected={selected} onSelect={onSelect} tip={(r) => `${c(r).pax > 0 ? '+' : '−'}${Math.abs(c(r).pax).toFixed(1)} passes a game above expected`}
            aria={`Pass completion against what was expected, for ${pts.length} players.`} legend={<><Key board={board} by="pass" /><span><i className="k-line" />As expected</span></>} />
        )}
      </ChartPlate>
      <ChartPlate id="c-gap" wide title="Passes above expected" guide="Passes a game they completed and the average player would not have." minH={940}>
        {(w) => <Diverging w={w} board={rows} selected={selected} onSelect={onSelect} gapOf={{ get: (r) => c(r).pax, axis: 'passes above expected a game', over: 'Completes more than expected', under: 'Completes fewer', say: (r) => `${pct(c(r).cmp)} completed, ${pct(c(r).exp)} expected`, first: 'gaps' }} />}
      </ChartPlate>
    </>
  );
}

/** Creating: chances made, against the assists they turned into. */
function Owed({ board, selected, onSelect }: Props) {
  const pts: SP[] = board.map((r) => ({ d: r, x: c(r).xa, y: c(r).a, r: 3.4, top: r.rank <= 10 }));
  const m = niceMax(Math.max(...pts.flatMap((p) => [p.x, p.y])));
  const gap = (r: Ranked) => c(r).a - c(r).xa;
  const s = [...board].sort((a, b) => gap(b) - gap(a));
  const far = new Set([...s.slice(0, 3), ...s.slice(-3)].map((r) => r.key));
  return (
    <>
      <ChartPlate id="c-sig" wide title={<>Owed an <em>assist</em></>} minH={520} guide="Across: the assists their chances were worth. Up: the assists they got. Below the line, team-mates are missing what they make.">
        {(w) => (
          <Scatter w={w} pts={pts} xDom={[0, m]} yDom={[0, m]} xTitle="Expected assists (xA)" yTitle="Assists" xVal={n1} yVal={(v) => String(Math.round(v))}
            lines={[{ x1: 0, y1: 0, x2: m, y2: m, cls: 'parity', label: 'assists = xA' }]} labelKeys={far} selected={selected} onSelect={onSelect}
            tip={(r) => `${c(r).a} assists from ${n1(c(r).xa)} xA`} aria={`Assists against expected assists for ${pts.length} players.`} legend={<><Key board={board} by="crea" /><span><i className="k-line" />Assists = xA</span></>} />
        )}
      </ChartPlate>
      <ChartPlate id="c-gap" wide title="Paid and owed" guide="Assists less expected assists: who the finishing flatters, and who it lets down." minH={940}>
        {(w) => <Diverging w={w} board={board} selected={selected} onSelect={onSelect} gapOf={{ get: gap, axis: 'assists − xA', over: 'More assists than the chances were worth', under: 'Owed', say: (r) => `${c(r).a} assists from ${n1(c(r).xa)} xA`, first: 'gaps' }} />}
      </ChartPlate>
    </>
  );
}

/** Chances: how many they get, how good each one is, and what became of them. */
const WORTH = [0.1, 0.2, 0.4, 0.6];
function ManyOrGood({ board, selected, onSelect }: Props) {
  const [kind, setKind] = useState<'many' | 'took'>('many');
  const rows = board.filter((r) => c(r).nsh >= 5 && Number.isFinite(c(r).xps));
  const pts: SP[] = rows.map((r) => ({ d: r, x: kind === 'many' ? c(r).nsh90 : c(r).npx, y: kind === 'many' ? c(r).xps : c(r).gls, r: 3.4, top: r.rank <= 10 }));
  const dx = niceMax(Math.max(...pts.map((p) => p.x)));
  const dy = niceMax(Math.max(...pts.map((p) => p.y)));
  // every point on a curve is worth the same: many poor shots, or a few good ones
  const curves = WORTH.map((k) => ({
    pts: Array.from({ length: 80 }, (_, i): [number, number] => {
      const x = k / dy + ((dx - k / dy) * i) / 79;
      return [x, k / x];
    }).filter(([x]) => x > 0 && x <= dx), cls: 'luck',
  })).filter((q) => q.pts.length > 1);
  const m = Math.min(dx, dy);
  return (
    <ChartPlate id="c-sig" wide title={kind === 'many' ? <>Many, or <em>good ones?</em></> : <>Got, and <em>taken</em></>} minH={520}
      guide={kind === 'many' ? 'Across: shots a game. Up: how good the average one is. Penalties left out.' : 'Across: the goals their chances were worth. Up: the goals they got.'}
      tools={<Segmented label="Set against" value={kind} onChange={setKind} options={[{ value: 'many', label: 'How many, how good' }, { value: 'took', label: 'Got, and taken' }]} />}>
      {(w) => (
        <>
          <Scatter w={w} pts={pts} xDom={[0, dx]} yDom={[0, dy]} headroom={kind === 'many' ? 0.08 : 0}
            xTitle={kind === 'many' ? 'Shots a game' : 'Expected goals, no penalties'} yTitle={kind === 'many' ? 'xG a shot' : 'Goals'} xVal={n1} yVal={kind === 'many' ? (v) => v.toFixed(2) : (v) => String(Math.round(v))}
            curves={kind === 'many' ? curves : undefined} lines={kind === 'many' ? undefined : [{ x1: 0, y1: 0, x2: m, y2: m, cls: 'parity', label: 'goals = chances' }]}
            labelKeys={top5(board)} selected={selected} onSelect={onSelect} tip={(r) => `${c(r).npx90.toFixed(2)} xG a game · ${c(r).gls} goals from ${c(r).nsh} shots`}
            aria={kind === 'many' ? `How good the average shot is against shots a game, for ${pts.length} players.` : `Goals against the goals their chances were worth, for ${pts.length} players.`}
            legend={<><Key board={board} by="chan" />{kind === 'many' && <span><i className="k-line" />Worth the same: {WORTH.slice(0, curves.length).join(', ')} goals a game</span>}</>} />
          <p className="hint">{kind === 'many' ? 'Each dashed line joins players whose chances add up to the same: many poor shots, or a few good ones. Players with at least 5 shots.' : 'Above the line they score more than the chances were worth, and Finishing says by how much. Goals here include penalties; the chances do not.'}</p>
        </>
      )}
    </ChartPlate>
  );
}

/** Overall: the game without the ball against the game with it. */
function TwoEnds({ board, selected, onSelect }: Props) {
  const [off, on] = [outMeasure('off'), outMeasure('on')];
  const pts: SP[] = board.filter((r) => Number.isFinite(off.get(r)) && Number.isFinite(on.get(r))).map((r) => ({ d: r, x: off.get(r), y: on.get(r), r: 3.4, top: r.rank <= 10 }));
  return (
    <ChartPlate id="c-sig" wide title={<>Two ends of the <em>pitch</em></>} minH={520} guide="Across: ball-winning and duels, the game without the ball. Up: passing, creating and dribbling, the game with it.">
      {(w) => (
        <Scatter w={w} pts={pts} xDom={[0, 10]} yDom={[0, 10]} xTitle="Without the ball" yTitle="With the ball" xVal={n1} yVal={n1}
          quads={{ x: 5, y: 5, names: ['With it', 'Both', 'Neither', 'Without it'] }} labelKeys={top5(board)} selected={selected} onSelect={onSelect}
          tip={(r) => `${n1(off.get(r))} without · ${n1(on.get(r))} with · overall ${n1(r.all ?? NaN)}`} aria={`Scores with and without the ball for ${pts.length} players.`} legend={<Key board={board} by="all" />} />
      )}
    </ChartPlate>
  );
}
const SIG: Record<Exclude<LensId, 'fin'>, (p: Props) => ReactNode> = { all: TwoEnds, ball: FrontFoot, duel: Skill, pass: Better, crea: Owed, drib: Risk, chan: ManyOrGood };

export function OutCharts({ out, board, role, by, population, selected, onSelect, onPick, onProfile, renderPanel, search, setSearch, spot, ex, setEx }: {
  out: OutData; board: readonly Ranked[]; role: number; by: Exclude<LensId, 'fin'>; population: string;
  selected: string | null; onSelect: (key: string | null) => void; onPick: (pid: number) => void; onProfile: (pid: number) => void; renderPanel: (p: Ranked) => ReactNode;
  search: string; setSearch: (s: string) => void; spot: ReadonlySet<string> | null; ex: string | null; setEx: (s: string | null) => void;
}) {
  // someone followed among the goals is followed there: their profile used to open over the moves
  const [quiet, setQuiet] = useState<string | null>(null);
  const sel = (k: string) => { hush(k); setQuiet(null); onSelect(k); };
  const p = selected ? board.find((r) => r.key === selected) ?? null : null;
  const L = lensOf(by);
  const R = roleOf(out, role);
  const every = role === ALL;
  const [zone, setZone] = useState<Zone | null>(null);
  // a box on the pitch spotlights whoever plays inside it, in every chart
  const lit = useMemo(() => {
    if (!zone) return spot;
    return new Set(board.filter((r) => Number.isFinite(c(r).ax) && inZone(zone, c(r).ax, c(r).ay) && (!spot || spot.has(r.key))).map((r) => r.key));
  }, [zone, spot, board]);
  const parts: Part[] = useMemo(() => {
    if (by !== 'all') return PART_NAMES[L.i].map((name, k) => ({ k: name, short: name, name, w: PART_W[L.i][k], get: (r: Ranked) => (r.o!.p[L.i]?.[k] ?? NaN) / 100 }));
    const w = R.w;
    // with every position here, each player's parts weigh what they weigh in their own
    const of = (r: Ranked) => (every ? out.roles[r.o!.role].w : w);
    const mk = (k: string, ix: number[]): Part => ({
      k, short: k, name: k, w: Math.round(ix.reduce((t, i) => t + w[i], 0) * 100) / 100,
      ...(every ? { wt: (r: Ranked) => ix.reduce((t, i) => t + of(r)[i], 0) } : {}),
      get: (r) => {
        const w = of(r);
        const t = ix.reduce((q, i) => q + w[i], 0);
        return t ? ix.reduce((q, i) => q + (r.o!.s[i] ?? 5) * w[i], 0) / t / 10 : NaN;
      },
    });
    // five colours can be told apart, so where chances count, passing and creating share one
    const mid = w[5] ? [mk('Passing and creating', [2, 3])] : [mk('Passing', [2]), mk('Creating', [3])];
    return [mk('Without the ball', [0, 1]), ...mid, mk('Dribbling', [4]), mk('Chances', [5]), mk('Finishing', [6])].filter((q) => q.w > 0);
  }, [by, L.i, R, every, out]);
  const leagues = useMemo(() => leaguesOf(board.map((r) => r.league)), [board]);
  const Sig = SIG[by];
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const SECTIONS = [['ch-explore', 'Your own'], ['ch-sig', L.name], ['ch-order', 'The order'], ['ch-where', 'Where'], ['ch-match', 'Match by match'], ['ch-leagues', 'Leagues'], ...(by === 'crea' ? [['ch-goals', 'Goals']] : [])];
  if (!board.length) return <p className="empty">No players match these filters.</p>;
  return (
    <PeekHere.Provider value="charts-rest">
    <SpotContext.Provider value={lit}>
      <div className="charts out">
        <div className="charts-bar">
          <p className="population kicker">{population}</p>
          <nav className="jump" aria-label="Chart sections">
            {SECTIONS.map(([id, label]) => <button key={id} type="button" className="chip" onClick={() => jump(id)}>{label}</button>)}
          </nav>
        </div>
        {every && <p className="mixnote">Scores here are against each player’s own position, so 5 is average for all of them. Everything else, like tackles a game or goals, is the plain count, and positions differ in how much of it they do.</p>}

        <section id="ch-explore" className="csec" aria-labelledby="ch-explore-h">
          <h2 id="ch-explore-h" className="sr">Draw your own chart</h2>
          <PeekHere.Provider value="charts-own"><div className="cgrid"><Explore key={by} board={board} live={false} ex={ex} setEx={setEx} selected={selected} onSelect={sel} /></div></PeekHere.Provider>
        </section>

        <section id="ch-sig" className="csec" aria-labelledby="ch-sig-h">
          <h2 id="ch-sig-h" className="csec-h">{by === 'all' ? <>The whole <em>game</em></> : <>About their <em>{L.name.toLowerCase()}</em></>}</h2>
          <div className="cgrid"><Sig board={board} selected={selected} onSelect={sel} /></div>
        </section>

        <section id="ch-order" className="csec" aria-labelledby="ch-order-h">
          <h2 id="ch-order-h" className="csec-h">The <em>order</em></h2>
          <div className="cgrid">
            <ChartPlate id="c-lolli" title="The top of the table" guide={every ? 'Rank everyone by any number.' : 'Rank the position by any number.'} minH={740}>
              {(w) => <Lollipop key={by} w={w} board={board} selected={selected} onSelect={sel} />}
            </ChartPlate>
            <ChartPlate id="c-make" title="What the top 30's scores are made of" guide={`Each part weighted as ${every && by === 'all' ? 'the player’s own position' : 'the score'} weights it. Press a part to line everyone up on it.`} minH={720}>
              {(w) => <MakeUp key={by} w={w} rows={board.slice(0, 30)} selected={selected} onSelect={sel} parts={parts} />}
            </ChartPlate>
          </div>
        </section>

        <section id="ch-where" className="csec" aria-labelledby="ch-where-h">
          <h2 id="ch-where-h" className="csec-h">Where they <em>play</em></h2>
          <div className="cgrid">
            <ChartPlate id="c-where" wide title={`Every ${R.many.slice(0, -1)} on the pitch`} guide="Each dot is a player’s average place over the season, attacking to the right." minH={520}>
              {(w) => <WhereMap w={Math.min(w, 860)} board={board} selected={selected} onSelect={sel} zone={zone} setZone={setZone} />}
            </ChartPlate>
          </div>
        </section>

        <section id="ch-match" className="csec" aria-labelledby="ch-match-h">
          <h2 id="ch-match-h" className="csec-h">Match by <em>match</em></h2>
          <div className="cgrid">
            <ChartPlate id="c-match" wide title={by === 'all' ? 'A season, a match at a time' : `${L.name}, a match at a time`} guide="Each bar is a match, above or below an ordinary one for the position." minH={420}>
              {() => <MatchByMatch board={board} by={by} selected={selected} onSelect={sel} />}
            </ChartPlate>
          </div>
        </section>

        <section id="ch-leagues" className="csec" aria-labelledby="ch-leagues-h">
          <h2 id="ch-leagues-h" className="csec-h">The <em>leagues</em></h2>
          <div className="cgrid">
            <ChartPlate id="c-swarm" title="Every player, by league" guide="Each dot is a player, placed by the score; the tick is the league's median. Press a league to highlight it in every chart." wide minH={420}>
              {(w) => <Beeswarm w={w} board={board} selected={selected} onSelect={sel} league={leagues.find((l) => l === search) ?? null} onLeague={(l) => setSearch(l ?? '')} />}
            </ChartPlate>
            <ChartPlate id="c-flow" title={`How each league's ${R.many} spread`} guide={`Players by their percentile in ${every ? 'their own position' : 'this view'}: the more gold, the more of the league sits near the top.`} wide minH={260}>
              {(w) => <LeagueFlow w={w} board={board} onSelect={sel} />}
            </ChartPlate>
          </div>
        </section>

        {by === 'crea' && (
          <section id="ch-goals" className="csec" aria-labelledby="ch-goals-h">
            <h2 id="ch-goals-h" className="csec-h">The goals behind the <em>goals</em></h2>
            <div className="cgrid">
              <ChartPlate id="c-goals" wide title="Every touch of the move" guide="In order, attacking to the right. Gold is the player chosen. Play it, stop at any touch, and follow anyone in it." minH={520}>
                {() => <GoalMoves out={out} role={role} board={board} selected={selected} onSelect={(k) => { setQuiet(k); onSelect(k); }} onPick={(pid) => { setQuiet(out.byPid.get(pid)?.key ?? null); onPick(pid); }} onProfile={onProfile} />}
              </ChartPlate>
            </div>
          </section>
        )}
        {p && quiet !== p.key && <Sheet label={`${p.name}, player profile`} onClose={() => onSelect(null)}>{renderPanel(p)}</Sheet>}
      </div>
      <Peek out={out} board={board} few={null} by={by} a={null} lead={board[0]} />
    </SpotContext.Provider>
    </PeekHere.Provider>
  );
}
export const scoreOf = say;
