/**
 * The ten most like a player, held to them on springs (2026-12-22): D3's
 * force-directed graph. The more alike, the shorter and stronger the line, and
 * two of the ten are joined where they are more like each other than either is
 * like the player. Pull anybody and the rest are tugged along; let go and it
 * settles again.
 */
import { forceCollide, forceLink, forceManyBody, forceRadial, forceSimulation } from 'd3';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Around } from '../../alike.ts';
import { apart } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { moves } from '../../spatial/core/calm.ts';
import { Bust } from '../../ui/Bust.tsx';
import type { Asked } from './ones.tsx';
import { lay, Ones, pose } from './ones.tsx';

interface Node { key: string; x: number; y: number; fx?: number | null; fy?: number | null; gap: number }
/** What is used of D3's simulation, which comes without types here. */
interface Sim { alpha: (v: number) => Sim; alphaTarget: (v: number) => Sim; restart: () => Sim; stop: () => Sim; tick: (n: number) => Sim }
interface Tie { source: Node; target: Node; gap: number; own: boolean }

export function Web({ w, p, near, asked }: { w: number; p: Ranked; near: Around; asked: Asked }) {
  const { kin, edge } = near;
  const { names, shown } = asked;
  const root = useRef<HTMLDivElement>(null);
  const H = asked.high;
  const tall = names ? 92 : 58;
  const d = names ? 46 : 32;
  const R = H / 2 - (names ? 52 : 26);
  /** The room is wider than it is high, and so is everything in it. */
  const wide = Math.min(1.7, (w / 2 - (names ? 88 : 24)) / R);
  const was = useRef(new Map<string, { x: number; y: number }>());
  const { nodes, ties } = useMemo(() => {
    const nodes: Node[] = [{ key: p.key, x: 0, y: 0, fx: 0, fy: 0, gap: 0 }, ...kin.map((k, i) => {
      const a = i * 2.4;
      return { key: k.r.key, x: Math.cos(a) * 12, y: Math.sin(a) * 12, ...was.current.get(k.r.key), gap: k.gap };
    })];
    const ties: Tie[] = kin.map((k, i) => ({ source: nodes[0], target: nodes[i + 1], gap: k.gap, own: true }));
    kin.forEach((a, i) => kin.slice(0, i).forEach((b, j) => {
      const g = apart(a.r.o!.s, b.r.o!.s);
      if (g < Math.min(a.gap, b.gap)) ties.push({ source: nodes[j + 1], target: nodes[i + 1], gap: g, own: false });
    }));
    return { nodes, ties };
  }, [p.key, kin]); // eslint-disable-line react-hooks/exhaustive-deps
  const far = (gap: number) => R * (0.3 + 0.7 * Math.min(1, gap / edge));

  const paint = useRef(() => {});
  paint.current = () => {
    const el = root.current;
    if (!el) return;
    const at = (n: Node) => [w / 2 + n.x * wide, H / 2 + n.y] as const;
    el.querySelectorAll('.wb-tie').forEach((e, i) => {
      const [a, b] = [at(ties[i].source), at(ties[i].target)];
      e.setAttribute('d', `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}`);
    });
    el.querySelectorAll<HTMLElement>('.pk-one').forEach((b, i) => {
      const n = nodes[i + 1];
      const [x, y] = at(n);
      const r = Math.hypot(n.x, n.y) || 1;
      lay(b, pose(x, y, 1, n.x / r, n.y / r, d), names);
      was.current.set(n.key, { x: n.x, y: n.y });
    });
  };
  const sim = useRef<Sim | null>(null);
  const seen = useRef(false);
  const ready = useRef(asked.settled);
  useLayoutEffect(() => {
    const s: Sim = forceSimulation(nodes)
      .force('far', forceRadial((n: Node) => far(n.gap)).strength((n: Node) => (n.gap ? 0.55 : 0)))
      .force('tie', forceLink(ties.filter((t) => !t.own)).distance((t: Tie) => Math.max(d * 1.7, far(t.gap) * 0.7)).strength(0.12))
      .force('apart', forceManyBody().strength(names ? -260 : -120))
      .force('room', forceCollide((n: Node) => (n.gap ? d * 0.86 : tall * 0.62)).iterations(2))
      .velocityDecay(0.32).alphaDecay(0.028).on('tick', () => paint.current()).stop();
    sim.current = s;
    if (!moves() || ready.current) s.tick(260);
    else if (seen.current) s.alpha(1).restart();
    ready.current = false;
    paint.current();
    return () => { s.stop(); };
  }, [nodes, ties, w]); // eslint-disable-line react-hooks/exhaustive-deps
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
  }, []);

  const grab = useRef<{ n: Node; x: number; y: number; far: boolean } | null>(null);
  const beside = (t: Tie) => t.source.key === shown || t.target.key === shown;
  return (
    <div ref={root} className={`peak web${names ? ' named' : ''}`} style={{ height: H }}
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
        if (!g.far) { g.far = true; root.current!.setPointerCapture(e.pointerId); sim.current?.alphaTarget(0.35).restart(); }
        const b = root.current!.getBoundingClientRect();
        g.n.fx = (e.clientX - b.left - w / 2) / wide;
        g.n.fy = e.clientY - b.top - H / 2;
      }}
      onPointerUp={() => { const g = grab.current; if (g) { g.n.fx = g.n.fy = null; sim.current?.alphaTarget(0); } }}
      onClickCapture={(e) => { if (grab.current?.far) { e.stopPropagation(); e.preventDefault(); } grab.current = null; }}>
      <svg width={w} height={H} aria-hidden="true">
        {ties.map((t) => <path key={`${t.source.key}${t.target.key}`} className={`wb-tie${t.own ? ' own' : ''}${beside(t) ? ' on' : ''}`} style={t.own ? { strokeWidth: 0.8 + 3.4 * (1 - Math.min(1, t.gap / edge)) ** 1.2 } : undefined} />)}
      </svg>
      <span className="pk-me" style={{ width: tall, height: tall, transform: `translate(${w / 2 - tall / 2}px, ${H / 2 - tall / 2}px)` }} aria-hidden="true"><Bust pid={p.o!.pid} name={p.name} tone="a" /></span>
      <Ones kin={kin} d={d} asked={asked} num busy={() => !!grab.current?.far} />
    </div>
  );
}
