/**
 * The bar charts (Round R2): the ranking, goals − xG diverging bars, the
 * score's make-up stacked, and the league flow. Bars grow from their
 * baseline in sequence (Full motion only); a click opens the player.
 *
 * 2026-12-09, made to be handled: rank by any measure, re-order by the
 * biggest gaps, line the make-up up on one part, open a tier of a league as
 * a list. Rows keep their key, so a new order glides them there. Pointing at
 * a row lights that player in every other chart; the arrow keys walk the
 * rows and Enter opens one.
 */
import { useMemo, useState } from 'react';
import { scaleLinear, scaleSqrt } from 'd3';
import { WEIGHTS } from '../engine/fes.ts';
import type { Ranked } from '../model.ts';
import { COMPONENTS, leaguesOf, placeOf, unitOf } from '../model.ts';
import { fmt, say, sayName, Segmented, topTen } from '../ui/primitives.tsx';
import { useMeasures } from './lens.ts';
import { ChartBar, goldRamp, Tip } from './kit.tsx';
import { setHot, spotClass, useHot, useSpot } from './link.ts';
import { domainOf } from './measures.ts';

const ROW = 22;
const labelWidth = (w: number) => Math.round(Math.min(180, Math.max(104, w * 0.3)));
const at = (i: number) => ({ '--k': i, transform: `translate(0px, ${14 + i * ROW}px)` } as React.CSSProperties);

function Name({ x, n, r, on }: { x: number; n: number | string; r: Ranked; on: boolean }) {
  return (
    <text className={`rowname${on ? ' on' : ''}`} x={x} y={4} textAnchor="end">
      <tspan className="rk">{n}</tspan>{'  '}{r.name.length > 22 ? `${r.name.slice(0, 21)}…` : r.name}
    </text>
  );
}

/** What a chart of rows shares: the pointed row, the linked player, the keys. */
function useRows(rows: readonly Ranked[], onSelect: (k: string) => void) {
  const hot = useHot();
  const spot = useSpot();
  const [key, setKey] = useState<string | null>(null);
  const i = key === null ? -1 : rows.findIndex((r) => r.key === key);
  const point = (k: string | null) => {
    setKey(k);
    setHot(k);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const to: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i < 0 ? 0 : i - 1, Home: 0, End: rows.length - 1 };
    if (e.key in to) {
      e.preventDefault();
      point(rows[Math.max(0, Math.min(rows.length - 1, to[e.key]))]?.key ?? null);
    } else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) {
      e.preventDefault();
      onSelect(rows[i].key);
    } else if (e.key === 'Escape') point(null);
  };
  return {
    i, h: i >= 0 ? rows[i] : null, point,
    cls: (r: Ranked, selected: string | null) => `${r.key === selected || r.key === hot ? ' on' : ''}${spotClass(spot, r.key)}`,
    on: (r: Ranked, selected: string | null) => r.key === selected || r.key === hot,
    svg: { role: 'application', tabIndex: 0, onKeyDown, onPointerLeave: () => point(null), onBlur: () => point(null) },
  };
}

