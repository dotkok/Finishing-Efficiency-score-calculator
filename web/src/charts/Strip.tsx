/**
 * Everyone in a position on one line, for a page that has cards: point at a
 * tick and that player's card comes, press it to open them, or walk the line
 * with the arrow keys. `open` spreads the crowd out, a dot each, in the same
 * room. (MiniStrip.tsx is the plain one, for clubs and for figures of the
 * reader's own.)
 *
 * The crowd is one path however many are in it, and pointing at somebody draws
 * nothing in it again: only the ring round them.
 */
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bisector, Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import { play } from '../spatial/core/motion.ts';
import { ord } from '../ui/primitives.tsx';
import { median } from './kit.tsx';
import { easeHot, setHot, useHot } from './link.ts';
import { PlayerTip, Raised } from './tip.tsx';
import { dodge } from './WholePitch.tsx';
import './strip.css';

const PAD = 6;
const FLAT = 30;
/** Where a value is on a strip `w` wide. */
export function along(w: number, dom: readonly [number, number] = [0, 10]): (v: number) => number {
  const x = scaleLinear().domain(dom).range([PAD, Math.max(20, w - PAD)]).clamp(true);
  return (v) => x(v) as number;
}

const Crowd = memo(function Crowd({ xs, ys, rad, mid }: { xs: readonly number[]; ys: readonly number[] | null; rad: number; mid: number }) {
  const ref = useRef<SVGGElement>(null);
  const was = useRef(!!ys);
  useLayoutEffect(() => {
    if (was.current === !!ys) return;
    was.current = !!ys;
    if (ref.current) play(ref.current, ys ? { transform: 'scaleY(0.08)', opacity: 0.4 } : { transform: 'scaleY(2.4)', opacity: 0 });
  }, [ys]);
  return (
    <g ref={ref} className="crowd" style={{ transformOrigin: `0 ${mid}px` }}>
      {ys ? <path className="dots" strokeWidth={rad * 2} d={xs.map((x, k) => `M${x.toFixed(1)} ${(mid + ys[k]).toFixed(1)}h.01`).join('')} />
        : <path className="ticks" d={xs.map((x) => `M${x.toFixed(1)} ${mid - 6}v12`).join('')} />}
    </g>
  );
});

