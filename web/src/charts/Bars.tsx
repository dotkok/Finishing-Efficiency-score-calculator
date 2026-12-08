/**
 * The bar charts (Round R2): the ranking lollipop, goals − xG diverging bars,
 * the score's make-up stacked, and the league flow. Bars grow from their
 * baseline in sequence (Full motion only); hover names the row; a click opens
 * the player. Keyboard users reach every player through the leaderboard, so
 * these SVGs are pictures (role="img") with a full description.
 */
import { useMemo, useState } from 'react';
import { scaleLinear, scaleSqrt } from 'd3';
import { WEIGHTS } from '../engine/fes.ts';
import type { Ranked } from '../model.ts';
import { COMPONENTS } from '../model.ts';
import { fmt } from '../ui/primitives.tsx';
import { COMP_FILL, goldRamp, Tip } from './kit.tsx';

const ROW = 22;
const labelWidth = (w: number) => Math.round(Math.min(180, Math.max(104, w * 0.3)));

function Name({ x, y, r, on }: { x: number; y: number; r: Ranked; on: boolean }) {
  return (
    <text className={`rowname${on ? ' on' : ''}`} x={x} y={y} textAnchor="end">
      <tspan className="rk">{r.rank}</tspan>{'  '}{r.name.length > 22 ? `${r.name.slice(0, 21)}…` : r.name}
    </text>
  );
}