/** A ranking on any measure, as lollipops; dot size = goals where totals exist. */
export function Lollipop({ w, board, selected, onSelect }: {
  w: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
}) {
  const live = board.some((r) => r.totals);
  const { L, all, pick } = useMeasures(live);
  const [mid, setMid] = useState(L ? `s-${L.id}` : 'fes');
  const [count, setCount] = useState('30');
  const m = pick(mid, L ? `s-${L.id}` : 'fes');
  const rows = useMemo(() => [...board].filter((r) => Number.isFinite(m.get(r)))
    .sort((a, b) => m.get(b) - m.get(a) || a.rank - b.rank).slice(0, Number(count)), [board, m, count]);
  const R = useRows(rows, onSelect);
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const x = scaleLinear().domain(domainOf(m, rows)).range([lw + 10, w - 60]);
  const ticks = x.ticks(w < 460 ? 4 : 6);
  const zero = x(Math.max(0, x.domain()[0]));
  const maxG = Math.max(1, ...rows.map((r) => r.totals?.gls ?? 0));
  const s = scaleSqrt().domain([0, maxG]).range([2.5, 8]);
  return (
    <figure className="bars">
      <ChartBar>
        <label className="mpick" htmlFor="lolli-m">
          <span className="f-label">Rank by</span>
          <select id="lolli-m" className="input" value={m.id} onChange={(e) => setMid(e.target.value)}>
            {L ? L.groups.map((g) => <optgroup key={g.name} label={g.name}>{g.ms.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}</optgroup>)
              : all.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
          </select>
        </label>
        <Segmented label="How many" value={count} onChange={setCount}
          options={['15', '30', '50'].map((v) => ({ value: v, label: `Top ${v}` }))} />
      </ChartBar>
      <div className="plot">
        <svg width={w} height={H} {...R.svg}
          aria-label={`The top ${rows.length} by ${m.label}: ${rows.slice(0, 5).map((r) => `${r.name} ${m.f(m.get(r))}`).join(', ')}, and so on. Arrow keys move down the list; Enter opens a player.`}>
          <g className="grid" aria-hidden="true">
            {ticks.map((t: number) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} />)}
          </g>
          <g className="axis" aria-hidden="true">
            {ticks.map((t: number) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{m.ax(t)}</text>)}
            <text className="title" x={w - 4} y={H - 4} textAnchor="end">{m.short} →</text>
          </g>
          {rows.map((r, i) => {
            const v = m.get(r);
            const x1 = x(v);
            return (
              <g key={r.key} className={`brow${r.rank <= 10 ? ' top' : ''}${R.cls(r, selected)}`} style={at(i)}
                onPointerEnter={() => R.point(r.key)} onClick={() => onSelect(r.key)}>
                <rect className="hit" x={0} y={-ROW / 2} width={w} height={ROW} />
                <Name x={lw} n={i + 1} r={r} on={R.on(r, selected)} />
                <rect className="stem grow" x={Math.min(zero, x1)} y={-0.75} width={Math.abs(x1 - zero)} height={1.5} />
                <circle className="head bloom" cx={x1} cy={0} r={live ? s(r.totals?.gls ?? 0) : 4.5} />
                <text className="val" x={w - 2} y={4} textAnchor="end">{m.f(v)}</text>
              </g>
            );
          })}
        </svg>
        {R.h && (
          <Tip x={x(m.get(R.h))} y={14 + R.i * ROW} w={w}>
            <p className="tip-name">{R.h.name}</p>
            <p className="tip-sub">{R.h.squad} · {R.h.league}</p>
            <p className="tip-nums num">#{placeOf(R.h)} by {sayName(R.h)} · {say(R.h)}{R.h.totals && ` · ${R.h.totals.gls} goals`}</p>
          </Tip>
        )}
      </div>
      <figcaption className="chart-key">
        <span><i className="k-top" />{topTen(board)} by {board[0] ? sayName(board[0]) : 'FES'}</span>
        <span><i className="k-pt" />{live ? 'Others · dot size = goals' : 'Others'}</span>
      </figcaption>
    </figure>
  );
}

