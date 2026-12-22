/**
 * One scatter for every points chart (Round R2): the H–R diagram, the bubble,
 * the efficiency scatter, shots against goals, the component matrix, and the
 * board's own chart. Reference lines (goals = xG, a fitted line) draw
 * themselves in; median quadrants carry their names in the corners; points
 * are keyed, so a filter change glides them (cx/cy transition) and a first
 * view blooms them in.
 *
 * 2026-12-09, made to be handled:
 * - point at a player: guides run to both axes and read the values off, and
 *   the same player lights up in every other chart (charts/link.ts);
 * - drag a box to zoom in (a finger drags the view once it is zoomed), with
 *   buttons for both; the reference lines and ticks follow;
 * - a spotlight (a typed player, club or league) dims everyone else;
 * - from the keyboard, arrows walk to the next player that way, Enter opens.
 * On a touch screen the first tap names a player and the second opens them.
 */
import { memo, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import { placeOf } from '../model.ts';
import { say, sayName } from '../ui/primitives.tsx';
import { PlayerTip, Raised } from './kit.tsx';
import type { Spot } from './link.ts';
import { easeHot, setHot, useHot, useSpot } from './link.ts';

export interface SP { d: Ranked; x: number; y: number; r: number; fill?: string; top?: boolean }
export interface RefLine { x1: number; y1: number; x2: number; y2: number; cls?: string; label?: string }
type Placed = SP & { px: number; py: number };
type Range = [number, number];
interface View { x: Range; y: Range }

const M = { t: 22, r: 18, b: 42, l: 46 };
/** Deepest zoom: a fortieth of the chart. */
const MIN_SPAN = 1 / 40;

/** The part of a line inside the plot (Liang–Barsky), or null. */
function clip(l: RefLine, [x0, x1]: Range, [y0, y1]: Range): RefLine | null {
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

const mid = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
/** How many of the players nearest to one are lit with them. */
const KIN = 4;
const listed = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);
/** A window `span` wide around `at`, kept inside `full`. */
const windowOn = (at: number, span: number, full: Range): Range => {
  const s = Math.min(span, full[1] - full[0]);
  const lo = Math.max(full[0], Math.min(full[1] - s, at - s / 2));
  return [lo, lo + s];
};

/**
 * The points themselves, apart from everything a hover changes, so moving
 * the pointer redraws a ring and not a thousand dots. The top ten draw last,
 * over the crowd; spotlit players draw over both.
 */
const Points = memo(function Points({ placed, spot, still }: { placed: Placed[]; spot: Spot; still: boolean }) {
  const step = placed.length ? Math.min(6, 700 / placed.length) : 0;
  const delay = useMemo(() => new Map(placed.map((p, i) => [p.d.key, Math.round(i * step)])), [placed, step]);
  const byKey = useMemo(() => [...placed].sort((a, b) => (a.d.key < b.d.key ? -1 : 1)), [placed]);
  const dot = (p: Placed, cls: string) => (
    <circle key={p.d.key} r={p.r} cx={p.px} cy={p.py} className={cls || undefined}
      style={{ fill: p.fill, animationDelay: `${delay.get(p.d.key)}ms` }} />
  );
  const cls = (p: Placed) => `${p.top ? 'top' : ''}${p.fill ? ' ramped' : ''}`.trim();
  return (
    <>
      <g className={`pts${spot ? ' spotted' : ''}${still ? ' still' : ''}`}>
        {byKey.filter((p) => !p.top).map((p) => dot(p, cls(p)))}
        {byKey.filter((p) => p.top).map((p) => dot(p, cls(p)))}
      </g>
      {spot && (
        <g className={`pts lit${still ? ' still' : ''}`}>
          {byKey.filter((p) => spot.has(p.d.key)).map((p) => dot(p, cls(p)))}
        </g>
      )}
    </>
  );
});

export function Scatter({ w, h, pts, xDom, yDom, xTitle, yTitle, xFmt = (v) => String(v), yFmt = (v) => String(v), xVal, yVal,
  lines = [], quads, labelKeys, selected, onSelect, tip, aria, legend, headroom = 0, curves = [] }: {
  w: number;
  h?: number;
  pts: SP[];
  xDom: Range;
  yDom: Range;
  xTitle: string;
  yTitle: string;
  /** Ticks. */
  xFmt?: (v: number) => string;
  yFmt?: (v: number) => string;
  /** A player's own value, read off the axis; a tick's format otherwise. */
  xVal?: (v: number) => string;
  yVal?: (v: number) => string;
  lines?: RefLine[];
  /** Median cross-hairs and the four corner names: [top-left, top-right, bottom-left, bottom-right]. */
  quads?: { x: number; y: number; names: [string, string, string, string] };
  labelKeys?: ReadonlySet<string>;
  selected: string | null;
  onSelect: (key: string) => void;
  tip?: (d: Ranked) => ReactNode;
  aria: string;
  legend?: ReactNode;
  /** Curves drawn behind the points: a band of luck, say. */
  curves?: { pts: [number, number][]; cls: string; label?: string }[];
  /** Extra space above the top value, as a share of the y range (room for the corner names). */
  headroom?: number;
}) {
  const H = h ?? Math.max(300, Math.min(480, Math.round(w * 0.62)));
  const spot = useSpot();
  const hot = useHot();
  const svg = useRef<SVGSVGElement>(null);
  const clipId = useId();
  const yTop = yDom[1] + (yDom[1] - yDom[0]) * headroom;
  const domKey = `${xDom[0]}|${xDom[1]}|${yDom[0]}|${yTop}`;

  // a zoom belongs to the axes it was made on: new filters or measures drop it
  const [zoom, setZoom] = useState<(View & { on: string }) | null>(null);
  const zoomed = zoom && zoom.on === domKey ? zoom : null;
  const full: View = { x: xDom, y: [yDom[0], yTop] };
  const v: View = zoomed ?? full;
  const go = (next: View | null) => setZoom(next && (next.x[1] - next.x[0] < (xDom[1] - xDom[0]) * 0.98 || next.y[1] - next.y[0] < (yTop - yDom[0]) * 0.98)
    ? { ...next, on: domKey } : null);

  const x = useMemo(() => scaleLinear().domain(v.x).range([M.l, w - M.r]), [v.x[0], v.x[1], w]); // eslint-disable-line react-hooks/exhaustive-deps
  const y = useMemo(() => scaleLinear().domain(v.y).range([H - M.b, M.t]), [v.y[0], v.y[1], H]); // eslint-disable-line react-hooks/exhaustive-deps
  const placed = useMemo<Placed[]>(() => {
    const all = pts.map((p) => ({ ...p, px: x(p.x), py: y(p.y) }));
    if (!zoomed) return all;
    return all.filter((p) => p.px >= M.l - 2 && p.px <= w - M.r + 2 && p.py >= M.t - 2 && p.py <= H - M.b + 2);
  }, [pts, x, y, zoomed, w, H]);
  const delaunay = useMemo(() => Delaunay.from(placed, (p: Placed) => p.px, (p: Placed) => p.py), [placed]);

  // ── pointing, dragging, zooming ──
  const [mine, setMine] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<{ x: number; y: number; pan: View | null; moved: boolean } | null>(null);
  const dragged = useRef(false);

  const point = (key: string | null, withKey = false) => {
    setMine(key);
    setKeyed(withKey);
    if (key) setHot(key);
    else easeHot();
  };
  const at = (e: React.PointerEvent | React.MouseEvent): [number, number] => {
    const b = svg.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  const near = ([px, py]: [number, number], reach = 26): Placed | null => {
    if (!placed.length) return null;
    const p = placed[delaunay.find(px, py)];
    return p && (p.px - px) ** 2 + (p.py - py) ** 2 < reach * reach ? p : null;
  };
  const inPlot = ([px, py]: [number, number]) => px >= M.l && px <= w - M.r && py >= M.t && py <= H - M.b;

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    setTouch(e.pointerType === 'touch');
    dragged.current = false;
    if (e.button !== 0) return;
    const p = at(e);
    if (e.pointerType === 'touch') {
      // a finger scrolls the page until the chart is zoomed; then it drags the view
      if (zoomed) drag.current = { x: p[0], y: p[1], pan: { x: v.x, y: v.y }, moved: false };
    } else if (inPlot(p)) {
      drag.current = { x: p[0], y: p[1], pan: null, moved: false };
    }
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = at(e);
    const d = drag.current;
    if (d) {
      if (!d.moved && Math.hypot(p[0] - d.x, p[1] - d.y) < 6) return;
      if (!d.moved) {
        d.moved = true;
        dragged.current = true;
        svg.current?.setPointerCapture(e.pointerId);
        point(null);
        if (d.pan) setPanning(true);
      }
      if (d.pan) {
        const kx = (d.pan.x[1] - d.pan.x[0]) / (w - M.l - M.r);
        const ky = (d.pan.y[1] - d.pan.y[0]) / (H - M.t - M.b);
        go({
          x: windowOn((d.pan.x[0] + d.pan.x[1]) / 2 - (p[0] - d.x) * kx, d.pan.x[1] - d.pan.x[0], full.x),
          y: windowOn((d.pan.y[0] + d.pan.y[1]) / 2 + (p[1] - d.y) * ky, d.pan.y[1] - d.pan.y[0], full.y),
        });
      } else {
        const cx = Math.max(M.l, Math.min(w - M.r, p[0]));
        const cy = Math.max(M.t, Math.min(H - M.b, p[1]));
        setBox([Math.min(d.x, cx), Math.min(d.y, cy), Math.max(d.x, cx), Math.max(d.y, cy)]);
      }
      return;
    }
    if (e.pointerType !== 'touch') point(near(p)?.d.key ?? null);
  };
  const endDrag = () => {
    if (box && box[2] - box[0] > 14 && box[3] - box[1] > 14) {
      const X: Range = [x.invert(box[0]), x.invert(box[2])];
      const Y: Range = [y.invert(box[3]), y.invert(box[1])];
      const sx = Math.max(X[1] - X[0], (full.x[1] - full.x[0]) * MIN_SPAN);
      const sy = Math.max(Y[1] - Y[0], (full.y[1] - full.y[0]) * MIN_SPAN);
      go({ x: windowOn((X[0] + X[1]) / 2, sx, full.x), y: windowOn((Y[0] + Y[1]) / 2, sy, full.y) });
    }
    drag.current = null;
    setBox(null);
    setPanning(false);
  };
  const onClick = (e: React.MouseEvent) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    const p = near(at(e));
    if (!p) point(null);
    else if (touch && mine !== p.d.key) point(p.d.key);
    else onSelect(p.d.key);
  };
  const zoomBy = (f: number) => {
    const sx = (v.x[1] - v.x[0]) / f;
    const sy = (v.y[1] - v.y[0]) / f;
    if (sx < (full.x[1] - full.x[0]) * MIN_SPAN) return;
    const on = placed.find((p) => p.d.key === (mine ?? selected));
    const cx = f < 1 ? (v.x[0] + v.x[1]) / 2 : on ? on.x : mid(placed.map((p) => p.x));
    const cy = f < 1 ? (v.y[0] + v.y[1]) / 2 : on ? on.y : mid(placed.map((p) => p.y));
    go({ x: windowOn(cx, sx, full.x), y: windowOn(cy, sy, full.y) });
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const dirs: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const dir = dirs[e.key];
    const cur = placed.find((p) => p.d.key === mine);
    if (dir) {
      e.preventDefault();
      if (!cur) {
        point((placed.find((p) => p.d.key === selected) ?? [...placed].sort((a, b) => a.d.rank - b.d.rank)[0])?.d.key ?? null, true);
        return;
      }
      let best: Placed | null = null;
      let cost = Infinity;
      for (const p of placed) {
        const dx = p.px - cur.px;
        const dy = p.py - cur.py;
        const along = dx * dir[0] + dy * dir[1];
        if (p === cur || along < 0.5) continue;
        const c = along + 2.2 * Math.abs(dx * dir[1] + dy * dir[0]);
        if (c < cost) {
          cost = c;
          best = p;
        }
      }
      if (best) point(best.d.key, true);
    } else if ((e.key === 'Enter' || e.key === ' ') && cur) {
      e.preventDefault();
      onSelect(cur.d.key);
    } else if (e.key === 'Escape' && (cur || zoomed)) {
      e.preventDefault();
      if (cur) point(null);
      else setZoom(null);
    } else if (e.key === '+' || e.key === '=') zoomBy(1.7);
    else if (e.key === '-') zoomBy(1 / 1.7);
    else if (e.key === '0') setZoom(null);
  };

  const hover = mine ? placed.find((p) => p.d.key === mine) ?? null : null;
  const linked = hot && hot !== mine ? placed.find((p) => p.d.key === hot) ?? null : null;
  /** Whoever lies nearest to them here: the players most like them on these two measures. */
  const kin = useMemo(() => {
    const me = mine ? placed.find((p) => p.d.key === mine) : null;
    if (!me || placed.length < 12) return [];
    const far = (p: Placed) => (p.px - me.px) ** 2 + (p.py - me.py) ** 2;
    const out: { p: Placed; d: number }[] = [];
    for (const p of placed) {
      if (p === me) continue;
      const d = far(p);
      if (out.length === KIN && d >= out[KIN - 1].d) continue;
      out.push({ p, d });
      out.sort((a, b) => a.d - b.d);
      out.length = Math.min(out.length, KIN);
    }
    // a player on their own has nobody near
    return out.filter((q) => q.d < 90 * 90).map((q) => q.p);
  }, [mine, placed]);

  const labels = useMemo(() => {
    const spotted = spot && spot.size <= 12 ? spot : null;
    const want = placed.filter((p) => p.d.key === selected || (spot ? spotted?.has(p.d.key) : labelKeys?.has(p.d.key)))
      .sort((a, b) => (a.d.key === selected ? -1 : b.d.key === selected ? 1 : a.d.rank - b.d.rank));
    const out: { p: Placed; lx: number; left: boolean }[] = [];
    for (const p of want) {
      const left = p.px > w - 150;
      const lx = left ? p.px - p.r - 6 : p.px + p.r + 6;
      if (out.some((q) => Math.abs(q.p.py - p.py) < 15 && Math.abs(q.lx - lx) < 130)) continue;
      out.push({ p, lx, left });
    }
    return out;
  }, [placed, selected, labelKeys, spot, w]);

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
    const along = (k: number) => ({ px: ex + (sx - ex) * k, py: ey + (sy - ey) * k });
    // above the line, end-anchored: for a rising line the text then runs
    // left over lower ground and never crosses it; step inward until free
    const tries = [0, 0.1, 0.2, 0.3, 0.4].map((k) => {
      const { px, py } = along(k);
      return { tx: px - 4, ty: py - 6 };
    });
    const free = tries.find(({ tx, ty }) => !taken.some((b) => hit([tx - len, ty - 11, tx, ty + 3], b)));
    const at0 = free ?? tries[0];
    taken.push([at0.tx - len, at0.ty - 11, at0.tx, at0.ty + 3]);
    return at0;
  };

  const xt = x.ticks(w < 480 ? 4 : 6);
  const yt = y.ticks(5).filter((t: number) => t <= yDom[1] + 1e-9);
  const sel = placed.find((p) => p.d.key === selected);
  const tag = (s: string) => s.length * 7.4 + 10;
  const xTag = hover ? (xVal ?? xFmt)(hover.x) : '';
  const yTag = hover ? (yVal ?? yFmt)(hover.y) : '';
  const name = (p: Placed) => {
    const left = p.px > w - 150;
    return { x: left ? p.px - p.r - 8 : p.px + p.r + 8, y: p.py + 4, textAnchor: left ? 'end' as const : 'start' as const };
  };

  return (
    <figure className={`fchart scat${hot && placed.some((p) => p.d.key === hot) ? ' asked' : ''}`}>
      <svg ref={svg} width={w} height={H} role="application" tabIndex={0} className={zoomed ? 'zoomed' : undefined}
        aria-label={`${aria} Arrow keys move between players; Enter opens one.`}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !drag.current) point(null); }}
        onClick={onClick} onDoubleClick={(e) => { if (zoomed && !near(at(e))) setZoom(null); }}
        onKeyDown={onKeyDown} onBlur={() => { if (!touch) point(null); }}>
        <g className="grid" aria-hidden="true">
          {yt.map((t: number) => <line key={`y${t}`} x1={M.l} x2={w - M.r} y1={y(t)} y2={y(t)} />)}
        </g>
        {quads && (
          <g className="quads" aria-hidden="true">
            {quads.x >= v.x[0] && quads.x <= v.x[1] && <line x1={x(quads.x)} x2={x(quads.x)} y1={M.t} y2={H - M.b} />}
            {quads.y >= v.y[0] && quads.y <= v.y[1] && <line x1={M.l} x2={w - M.r} y1={y(quads.y)} y2={y(quads.y)} />}
          </g>
        )}
        {curves.length > 0 && (
          <g className="curves" aria-hidden="true" clipPath={`url(#${clipId})`}>
            <clipPath id={clipId}><rect x={M.l} y={M.t} width={Math.max(0, w - M.l - M.r)} height={H - M.t - M.b} /></clipPath>
            {curves.map((c, i) => <path key={i} className={c.cls} d={c.pts.map(([a, b], k) => `${k ? 'L' : 'M'} ${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join(' ')} />)}
          </g>
        )}
        <g className="refs" aria-hidden="true">
          {lines.map((l0) => clip(l0, v.x, v.y)).map((l, i) => l && (
            <g key={i}>
              {/* a dashed line keeps its own dash pattern (pathLength would rescale it) */}
              <line className={l.cls === 'parity' ? 'parity' : `draw ${l.cls ?? ''}`} pathLength={l.cls === 'parity' ? undefined : 1}
                x1={x(l.x1)} y1={y(l.y1)} x2={x(l.x2)} y2={y(l.y2)} />
              {l.label && (() => { const { tx, ty } = refSpot(l); return <text className="reflabel" x={tx} y={ty} textAnchor="end">{l.label}</text>; })()}
            </g>
          ))}
        </g>
        <g className="axis" aria-hidden="true">
          {xt.map((t: number) => <text key={`x${t}`} x={x(t)} y={H - M.b + 18} textAnchor="middle">{xFmt(t)}</text>)}
          {yt.map((t: number) => <text key={`yl${t}`} x={M.l - 8} y={y(t) + 4} textAnchor="end">{yFmt(t)}</text>)}
          <text className="title" x={w - M.r} y={H - 6} textAnchor="end">{xTitle} →</text>
          <text className="title" x={M.l} y={M.t - 8}>↑ {yTitle}</text>
        </g>
        <Points placed={placed} spot={spot} still={panning} />
        {/* the corner names sit above the points, so a dense corner cannot bury them */}
        {quads && !zoomed && (
          <g className="quads" aria-hidden="true">
            <text x={M.l + 6} y={M.t + 12}>{quads.names[0]}</text>
            <text x={w - M.r - 6} y={M.t + 12} textAnchor="end">{quads.names[1]}</text>
            <text x={M.l + 6} y={H - M.b - 8}>{quads.names[2]}</text>
            <text x={w - M.r - 6} y={H - M.b - 8} textAnchor="end">{quads.names[3]}</text>
          </g>
        )}
        {sel && <circle className="ring" r={sel.r + 5} cx={sel.px} cy={sel.py} />}
        <g className="labels" aria-hidden="true">
          {labels.map(({ p, lx, left }) => (
            <text key={p.d.key} x={lx} y={p.py + 4} textAnchor={left ? 'end' : 'start'}
              className={p.d.key === selected ? 'on' : undefined}>{p.d.name}</text>
          ))}
        </g>
        {hover && (
          <g className="guides" aria-hidden="true">
            <line x1={hover.px} x2={hover.px} y1={hover.py} y2={H - M.b + 6} />
            <line x1={M.l - 6} x2={hover.px} y1={hover.py} y2={hover.py} />
            <rect x={hover.px - tag(xTag) / 2} y={H - M.b + 4} width={tag(xTag)} height={19} rx={3} />
            <text x={hover.px} y={H - M.b + 18} textAnchor="middle">{xTag}</text>
            <rect x={Math.max(0, M.l - 3 - tag(yTag))} y={hover.py - 10} width={tag(yTag)} height={19} rx={3} />
            <text x={Math.max(tag(yTag) - 5, M.l - 8)} y={hover.py + 4} textAnchor="end">{yTag}</text>
          </g>
        )}
        {kin.length > 0 && (
          <g className="kin" aria-hidden="true">
            {kin.map((p) => <g key={p.d.key}><Raised x={p.px} y={p.py} r={p.r} top={p.top} fill={p.fill} /><circle className="near" cx={p.px} cy={p.py} r={p.r + 2.5} /></g>)}
          </g>
        )}
        {(hover ?? linked) && <Raised x={(hover ?? linked)!.px} y={(hover ?? linked)!.py} r={(hover ?? linked)!.r} top={(hover ?? linked)!.top} fill={(hover ?? linked)!.fill} />}
        {hover && <circle className="hover" r={hover.r + 4} cx={hover.px} cy={hover.py} />}
        {linked && (
          <g className="linked" aria-hidden="true">
            <circle className="hover" r={linked.r + 5} cx={linked.px} cy={linked.py} />
            {!labels.some((l) => l.p === linked) && <text {...name(linked)}>{linked.d.name}</text>}
          </g>
        )}
        {box && <rect className="zoombox" x={box[0]} y={box[1]} width={box[2] - box[0]} height={box[3] - box[1]} aria-hidden="true" />}
      </svg>
      {hover && <PlayerTip d={hover.d} x={hover.px} y={hover.py} w={w} says={<>{tip?.(hover.d)}{kin.length > 0 && <span className="kin-names">Nearest here: {listed(kin.map((p) => p.d.name))}</span>}</>} tap={touch && 'Tap again to open'} keyed={keyed} />}
      <figcaption className="chart-foot">
        <span className="chart-key">{legend}</span>
        <span className="zoomer" role="group" aria-label="Zoom">
          <button type="button" onClick={() => zoomBy(1.7)} aria-label="Zoom in" title="Zoom in, or drag a box on the chart">+</button>
          <button type="button" onClick={() => zoomBy(1 / 1.7)} aria-label="Zoom out" disabled={!zoomed}>−</button>
          <button type="button" className="txt" onClick={() => setZoom(null)} disabled={!zoomed}>Reset</button>
        </span>
      </figcaption>
    </figure>
  );
}
