/**
 * One scatter for five charts (Round R2): the H–R diagram, the bubble, the
 * efficiency scatter, shots against goals, and the component matrix.
 * Reference lines (goals = xG, a fitted line) draw themselves in; median
 * quadrants carry their names in the corners; points are keyed, so a filter
 * change glides them (cx/cy transition) and a first view blooms them in.
 * Hover finds the nearest point (Delaunay), a click opens the player, and
 * labels go to the points that matter, skipping any that would collide.
 */
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import { fmt } from '../ui/primitives.tsx';
import { Tip } from './kit.tsx';

export interface SP { d: Ranked; x: number; y: number; r: number; fill?: string; top?: boolean }
export interface RefLine { x1: number; y1: number; x2: number; y2: number; cls?: string; label?: string }

/** The part of a line inside the plot (Liang–Barsky), or null. */
function clip(l: RefLine, [x0, x1]: [number, number], [y0, y1]: [number, number]): RefLine | null {
  const dx = l.x2 - l.x1;
  const dy = l.y2 - l.y1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, l.x1 - x0], [dx, x1 - l.x1], [-dy, l.y1 - y0], [dy, y1 - l.y1]] as const) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return null;
  }
  return { ...l, x1: l.x1 + t0 * dx, y1: l.y1 + t0 * dy, x2: l.x1 + t1 * dx, y2: l.y1 + t1 * dy };
}