export function Strip({ w, board, get, f, label, p, dom, skill, open, near: kin, onSelect }: {
  w: number; board: readonly Ranked[];
  /** Always the same function for the same figure: the line is laid out again when it changes. */
  get: (r: Ranked) => number;
  f: (v: number) => string; label: string;
  /** Whose page it is. */
  p: Ranked;
  dom?: readonly [number, number];
  /** Which of the seven this is, if it is one: their card then speaks of it. */
  skill?: number;
  /** Spread out, this high. */
  open?: number | null;
  /** To be ringed: whoever is closest on it. */
  near?: ReadonlySet<string>;
  onSelect: (key: string) => void;
}) {
  const H = open ?? FLAT;
  const mid = H / 2;
  const all = useMemo(() => board.filter((r) => Number.isFinite(get(r))).sort((a, b) => get(a) - get(b)), [board, get]);
  const vals = useMemo(() => all.map(get), [all, get]);
  const x = useMemo(() => along(w, dom ?? [Math.min(0, vals[0] ?? 0), Math.max(0.01, vals[vals.length - 1] ?? 1)]), [vals, dom, w]);
  const xs = useMemo(() => vals.map(x), [vals, x]);
  const med = useMemo(() => median(vals), [vals]);
  // as big as the thickest part of the crowd allows, so nobody is pressed against the edge
  const { rad, ys } = useMemo(() => {
    for (let r = 3; ; r = Math.max(1.1, r - 0.3)) {
      const at = open ? dodge(xs, r) : null;
      if (!at || r <= 1.1 || at.every((y) => Math.abs(y) <= mid - r)) return { rad: r, ys: at && at.map((y) => Math.max(r - mid, Math.min(mid - r, y))) };
    }
  }, [xs, open, mid]);
  const del = useMemo(() => (ys ? new Delaunay(xs.flatMap((q, k) => [q, mid + ys[k]])) : null), [xs, ys, mid]);
  const hot = useHot();
  const [asks, setAsks] = useState<{ k: number; keyed?: boolean } | null>(null);
  // theirs for as long as they are lit, so the gap to the next one is not a gap
  const at = asks && all[asks.k]?.key === hot ? asks : null;
  const lit = useMemo(() => (hot ? all.findIndex((r) => r.key === hot) : -1), [all, hot]);
  const v = get(p);

  const find = (e: React.PointerEvent | React.MouseEvent) => {
    if (!all.length) return -1;
    const box = e.currentTarget.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    if (del) return del.find(px, py);
    const k = bisector((q: number) => q).center(xs, px);
    return k;
  };
  const go = (k: number, keyed?: boolean) => {
    if (k < 0) return;
    setAsks((a) => (a?.k === k && a.keyed === keyed ? a : { k, keyed }));
    setHot(all[k].key);
  };
  const point = (e: React.PointerEvent) => go(find(e));
  const drop = () => { setAsks(null); easeHot(); };
  const key = (e: React.KeyboardEvent) => {
    const from = at?.k ?? all.findIndex((r) => r.key === p.key);
    const to = { ArrowRight: from + 1, ArrowUp: from + 1, ArrowLeft: from - 1, ArrowDown: from - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      go(Math.max(0, Math.min(all.length - 1, to)), true);
    } else if (at && e.key === 'Enter') {
      e.preventDefault();
      if (all[at.k].key !== p.key) onSelect(all[at.k].key);
    } else if (at && e.key === 'Escape') {
      // their card, and not the page as well
      e.stopPropagation();
      drop();
    }
  };
  const who = at ? all[at.k] : null;
  const y = (k: number) => mid + (ys ? ys[k] : 0);
  return (
    <div className={`strip-line${open ? ' open' : ''}${lit >= 0 ? ' asked' : ''}`}>
      <svg width={w} height={H} role="application" tabIndex={0}
        aria-label={`${label}: ${all.length} players, the middle ${f(med)}${Number.isFinite(v) ? `; ${p.name} ${f(v)}` : ''}. The arrow keys go from player to player, and Enter opens one.`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={drop} onKeyDown={key} onBlur={drop}
        onClick={(e) => { const r = all[find(e)]; if (r && r.key !== p.key) onSelect(r.key); }}>
        <line className="base" x1={PAD} x2={w - PAD} y1={mid} y2={mid} />
        <Crowd xs={xs} ys={ys} rad={rad} mid={mid} />
        {Number.isFinite(med) && <line className="med" x1={x(med)} x2={x(med)} y1={open ? 2 : mid - 11} y2={open ? H - 2 : mid + 11} />}
        {kin && all.map((r, k) => kin.has(r.key) && <circle key={r.key} className="near" cx={xs[k]} cy={y(k)} r={rad + 2} />)}
        {Number.isFinite(v) && <Raised x={x(v)} y={mid} r={5.5} top />}
        {lit >= 0 && all[lit].key !== p.key && <circle className="hot" cx={xs[lit]} cy={y(lit)} r={ys ? rad + 2 : 5} />}
      </svg>
      {who && <PlayerTip d={who} x={xs[at!.k]} y={y(at!.k)} w={w} strip={skill ?? -1} keyed={at!.keyed} told={`${label} ${f(vals[at!.k])}`}
        says={skill === undefined ? `${label} ${f(vals[at!.k])}, ${ord(1 + vals.filter((q) => q > vals[at!.k]).length)} of ${all.length}` : undefined}
        tap={who.key === p.key ? undefined : 'Press to open their page.'} />}
    </div>
  );
}
