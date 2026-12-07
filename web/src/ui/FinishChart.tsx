/**
 * The finishing chart (Round R): replaces the "sky".
 * ==================================================
 * 2025/26: goals against xG, with the line where goals = xG. A point above
 *   the line scored more than its chances were worth. Size = shots.
 * 2015/16 (no totals may be published): conversion (CE) against goal
 *   overperformance (WGP), both 0-1 components.
 * Restraint (dataviz): every point is ink; the top 10 by FES are gold; the
 * selected player is ringed and named. League is in the tooltip and the
 * table, not in colour, so the chart never turns into confetti.
 * Points are keyed, so a filter change moves them (CSS cx/cy transition,
 * off under the Lighter and Still motion tiers).
 */
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { Delaunay, extent, max, scaleLinear, scaleSqrt } from 'd3';
import type { Ranked } from '../model.ts';
import { fmt } from './primitives.tsx';

type Pt = { r: Ranked; x: number; y: number; s: number };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  // 0 until measured: the points render once, at the real width, in a
  // transition (a measurement inside the commit forced a synchronous second
  // render of every point: one 341 ms block in a Lighthouse trace)
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => {
      const next = Math.round(e.contentRect.width);
      startTransition(() => setW(next));
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function FinishChart({ board, selected, onSelect, height }: {
  board: readonly Ranked[];
  selected: string | null;
  onSelect: (key: string) => void;
  height?: number;
}) {
  const [wrap, w] = useWidth<HTMLDivElement>();
  const H = height ?? Math.max(280, Math.min(460, Math.round((w || 480) * 0.72)));
  const m = { t: 16, r: 16, b: 40, l: 40 };
  const live = board.some((r) => r.totals);
  const [hover, setHover] = useState<Pt | null>(null);

  const { pts, x, y } = useMemo(() => {
    const getX = (r: Ranked) => (live ? r.totals!.xg : r.comps.CE);
    const getY = (r: Ranked) => (live ? r.totals!.gls : r.comps.WGP);
    const xmax = live ? Math.max(1, (max(board, (r: Ranked) => Math.max(getX(r), getY(r))) as number) ?? 1) : 1;
    const x = scaleLinear().domain([0, xmax]).nice().range([m.l, w - m.r]);
    const ylim = live ? x.domain()[1] : 1;
    const y = scaleLinear().domain([0, ylim]).range([H - m.b, m.t]);
    const sh = live ? (extent(board, (r: Ranked) => r.totals!.sh) as [number, number]) : [0, 1];
    const s = scaleSqrt().domain([0, Math.max(1, sh[1] ?? 1)]).range([2, Math.max(5, Math.min(9, w / 70))]);
    const pts: Pt[] = board
      .filter((r) => Number.isFinite(getX(r)) && Number.isFinite(getY(r)))
      .map((r) => ({ r, x: x(getX(r)), y: y(getY(r)), s: live ? s(r.totals!.sh) : 3.2 }));
    return { pts, x, y };
  }, [board, w, H, live]); // eslint-disable-line react-hooks/exhaustive-deps

  const delaunay = useMemo(() => Delaunay.from(pts, (p: Pt) => p.x, (p: Pt) => p.y), [pts]);
  const pick = (e: React.PointerEvent | React.MouseEvent): Pt | null => {
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - b.left;
    const py = e.clientY - b.top;
    const i = delaunay.find(px, py);
    const p = pts[i];
    return p && (p.x - px) ** 2 + (p.y - py) ** 2 < 24 * 24 ? p : null;
  };

  // labels: the top 5 and the selected one, skipping any that would collide
  const labels = useMemo(() => {
    const want = pts.filter((p) => p.r.rank <= 5 || p.r.key === selected)
      .sort((a, b) => (a.r.key === selected ? -1 : b.r.key === selected ? 1 : a.r.rank - b.r.rank));
    const placed: { x: number; y: number; p: Pt; left: boolean }[] = [];
    for (const p of want) {
      const left = p.x > w - 140;
      const lx = left ? p.x - p.s - 6 : p.x + p.s + 6;
      if (placed.some((q) => Math.abs(q.y - p.y) < 15 && Math.abs(q.x - lx) < 120)) continue;
      placed.push({ x: lx, y: p.y, p, left });
    }
    return placed;
  }, [pts, selected, w]);

  const xt = x.ticks(w < 480 ? 4 : 6);
  const yt = y.ticks(5);
  const sel = pts.find((p) => p.r.key === selected);
  const label = live
    ? `Goals against expected goals for ${pts.length} players. Points above the dashed line scored more than their chances were worth.`
    : `Conversion against goal overperformance, both scaled 0 to 1, for ${pts.length} players.`;

  return (
    <figure className="fchart" ref={wrap}>
      <svg width={w || '100%'} height={H} role="img" aria-label={label}
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const p = pick(e); if (p) onSelect(p.r.key); }}>
        <g className="grid" aria-hidden="true">
          {yt.map((t: number) => <line key={`y${t}`} x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} />)}
        </g>
        {live && (
          <line className="parity" x1={x(0)} y1={y(0)} x2={x(x.domain()[1])} y2={y(x.domain()[1])} aria-hidden="true" />
        )}
        <g className="axis" aria-hidden="true">
          {xt.map((t: number) => <text key={`x${t}`} x={x(t)} y={H - m.b + 18} textAnchor="middle">{t}</text>)}
          {yt.map((t: number) => <text key={`yl${t}`} x={m.l - 8} y={y(t) + 4} textAnchor="end">{live ? t : t.toFixed(1)}</text>)}
          <text className="title" x={w - m.r} y={H - 6} textAnchor="end">{live ? 'xG →' : 'Conversion (CE) →'}</text>
          <text className="title" x={m.l} y={m.t - 4}>{live ? '↑ Goals' : '↑ Goal overperformance (WGP)'}</text>
        </g>
        <g className="pts">
          {w > 0 && pts.map((p) => (
            <circle key={p.r.key} r={p.s} cx={p.x} cy={p.y} className={p.r.rank <= 10 ? 'top' : undefined} />
          ))}
        </g>
        {sel && <circle className="ring" r={sel.s + 5} cx={sel.x} cy={sel.y} />}
        {hover && hover !== sel && <circle className="hover" r={hover.s + 4} cx={hover.x} cy={hover.y} />}
        <g className="labels" aria-hidden="true">
          {labels.map(({ x: lx, y: ly, p, left }) => (
            <text key={p.r.key} x={lx} y={ly + 4} textAnchor={left ? 'end' : 'start'}
              className={p.r.key === selected ? 'on' : undefined}>{p.r.name}</text>
          ))}
        </g>
      </svg>
      {hover && (
        <div className="tip" style={{ left: Math.min(hover.x + 12, w - 220), top: Math.max(0, hover.y - 64) }} role="status">
          <p className="tip-name">{hover.r.name}</p>
          <p className="tip-sub">{hover.r.squad} · {hover.r.league}</p>
          <p className="tip-nums num">
            FES {fmt.fes(hover.r.fes)} · #{hover.r.rank}
            {hover.r.totals && <> · {hover.r.totals.gls} G / {fmt.xg(hover.r.totals.xg)} xG</>}
          </p>
        </div>
      )}
      <figcaption className="chart-key">
        <span><i className="k-top" />Top 10 by FES</span>
        <span><i className="k-pt" />{live ? 'Other players · size = shots' : 'Other players'}</span>
        {live && <span><i className="k-line" />Goals = xG</span>}
      </figcaption>
    </figure>
  );
}