/** Goals − xG: the best finishers in FES order, or whoever is furthest from their chances. */
export interface GapWords { get: (r: Ranked) => number; axis: string; over: string; under: string; say: (r: Ranked) => string; first?: 'fes' | 'over' | 'gaps' }
export function Diverging({ w, board, selected, onSelect, gapOf }: {
  w: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void; gapOf?: GapWords;
}) {
  const [order, setOrder] = useState<'fes' | 'over' | 'gaps'>(gapOf?.first ?? 'fes');
  const gap = (r: Ranked) => (gapOf ? gapOf.get(r) || 0 : r.totals?.gMinusXg ?? 0);
  const sn = board[0] ? sayName(board[0]) : 'FES';
  const rows = useMemo(() => {
    const byRank = board[0]?.mix ? [...board] : [...board].sort((a, b) => a.rank - b.rank);
    if (order === 'fes') return byRank.slice(0, 40);
    if (order === 'over') return byRank.slice(0, 40).sort((a, b) => gap(b) - gap(a));
    const all = [...board].sort((a, b) => gap(b) - gap(a));
    return all.length <= 40 ? all : [...all.slice(0, 20), ...all.slice(-20)];
  }, [board, order]);
  const R = useRows(rows, onSelect);
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const top = Math.max(1, ...rows.map((r) => Math.abs(gap(r))));
  const x = scaleLinear().domain([-top, top]).nice().range([lw + 14, w - 44]);
  const ticks = x.ticks(w < 520 ? 4 : 6);
  const over = rows.filter((r) => gap(r) > 0).length;
  return (
    <figure className="bars">
      <ChartBar>
        <Segmented label="Order" value={order} onChange={setOrder}
          options={[{ value: 'fes', label: `Top 40, by ${sn}` }, { value: 'over', label: 'Top 40, by gap' }, { value: 'gaps', label: '20 furthest over and under' }]} />
      </ChartBar>
      <div className="plot">
        <svg width={w} height={H} {...R.svg}
          aria-label={`${gapOf?.axis ?? 'Goals minus expected goals'} for ${rows.length} players: ${over} above nothing, ${rows.length - over} below. Arrow keys move down the list; Enter opens a player.`}>
          <g className="grid" aria-hidden="true">
            {ticks.map((t: number) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} className={t === 0 ? 'zero' : undefined} />)}
          </g>
          <g className="axis" aria-hidden="true">
            {ticks.map((t: number) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{t > 0 ? `+${t}` : t}</text>)}
            <text className="title" x={w - 4} y={H - 4} textAnchor="end">{gapOf?.axis ?? 'goals − xG'}</text>
          </g>
          {rows.map((r, i) => {
            const v = gap(r);
            const x0 = x(0);
            const x1 = x(v);
            return (
              <g key={r.key} className={`brow${R.cls(r, selected)}`} style={at(i)}
                onPointerEnter={() => R.point(r.key)} onClick={() => onSelect(r.key)}>
                <rect className="hit" x={0} y={-ROW / 2} width={w} height={ROW} />
                <Name x={lw} n={placeOf(r)} r={r} on={R.on(r, selected)} />
                <rect className={`dbar ${v >= 0 ? 'pos grow' : 'neg grow-r'}`} x={Math.min(x0, x1)} y={-5}
                  width={Math.max(1, Math.abs(x1 - x0))} height={10} rx={2} />
                <text className="val" x={v >= 0 ? x1 + 5 : x1 - 5} y={4} textAnchor={v >= 0 ? 'start' : 'end'}>{fmt.signed(v)}</text>
              </g>
            );
          })}
        </svg>
        {R.h && (
          <Tip x={x(gap(R.h))} y={14 + R.i * ROW} w={w}>
            <p className="tip-name">{R.h.name}</p>
            <p className="tip-sub">{R.h.squad} · {R.h.league}</p>
            <p className="tip-nums num">{gapOf ? gapOf.say(R.h) : `${R.h.totals?.gls} goals from ${fmt.xg(R.h.totals?.xg ?? NaN)} xG`} · #{placeOf(R.h)} by {sn}</p>
          </Tip>
        )}
      </div>
      <figcaption className="chart-key">
        <span><i className="k-top" />{gapOf?.over ?? 'Scored more than the chances were worth'}</span>
        <span><i className="k-neg" />{gapOf?.under ?? 'Scored fewer'}</span>
      </figcaption>
    </figure>
  );
}

