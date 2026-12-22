/**
 * The player as a star, and each of its points reaching for somebody like them
 * (2026-12-22). It is the star of the site's glyph sheet, drawn by D3's force
 * simulation: the more alike, the shorter and broader the point. Those who are
 * more like each other than like the player stand side by side, with a scallop
 * between them. Pull anybody and their point stretches; let go and it springs
 * back, and the ones beside them feel it.
 */
import { forceCollide, forceLink, forceSimulation, forceX, forceY } from 'd3';
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import type { Around } from '../../alike.ts';
import { apart, circle } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { moves } from '../../spatial/core/calm.ts';
import type { XY } from './ink.ts';
import { line, star } from './ink.ts';
import type { Asked } from './ones.tsx';
import { among, faceOf, lay, Me, Ones, pose, useTags } from './ones.tsx';

interface Node { key: string; x: number; y: number; fx?: number | null; fy?: number | null; /** Where it comes to rest. */ tx: number; ty: number; d: number }
/** What is used of D3's simulation, which comes without types here. */
interface Sim { alpha: (v: number) => Sim; alphaTarget: (v: number) => Sim; restart: () => Sim; stop: () => Sim; tick: (n: number) => Sim }

export function Star({ w, p, near, asked }: { w: number; p: Ranked; near: Around; asked: Asked }) {
  const { kin } = near;
  const { names, shown, high: H } = asked;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const tall = names ? 112 : 70;
  const face = faceOf(near, names);
  const rank = among(near);
  /** The room is wider than it is high, and so is the star. */
  const [Rx, Ry] = [w / 2 - (names ? 118 : 26), H / 2 - (names ? 74 : 26)];
  const was = useRef(new Map<string, XY>());
  const { ring, nodes, pairs } = useMemo(() => {
    const between = kin.map((a) => kin.map((b) => apart(a.r.o!.s, b.r.o!.s)));
    const ring = circle(between);
    const nodes = ring.map((i, n): Node => {
      const k = kin[i];
      const a = -0.32 + (n * 2 * Math.PI) / ring.length;
      const r = 0.6 + 0.4 * rank(k);
      const [tx, ty] = [Math.cos(a) * r * Rx, Math.sin(a) * r * Ry];
      const [x, y] = was.current.get(k.r.key) ?? [tx * 0.12, ty * 0.12];
      return { key: k.r.key, x, y, tx, ty, d: face(k) };
    });
    // side by side, and more like each other than either is like the player
    const pairs = ring.map((i, n) => [n, (n + 1) % ring.length, between[i][ring[(n + 1) % ring.length]] < Math.min(kin[i].gap, kin[ring[(n + 1) % ring.length]].gap)] as const);
    return { ring, nodes, pairs };
  }, [p.key, kin, Rx, Ry]); // eslint-disable-line react-hooks/exhaustive-deps

  const tags = useTags(root, [kin, w, names]);
  const paint = useRef(() => {});
  paint.current = () => {
    const el = root.current;
    if (!el) return;
    const set = (sel: string, v: string) => el.querySelector(sel)!.setAttribute('d', v);
    // each point stops short of the face it reaches for
    const tip = (q: Node): XY => { const r = Math.hypot(q.x, q.y) || 1; const f = Math.max(0.05, (r - q.d / 2 - 5) / r); return [q.x * f, q.y * f]; };
    const tips = nodes.map(tip);
    const hollow: XY = [tall * 0.66, tall * 0.6];
    set('.st-body', star(tips, hollow));
    set('.st-line', star(tips.map(([x, y]): XY => { const r = Math.hypot(x, y) || 1; const f = 1 - Math.min(0.5, 26 / r); return [x * f, y * f]; }), [hollow[0] * 0.9, hollow[1] * 0.9]));
    set('.st-spine', tips.map((t) => line([[0, 0], t])).join(''));
    const i = nodes.findIndex((q) => q.key === shown);
    if (i >= 0) {
      const [a, b, c] = [tips[(i + tips.length - 1) % tips.length], tips[i], tips[(i + 1) % tips.length]];
      // the same star again, seen through a wedge from the middle
      set('.st-own', star(tips, hollow));
      const mid = (p: XY, q: XY): XY => { const [u, v] = [Math.hypot(...p) || 1, Math.hypot(...q) || 1]; return [(p[0] / u + q[0] / v) * 400, (p[1] / u + q[1] / v) * 400]; };
      set('.st-slice', `${line([[0, 0], mid(a, b), [b[0] * 3, b[1] * 3], mid(b, c)])}Z`);
    }
    set('.st-scallop', pairs.filter((q) => q[2]).map(([m, n]) => {
      const [a, b] = [nodes[m], nodes[n]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const r = Math.hypot(dx, dy) || 1;
      const [f, g] = [(a.d / 2 + 5) / r, (b.d / 2 + 5) / r];
      if (f + g > 0.8) return '';
      const [s, e]: [XY, XY] = [[a.x + dx * f, a.y + dy * f], [b.x - dx * g, b.y - dy * g]];
      const c: XY = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2];
      // it dips towards the player, as deep as it is long
      const [m1, dip] = [Math.hypot(...c) || 1, Math.hypot(e[0] - s[0], e[1] - s[1]) * 0.42];
      return `M${s[0].toFixed(1)} ${s[1].toFixed(1)}Q${(c[0] - (c[0] / m1) * dip).toFixed(1)} ${(c[1] - (c[1] / m1) * dip).toFixed(1)} ${e[0].toFixed(1)} ${e[1].toFixed(1)}`;
    }).join(''));
    const at = new Map(nodes.map((q) => [q.key, q]));
    el.querySelectorAll<HTMLElement>('.pk-one').forEach((b) => {
      const q = at.get(b.dataset.key!)!;
      const r = Math.hypot(q.x, q.y) || 1;
      lay(b, pose(w / 2 + q.x, H / 2 + q.y, 1, q.x / r, q.y / r, q.d, tags.get(q.key), w), names, q.x / r);
      was.current.set(q.key, [q.x, q.y]);
    });
  };
  const sim = useRef<Sim | null>(null);
  const seen = useRef(false);
  const ready = useRef(asked.settled);
  useLayoutEffect(() => {
    const s: Sim = forceSimulation(nodes)
      .force('x', forceX((q: Node) => q.tx).strength(0.14)).force('y', forceY((q: Node) => q.ty).strength(0.14))
      .force('beside', forceLink(pairs.map(([a, b]) => ({ source: a, target: b }))).distance((l: { source: Node; target: Node }) => Math.hypot(l.source.tx - l.target.tx, l.source.ty - l.target.ty)).strength(0.1))
      .force('room', forceCollide((q: Node) => q.d * 0.62))
      // a little loose, so that it overshoots and settles
      .velocityDecay(0.2).alphaDecay(0.03).on('tick', () => paint.current()).stop();
    sim.current = s;
    if (!moves() || ready.current) s.tick(240);
    else if (seen.current) s.alpha(1).restart();
    ready.current = false;
    paint.current();
    return () => { s.stop(); };
  }, [nodes, pairs]);
  useLayoutEffect(() => paint.current());
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      if (!es[es.length - 1].isIntersecting) return;
      seen.current = true;
      if (moves() && !asked.settled) sim.current?.alpha(1).restart();
      io.disconnect();
    }, { threshold: 0.4 });
    io.observe(root.current!);
    return () => io.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const grab = useRef<{ n: Node; x: number; y: number; far: boolean } | null>(null);
  return (
    <div ref={root} className={`peak star${names ? ' named' : ''}`} style={{ height: H }} data-ring={ring.join()}
      onPointerDown={(e) => {
        const key = (e.target as Element).closest<HTMLElement>('.pk-one')?.dataset.key;
        const n = nodes.find((q) => q.key === key);
        if (n && e.pointerType === 'mouse' && e.button === 0) grab.current = { n, x: e.clientX, y: e.clientY, far: false };
      }}
      onPointerMove={(e) => {
        const g = grab.current;
        if (!g) return;
        if (!(e.buttons & 1)) { g.n.fx = g.n.fy = null; grab.current = null; sim.current?.alphaTarget(0); return; }
        if (!g.far && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
        if (!g.far) { g.far = true; root.current!.setPointerCapture(e.pointerId); sim.current?.alphaTarget(0.4).restart(); }
        const b = root.current!.getBoundingClientRect();
        g.n.fx = e.clientX - b.left - w / 2;
        g.n.fy = e.clientY - b.top - H / 2;
      }}
      onPointerUp={() => { const g = grab.current; if (g) { g.n.fx = g.n.fy = null; sim.current?.alphaTarget(0).alpha(0.8); } }}
      onClickCapture={(e) => { if (grab.current?.far) { e.stopPropagation(); e.preventDefault(); } grab.current = null; }}>
      <svg width={w} height={H} aria-hidden="true">
        <defs>
          <radialGradient id={`${id}s`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform={`scale(${Rx} ${Ry})`}><stop className="st-hot" offset="0.1" /><stop className="st-warm" offset="0.42" /><stop className="st-cold" offset="1" /></radialGradient>
          <clipPath id={`${id}c`}><path className="st-slice" /></clipPath>
        </defs>
        <g transform={`translate(${w / 2} ${H / 2})`}>
          <path className="st-scallop" />
          <path className="st-body" fill={`url(#${id}s)`} />
          <g clipPath={`url(#${id}c)`}><path className="st-own" /></g>
          <path className="st-spine" /><path className="st-line" />
        </g>
      </svg>
      <Me p={p} tall={tall} at={[w / 2, H / 2]} />
      <Ones kin={kin} d={face} asked={asked} busy={() => !!grab.current?.far} />
    </div>
  );
}