/** The top 30 by FES as lollipops; dot size = goals where totals exist. */
export function Lollipop({ w, rows, selected, onSelect }: {
  w: number; rows: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
}) {
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const x = scaleLinear().domain([0, 10]).range([lw + 10, w - 54]);
  const live = rows.some((r) => r.totals);
  const maxG = Math.max(1, ...rows.map((r) => r.totals?.gls ?? 0));
  const s = scaleSqrt().domain([0, maxG]).range([2.5, 8]);
  const [hover, setHover] = useState<number | null>(null);
  const h = hover !== null ? rows[hover] : null;
  return (
    <figure className="bars">
      <svg width={w} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={`The top ${rows.length} by FES: ${rows.slice(0, 5).map((r) => `${r.name} ${fmt.fes(r.fes)}`).join(', ')}, and so on.`}>
        <g className="grid" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} />)}
        </g>
        <g className="axis" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{t}</text>)}
          <text className="title" x={w - 4} y={H - 4} textAnchor="end">FES →</text>
        </g>
        {rows.map((r, i) => {
          const cy = 14 + i * ROW;
          const on = r.key === selected || hover === i;
          return (
            <g key={r.key} className={`brow${r.rank <= 10 ? ' top' : ''}${on ? ' on' : ''}`} style={{ '--k': i } as React.CSSProperties}
              onPointerEnter={() => setHover(i)} onClick={() => onSelect(r.key)}>
              <rect className="hit" x={0} y={cy - ROW / 2} width={w} height={ROW} />
              <Name x={lw} y={cy + 4} r={r} on={on} />
              <rect className="stem grow" x={x(0)} y={cy - 0.75} width={Math.max(0, x(r.fes) - x(0))} height={1.5} />
              <circle className="head bloom" cx={x(r.fes)} cy={cy} r={live ? s(r.totals?.gls ?? 0) : 4.5} />
              <text className="val" x={w - 2} y={cy + 4} textAnchor="end">{fmt.fes(r.fes)}</text>
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <Tip x={x(h.fes)} y={14 + hover * ROW} w={w}>
          <p className="tip-name">{h.name}</p>
          <p className="tip-sub">{h.squad} · {h.league}</p>
          <p className="tip-nums num">#{h.rank} · FES {fmt.fes(h.fes)}{h.totals && ` · ${h.totals.gls} goals`}</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-top" />Top 10</span>
        {live ? <span><i className="k-pt" />Dot size = goals</span> : <span><i className="k-pt" />Others in the top 30</span>}
      </figcaption>
    </figure>
  );
}

/** Goals − xG for the top 40 by FES, in FES order: who is beating their chances, and who isn't. */
export function Diverging({ w, rows, selected, onSelect }: {
  w: number; rows: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
}) {
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const M = Math.max(1, ...rows.map((r) => Math.abs(r.totals?.gMinusXg ?? 0)));
  const x = scaleLinear().domain([-M, M]).nice().range([lw + 14, w - 44]);
  const [hover, setHover] = useState<number | null>(null);
  const h = hover !== null ? rows[hover] : null;
  const ticks = x.ticks(w < 520 ? 4 : 6);
  const over = rows.filter((r) => (r.totals?.gMinusXg ?? 0) > 0).length;
  return (
    <figure className="bars">
      <svg width={w} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={`Goals minus expected goals for the top ${rows.length} by FES: ${over} scored more than their chances were worth, ${rows.length - over} fewer.`}>
        <g className="grid" aria-hidden="true">
          {ticks.map((t: number) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} className={t === 0 ? 'zero' : undefined} />)}
        </g>
        <g className="axis" aria-hidden="true">
          {ticks.map((t: number) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{t > 0 ? `+${t}` : t}</text>)}
          <text className="title" x={w - 4} y={H - 4} textAnchor="end">goals − xG</text>
        </g>
        {rows.map((r, i) => {
          const v = r.totals?.gMinusXg ?? 0;
          const cy = 14 + i * ROW;
          const on = r.key === selected || hover === i;
          const x0 = x(0);
          const x1 = x(v);
          return (
            <g key={r.key} className={`brow${on ? ' on' : ''}`} style={{ '--k': i } as React.CSSProperties}
              onPointerEnter={() => setHover(i)} onClick={() => onSelect(r.key)}>
              <rect className="hit" x={0} y={cy - ROW / 2} width={w} height={ROW} />
              <Name x={lw} y={cy + 4} r={r} on={on} />
              <rect className={`dbar ${v >= 0 ? 'pos grow' : 'neg grow-r'}`} x={Math.min(x0, x1)} y={cy - 5}
                width={Math.max(1, Math.abs(x1 - x0))} height={10} rx={2} />
              <text className="val" x={v >= 0 ? x1 + 5 : x1 - 5} y={cy + 4} textAnchor={v >= 0 ? 'start' : 'end'}>{fmt.signed(v)}</text>
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <Tip x={x(h.totals?.gMinusXg ?? 0)} y={14 + hover * ROW} w={w}>
          <p className="tip-name">{h.name}</p>
          <p className="tip-sub">{h.squad} · {h.league}</p>
          <p className="tip-nums num">{h.totals?.gls} goals from {fmt.xg(h.totals?.xg ?? NaN)} xG · #{h.rank} by FES</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-top" />Scored more than the chances were worth</span>
        <span><i className="k-neg" />Scored fewer</span>
      </figcaption>
    </figure>
  );
}

/** The top 30's scores, split into their weighted parts (WGP · SSQ · CE · BCC). */
export function MakeUp({ w, rows, selected, onSelect }: {
  w: number; rows: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
}) {
  const lw = labelWidth(w);
  const H = rows.length * ROW + 48;
  const sums = rows.map((r) => COMPONENTS.reduce((t, c) => t + (Number.isFinite(r.comps[c.k]) ? r.comps[c.k] * WEIGHTS[c.k] : 0), 0));
  const x = scaleLinear().domain([0, Math.max(0.4, ...sums)]).nice().range([lw + 10, w - 44]);
  const [hover, setHover] = useState<number | null>(null);
  const h = hover !== null ? rows[hover] : null;
  return (
    <figure className="bars">
      <figcaption className="chart-key above">
        {COMPONENTS.map((c) => <span key={c.k}><i style={{ background: COMP_FILL[c.k] }} />{c.short} ×{WEIGHTS[c.k]}</span>)}
      </figcaption>
      <svg width={w} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={`The top ${rows.length} by FES, each score split into its four weighted parts.`}>
        <g className="grid" aria-hidden="true">
          {x.ticks(5).map((t: number) => <line key={t} x1={x(t)} x2={x(t)} y1={6} y2={H - 40} />)}
        </g>
        <g className="axis" aria-hidden="true">
          {x.ticks(5).map((t: number) => <text key={t} x={x(t)} y={H - 22} textAnchor="middle">{t.toFixed(1)}</text>)}
          <text className="title" x={w - 4} y={H - 4} textAnchor="end">weighted sum →</text>
        </g>
        {rows.map((r, i) => {
          const cy = 14 + i * ROW;
          const on = r.key === selected || hover === i;
          let at = x(0);
          return (
            <g key={r.key} className={`brow${on ? ' on' : ''}`} style={{ '--k': i } as React.CSSProperties}
              onPointerEnter={() => setHover(i)} onClick={() => onSelect(r.key)}>
              <rect className="hit" x={0} y={cy - ROW / 2} width={w} height={ROW} />
              <Name x={lw} y={cy + 4} r={r} on={on} />
              <g className="grow">
                {COMPONENTS.map((c) => {
                  const v = Number.isFinite(r.comps[c.k]) ? r.comps[c.k] * WEIGHTS[c.k] : 0;
                  const wd = x(v) - x(0);
                  const seg = <rect key={c.k} x={at} y={cy - 6} width={Math.max(0, wd - 2)} height={12} rx={1.5} style={{ fill: COMP_FILL[c.k] }} />;
                  at += wd;
                  return seg;
                })}
              </g>
              <text className="val" x={w - 2} y={cy + 4} textAnchor="end">{fmt.fes(r.fes)}</text>
            </g>
          );
        })}
      </svg>
      {h && hover !== null && (
        <Tip x={x(sums[hover])} y={14 + hover * ROW} w={w}>
          <p className="tip-name">{h.name} · FES {fmt.fes(h.fes)}</p>
          {COMPONENTS.map((c) => (
            <p key={c.k} className="tip-nums num">{c.short}: {fmt.comp(h.comps[c.k])} × {WEIGHTS[c.k]} = {(h.comps[c.k] * WEIGHTS[c.k]).toFixed(3)}</p>
          ))}
        </Tip>
      )}
      <p className="hint">The value at the end is FES: the weighted sum, rescaled so this view runs 0–10.</p>
    </figure>
  );
}

const TIERS = [
  { id: 'elite', name: 'Elite', min: 90, t: 1 },
  { id: 'above', name: 'Above average', min: 75, t: 0.62 },
  { id: 'avg', name: 'Average', min: 50, t: 0.34 },
  { id: 'below', name: 'Below average', min: 0, t: 0.1 },
] as const;

/** Each league's players by tier of the view's percentile. */
export function LeagueFlow({ w, board }: { w: number; board: readonly Ranked[] }) {
  const data = useMemo(() => {
    const leagues = [...new Set(board.map((r) => r.league))].sort();
    const rows = leagues.length > 1 ? [...leagues, 'All'] : leagues;
    return rows.map((lg) => {
      const ps = lg === 'All' ? board : board.filter((r) => r.league === lg);
      const tiers = TIERS.map((t, i) => {
        const hi = i ? TIERS[i - 1].min : 101;
        const inT = ps.filter((r) => r.pct >= t.min && r.pct < hi).sort((a, b) => b.fes - a.fes);
        return { ...t, n: inT.length, names: inT.slice(0, 5).map((r) => r.name) };
      });
      return { lg, n: ps.length, tiers };
    });
  }, [board]);
  const lw = Math.min(150, Math.max(96, w * 0.24));
  const RH = 34;
  const H = data.length * (RH + 10) + 8;
  const x = scaleLinear().domain([0, 1]).range([lw + 8, w - 4]);
  const [hover, setHover] = useState<{ i: number; j: number } | null>(null);
  const ht = hover ? data[hover.i] : null;
  return (
    <figure className="bars flow">
      <figcaption className="chart-key above">
        {TIERS.map((t) => <span key={t.id}><i style={{ background: goldRamp(t.t) }} />{t.name}{t.min ? ` (≥ ${t.min}th pctl)` : ''}</span>)}
      </figcaption>
      <svg width={w} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={data.map((d) => `${d.lg}: ${d.tiers.map((t) => `${t.n} ${t.name.toLowerCase()}`).join(', ')}`).join('. ')}>
        {data.map((d, i) => {
          const y0 = 4 + i * (RH + 10);
          let at = 0;
          return (
            <g key={d.lg} className={d.lg === 'All' ? 'flow-all' : undefined}>
              <text className="rowname" x={lw} y={y0 + RH / 2 - 1} textAnchor="end">{d.lg}</text>
              <text className="rowsub" x={lw} y={y0 + RH / 2 + 13} textAnchor="end">{d.n} players</text>
              <g className="grow" style={{ '--k': i } as React.CSSProperties}>
                {d.tiers.map((t, j) => {
                  const share = d.n ? t.n / d.n : 0;
                  const x0 = x(at);
                  const wd = x(at + share) - x0;
                  at += share;
                  if (wd <= 0) return null;
                  return (
                    <g key={t.id} onPointerEnter={() => setHover({ i, j })}>
                      <rect x={x0} y={y0} width={Math.max(0.5, wd - 2)} height={RH} rx={2} style={{ fill: goldRamp(t.t) }}
                        className={hover && (hover.i !== i || hover.j !== j) ? 'dim' : undefined} />
                      {wd > 30 && <text className={`seg${t.t > 0.5 ? ' inv' : ''}`} x={x0 + wd / 2 - 1} y={y0 + RH / 2 + 4} textAnchor="middle">{t.n}</text>}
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
          {ht.tiers[hover.j].names.length > 0 && <p className="tip-sub">{ht.tiers[hover.j].names.join(', ')}</p>}
        </Tip>
      )}
    </figure>
  );
}