/** The top 30's scores, split into their weighted parts (WGP · SSQ · CE · BCC). */
export interface Part { k: string; short: string; name: string; w: number; get: (r: Ranked) => number; /** Where the weight is the player’s own position’s, and not one for everybody. */ wt?: (r: Ranked) => number }
const FES_PARTS: Part[] = COMPONENTS.map((c) => ({ k: c.k, short: c.short, name: c.name, w: WEIGHTS[c.k], get: (r) => r.comps[c.k] }));
const FILLS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'color-mix(in srgb, var(--ink) 34%, var(--paper-2))'];
export function MakeUp({ w, rows: all, selected, onSelect, parts: COMPONENTS = FES_PARTS }: {
  w: number; rows: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void; parts?: Part[];
}) {
  const byK = new Map(COMPONENTS.map((c) => [c.k, c]));
  const fill = new Map(COMPONENTS.map((c, i) => [c.k, FILLS[i % FILLS.length]]));
  const own = all[0] ? sayName(all[0]) : 'FES';
  // one part brought to the baseline and ranked on its own
  const [lead, setLead] = useState<string | null>(null);
  const part = (r: Ranked, k: string) => {
    const c = byK.get(k);
    const v = c ? c.get(r) : NaN;
    return c && Number.isFinite(v) ? v * (c.wt ? c.wt(r) : c.w) : 0;
  };
  const rows = useMemo(() => (lead ? [...all].sort((a, b) => part(b, lead) - part(a, lead)) : all), [all, lead]);
  const order = lead ? [...COMPONENTS.filter((c) => c.k === lead), ...COMPONENTS.filter((c) => c.k !== lead)] : COMPONENTS;
  const R = useRows(rows, onSelect);
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const sum = (r: Ranked) => COMPONENTS.reduce((t, c) => t + part(r, c.k), 0);
  const x = scaleLinear().domain([0, Math.max(0.4, ...rows.map(sum))]).nice().range([lw + 10, w - 44]);
  return (
    <figure className="bars">
      <div className="chart-key above keys" role="group" aria-label="Rank by one part of the score">
        {COMPONENTS.map((c) => (
          <button key={c.k} type="button" aria-pressed={lead === c.k} onClick={() => setLead(lead === c.k ? null : c.k)}>
            <i style={{ background: fill.get(c.k) }} />{c.short}{!c.wt && ` ×${c.w}`}
          </button>
        ))}
        {lead && <button type="button" className="clear" onClick={() => setLead(null)}>Back to {own} order</button>}
      </div>
      <div className="plot">
        <svg width={w} height={H} {...R.svg}
          aria-label={`The top ${rows.length} by ${own}, each score split into its weighted parts. Arrow keys move down the list; Enter opens a player.`}>
          <g className="grid" aria-hidden="true">
            {x.ticks(5).map((t: number) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} />)}
          </g>
          <g className="axis" aria-hidden="true">
            {x.ticks(5).map((t: number) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{t.toFixed(1)}</text>)}
            <text className="title" x={w - 4} y={H - 4} textAnchor="end">weighted sum →</text>
          </g>
          {rows.map((r, i) => {
            let from = x(0);
            return (
              <g key={r.key} className={`brow${R.cls(r, selected)}`} style={at(i)}
                onPointerEnter={() => R.point(r.key)} onClick={() => onSelect(r.key)}>
                <rect className="hit" x={0} y={-ROW / 2} width={w} height={ROW} />
                <Name x={lw} n={placeOf(r)} r={r} on={R.on(r, selected)} />
                <g className="grow">
                  {order.map((c) => {
                    const wd = x(part(r, c.k)) - x(0);
                    const seg = <rect key={c.k} className={`mseg${lead && lead !== c.k ? ' dim' : ''}`} x={from} y={-6} width={Math.max(0, wd - 2)} height={12} rx={1.5} style={{ fill: fill.get(c.k) }} />;
                    from += wd;
                    return seg;
                  })}
                </g>
                <text className="val" x={w - 2} y={4} textAnchor="end">{lead ? part(r, lead).toFixed(3) : say(r)}</text>
              </g>
            );
          })}
        </svg>
        {R.h && (
          <Tip x={x(sum(R.h))} y={14 + R.i * ROW} w={w}>
            <p className="tip-name">{R.h.name} · {own} {say(R.h)}</p>
            {COMPONENTS.map((c) => (
              <p key={c.k} className="tip-nums num">{c.short}: {fmt.comp(c.get(R.h!))} × {c.wt ? c.wt(R.h!).toFixed(2) : c.w} = {part(R.h!, c.k).toFixed(3)}</p>
            ))}
          </Tip>
        )}
      </div>
      <p className="hint">{lead
        ? `The top 30 by ${own}, re-ranked by what ${COMPONENTS.find((c) => c.k === lead)!.name.toLowerCase()} adds to each score.`
        : own === 'FES' ? 'The value at the end is FES: the weighted sum, rescaled so this view runs 0–10. Press a part to rank by it.' : 'The value at the end is the score, where 5 is the position’s average. Press a part to rank by it.'}</p>
    </figure>
  );
}

const TIERS = [
  { id: 'elite', name: 'Elite', min: 90, t: 1 },
  { id: 'above', name: 'Above average', min: 75, t: 0.62 },
  { id: 'avg', name: 'Average', min: 50, t: 0.34 },
  { id: 'below', name: 'Below average', min: 0, t: 0.1 },
] as const;
const LIST = 24;