export function Scatter({ w, h, pts, xDom, yDom, xTitle, yTitle, xFmt = (v) => String(v), yFmt = (v) => String(v),
  lines = [], quads, labelKeys, selected, onSelect, tip, aria, legend, headroom = 0 }: {
  w: number;
  h?: number;
  pts: SP[];
  xDom: [number, number];
  yDom: [number, number];
  xTitle: string;
  yTitle: string;
  xFmt?: (v: number) => string;
  yFmt?: (v: number) => string;
  lines?: RefLine[];
  /** Median cross-hairs and the four corner names: [top-left, top-right, bottom-left, bottom-right]. */
  quads?: { x: number; y: number; names: [string, string, string, string] };
  labelKeys?: ReadonlySet<string>;
  selected: string | null;
  onSelect: (key: string) => void;
  tip?: (d: Ranked) => ReactNode;
  aria: string;
  legend?: ReactNode;
  /** Extra space above the top value, as a share of the y range (room for the corner names). */
  headroom?: number;
}) {
  const H = h ?? Math.max(300, Math.min(480, Math.round(w * 0.62)));
  const m = { t: 22, r: 18, b: 42, l: 46 };
  const x = useMemo(() => scaleLinear().domain(xDom).range([m.l, w - m.r]), [xDom[0], xDom[1], w]); // eslint-disable-line react-hooks/exhaustive-deps
  const yTop = yDom[1] + (yDom[1] - yDom[0]) * headroom;
  const y = useMemo(() => scaleLinear().domain([yDom[0], yTop]).range([H - m.b, m.t]), [yDom[0], yTop, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const placed = useMemo(() => pts.map((p) => ({ ...p, px: x(p.x), py: y(p.y) })), [pts, x, y]);
  const delaunay = useMemo(() => Delaunay.from(placed, (p: { px: number }) => p.px, (p: { py: number }) => p.py), [placed]);
  const [hover, setHover] = useState<(typeof placed)[number] | null>(null);
  const pick = (e: React.PointerEvent | React.MouseEvent) => {
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - b.left;
    const py = e.clientY - b.top;
    if (!placed.length) return null;
    const p = placed[delaunay.find(px, py)];
    return p && (p.px - px) ** 2 + (p.py - py) ** 2 < 26 * 26 ? p : null;
  };

  const labels = useMemo(() => {
    const want = placed.filter((p) => p.d.key === selected || labelKeys?.has(p.d.key))
      .sort((a, b) => (a.d.key === selected ? -1 : b.d.key === selected ? 1 : a.d.rank - b.d.rank));
    const out: { p: (typeof placed)[number]; lx: number; left: boolean }[] = [];
    for (const p of want) {
      const left = p.px > w - 150;
      const lx = left ? p.px - p.r - 6 : p.px + p.r + 6;
      if (out.some((q) => Math.abs(q.p.py - p.py) < 15 && Math.abs(q.lx - lx) < 130)) continue;
      out.push({ p, lx, left });
    }
    return out;
  }, [placed, selected, labelKeys, w]);

  // a reference line's label takes the first free spot along the line from
  // its end, so it never sits on a player's name
  type Box = [number, number, number, number]; // x0, y0, x1, y1
  const hit = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const taken: Box[] = [
    ...labels.map(({ p, lx, left }): Box => {
      const len = p.d.name.length * 6.4;
      return left ? [lx - len, p.py - 9, lx, p.py + 5] : [lx, p.py - 9, lx + len, p.py + 5];
    }),
    ...placed.filter((p) => p.top).map((p): Box => [p.px - p.r, p.py - p.r, p.px + p.r, p.py + p.r]),
  ];
  const refSpot = (l: RefLine): { tx: number; ty: number } => {
    const len = (l.label?.length ?? 0) * 7.4;
    const ex = x(l.x2);
    const ey = y(l.y2);
    const sx = x(l.x1);
    const sy = y(l.y1);
    const at = (t: number) => ({ px: ex + (sx - ex) * t, py: ey + (sy - ey) * t });
    // above the line, end-anchored: for a rising line the text then runs
    // left over lower ground and never crosses it; step inward until free
    const tries = [0, 0.1, 0.2, 0.3, 0.4].map((t) => {
      const { px, py } = at(t);
      return { tx: px - 4, ty: py - 6 };
    });
    const free = tries.find(({ tx, ty }) => !taken.some((b) => hit([tx - len, ty - 11, tx, ty + 3], b)));
    const spot = free ?? tries[0];
    taken.push([spot.tx - len, spot.ty - 11, spot.tx, spot.ty + 3]);
    return spot;
  };

  const xt = x.ticks(w < 480 ? 4 : 6);
  const yt = y.ticks(5).filter((t: number) => t <= yDom[1] + 1e-9);
  const sel = placed.find((p) => p.d.key === selected);
  const n = placed.length;
  const step = n ? Math.min(6, 700 / n) : 0;

  return (
    <figure className="fchart scat">
      <svg width={w} height={H} role="img" aria-label={aria}
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const p = pick(e); if (p) onSelect(p.d.key); }}>
        <g className="grid" aria-hidden="true">
          {yt.map((t: number) => <line key={`y${t}`} x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} />)}
        </g>
        {quads && (
          <g className="quads" aria-hidden="true">
            <line x1={x(quads.x)} x2={x(quads.x)} y1={m.t} y2={H - m.b} />
            <line x1={m.l} x2={w - m.r} y1={y(quads.y)} y2={y(quads.y)} />
          </g>
        )}
        <g className="refs" aria-hidden="true">
          {lines.map((l0) => clip(l0, xDom, [yDom[0], yTop])).map((l, i) => l && (
            <g key={i}>
              {/* a dashed line keeps its own dash pattern (pathLength would rescale it) */}
              <line className={l.cls === 'parity' ? 'parity' : `draw ${l.cls ?? ''}`} pathLength={l.cls === 'parity' ? undefined : 1}
                x1={x(l.x1)} y1={y(l.y1)} x2={x(l.x2)} y2={y(l.y2)} />
              {l.label && (() => { const { tx, ty } = refSpot(l); return <text className="reflabel" x={tx} y={ty} textAnchor="end">{l.label}</text>; })()}
            </g>
          ))}
        </g>
        <g className="axis" aria-hidden="true">
          {xt.map((t: number) => <text key={`x${t}`} x={x(t)} y={H - m.b + 18} textAnchor="middle">{xFmt(t)}</text>)}
          {yt.map((t: number) => <text key={`yl${t}`} x={m.l - 8} y={y(t) + 4} textAnchor="end">{yFmt(t)}</text>)}
          <text className="title" x={w - m.r} y={H - 6} textAnchor="end">{xTitle} →</text>
          <text className="title" x={m.l} y={m.t - 8}>↑ {yTitle}</text>
        </g>
        <g className="pts">
          {placed.map((p, i) => (
            <circle key={p.d.key} r={p.r} cx={p.px} cy={p.py} className={p.top ? 'top' : undefined}
              style={{ fill: p.fill, animationDelay: `${Math.round(i * step)}ms` }} />
          ))}
        </g>
        {/* the corner names sit above the points, so a dense corner cannot bury them */}
        {quads && (
          <g className="quads" aria-hidden="true">
            <text x={m.l + 6} y={m.t + 12}>{quads.names[0]}</text>
            <text x={w - m.r - 6} y={m.t + 12} textAnchor="end">{quads.names[1]}</text>
            <text x={m.l + 6} y={H - m.b - 8}>{quads.names[2]}</text>
            <text x={w - m.r - 6} y={H - m.b - 8} textAnchor="end">{quads.names[3]}</text>
          </g>
        )}
        {sel && <circle className="ring" r={sel.r + 5} cx={sel.px} cy={sel.py} />}
        {hover && hover !== sel && <circle className="hover" r={hover.r + 4} cx={hover.px} cy={hover.py} />}
        <g className="labels" aria-hidden="true">
          {labels.map(({ p, lx, left }) => (
            <text key={p.d.key} x={lx} y={p.py + 4} textAnchor={left ? 'end' : 'start'}
              className={p.d.key === selected ? 'on' : undefined}>{p.d.name}</text>
          ))}
        </g>
      </svg>
      {hover && (
        <Tip x={hover.px} y={hover.py} w={w}>
          <p className="tip-name">{hover.d.name}</p>
          <p className="tip-sub">{hover.d.squad} · {hover.d.league}</p>
          <p className="tip-nums num">#{hover.d.rank} · FES {fmt.fes(hover.d.fes)}</p>
          {tip && <p className="tip-nums num">{tip(hover.d)}</p>}
        </Tip>
      )}
      {legend && <figcaption className="chart-key">{legend}</figcaption>}
    </figure>
  );
}