/** Each league's players by tier of the view's percentile; a tier opens as a list. */
export function LeagueFlow({ w, board, onSelect }: { w: number; board: readonly Ranked[]; onSelect: (k: string) => void }) {
  const data = useMemo(() => {
    const leagues = leaguesOf(board.map((r) => r.league));
    const rows = leagues.length > 1 ? [...leagues, 'All'] : leagues;
    return rows.map((lg) => {
      const ps = lg === 'All' ? board : board.filter((r) => r.league === lg);
      const tiers = TIERS.map((t, i) => {
        const hi = i ? TIERS[i - 1].min : 101;
        const inT = ps.filter((r) => r.pct >= t.min && r.pct < hi).sort((a, b) => b.fes - a.fes);
        return { ...t, n: inT.length, players: inT };
      });
      return { lg, n: ps.length, tiers };
    });
  }, [board]);
  const unit = unitOf(data.map((d) => d.lg));
  const lw = Math.min(150, Math.max(96, w * 0.24));
  const RH = 34;
  const H = data.length * (RH + 10) + 8;
  const x = scaleLinear().domain([0, 1]).range([lw + 8, w - 4]);
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null);
  const [open, setOpen] = useState<{ lg: string; id: string } | null>(null);
  const ht = hover ? data[hover.i] : null;
  const od = open ? data.find((d) => d.lg === open.lg) : null;
  const ot = od?.tiers.find((t) => t.id === open?.id) ?? null;
  const [all, setAll] = useState(false);
  const pick = (lg: string, id: string) => {
    setAll(false);
    setOpen((o) => (o && o.lg === lg && o.id === id ? null : { lg, id }));
  };
  return (
    <figure className="bars flow">
      <figcaption className="chart-key above">
        {TIERS.map((t) => <span key={t.id}><i style={{ background: goldRamp(t.t) }} />{t.name}{t.min ? ` (≥ ${t.min}th pctl)` : ''}</span>)}
      </figcaption>
      <div className="plot">
        <svg width={w} height={H} role="group" onPointerLeave={() => setHover(null)} aria-label={`Players by tier, ${unit} by ${unit}`}>
          {data.map((d, i) => {
            const y0 = 4 + i * (RH + 10);
            let from = 0;
            return (
              <g key={d.lg} className={d.lg === 'All' ? 'flow-all' : undefined}>
                <text className="rowname" x={lw} y={y0 + RH / 2 - 1} textAnchor="end">{d.lg}</text>
                <text className="rowsub" x={lw} y={y0 + RH / 2 + 13} textAnchor="end">{d.n} players</text>
                <g className="grow" style={{ '--k': i } as React.CSSProperties}>
                  {d.tiers.map((t, j) => {
                    const share = d.n ? t.n / d.n : 0;
                    const x0 = x(from);
                    const wd = x(from + share) - x0;
                    from += share;
                    if (wd <= 0) return null;
                    const isOpen = open?.lg === d.lg && open.id === t.id;
                    return (
                      <g key={t.id} role="button" tabIndex={0} aria-pressed={isOpen} className="flow-seg"
                        aria-label={`${d.lg}, ${t.name.toLowerCase()}: ${t.n} of ${d.n} players. List them.`}
                        onPointerEnter={() => setHover({ i, j })} onClick={() => pick(d.lg, t.id)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d.lg, t.id); } }}>
                        <rect x={x0} y={y0} width={Math.max(0.5, wd - 2)} height={RH} rx={2} style={{ fill: goldRamp(t.t) }}
                          className={`${isOpen ? 'picked' : ''}${hover && (hover.i !== i || hover.j !== j) ? ' dim' : ''}`.trim() || undefined} />
                        {wd > 30 && <text className="seg" x={x0 + wd / 2 - 1} y={y0 + RH / 2 + 4} textAnchor="middle">{t.n}</text>}
                      </g>
                    );
                  })}
                </g>
              </g>
            );
          })}
        </svg>
        {ht && hover && (
          <Tip x={x(ht.tiers.slice(0, hover.j).reduce((a, t) => a + t.n / ht.n, 0))} y={4 + hover.i * (RH + 10) + 60} w={w}>
            <p className="tip-name">{ht.lg} · {ht.tiers[hover.j].name}</p>
            <p className="tip-nums num">{ht.tiers[hover.j].n} of {ht.n} ({fmt.rate(ht.tiers[hover.j].n / Math.max(1, ht.n))})</p>
            <p className="tip-sub">{ht.tiers[hover.j].players.slice(0, 5).map((r) => r.name).join(', ')}</p>
          </Tip>
        )}
      </div>
      {od && ot ? (
        <div className="flow-list">
          <p className="kicker">{od.lg === 'All' ? `All ${unit}s` : od.lg} · {ot.name} · {ot.n}</p>
          <div className="namechips">
            {(all ? ot.players : ot.players.slice(0, LIST)).map((r) => (
              <button key={r.key} type="button" className="chip" onClick={() => onSelect(r.key)}
                onPointerEnter={() => setHot(r.key)} onPointerLeave={() => setHot(null)}>{r.name} <span className="num">{say(r)}</span></button>
            ))}
            {!all && ot.players.length > LIST && <button type="button" className="pill" onClick={() => setAll(true)}>All {ot.n}</button>}
          </div>
        </div>
      ) : <p className="hint">Press any block to see who is in it.</p>}
    </figure>
  );
}
