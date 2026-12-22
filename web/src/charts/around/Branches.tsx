/**
 * What each of the ten is closest to the player on (2026-12-22): D3's radial
 * tree. A branch for every score that has somebody, and each of the ten at the
 * end of the one where the two of them are nearest. It grows out of the player.
 */
import { cluster, hierarchy, linkRadial } from 'd3';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Around, Kin } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { SKILLS } from '../../out.ts';
import { moves } from '../../spatial/core/calm.ts';
import { Bust } from '../../ui/Bust.tsx';
import type { Asked } from './ones.tsx';
import { lay, Ones, pose } from './ones.tsx';

interface Twig { name: string; k?: Kin; children?: Twig[] }
/** A knot of D3's tree, which comes without types here: how far round it is, and how far out. */
interface Knot { x: number; y: number; depth: number; data: Twig; parent: Knot | null; children?: Knot[]; each: (f: (n: Knot) => void) => void; leaves: () => Knot[]; links: () => { source: Knot; target: Knot }[] }

export function Branches({ w, p, near, asked }: { w: number; p: Ranked; near: Around; asked: Asked }) {
  const { kin, edge } = near;
  const { names, shown } = asked;
  const root = useRef<HTMLDivElement>(null);
  const H = names ? 480 : Math.min(410, w + 40);
  const tall = names ? 92 : 58;
  const d = names ? 44 : 32;
  const R = H / 2 - (names ? 56 : 28);
  const wide = Math.min(1.65, (w / 2 - (names ? 88 : 24)) / R);
  const tree = useMemo(() => {
    const made = hierarchy({ name: p.name, children: SKILLS.map((l) => ({ name: l.name, children: kin.filter((k) => k.near === l.i).map((k) => ({ name: k.r.name, k })) })).filter((b) => b.children.length) });
    // everybody the same way apart, and a little more between two branches
    const t: Knot = cluster().size([2 * Math.PI, R]).separation((a: Knot, b: Knot) => (a.parent === b.parent ? 1 : 1.5))(made);
    // how far out is how far apart they are
    t.each((n) => { n.y = n.depth === 1 ? R * 0.47 : n.depth === 2 ? R * (0.62 + 0.38 * Math.min(1, (n.data.k!.gap / edge) ** 1.5)) : 0; });
    return t;
  }, [p.key, kin, R]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (a: number, r: number) => [Math.sin(a) * r * wide, -Math.cos(a) * r] as const;
  const draw = linkRadial().angle((q: Knot) => q.x).radius((q: Knot) => q.y) as (l: { source: Knot; target: Knot }) => string;
  /** The curve D3 draws, in a room wider than it is high. */
  const curve = (l: (typeof links)[number]) => draw(l).replace(/(-?[\d.]+(?:e-?\d+)?),(-?[\d.]+(?:e-?\d+)?)/g, (_, x, y) => `${(Number(x) * wide).toFixed(1)},${Number(y).toFixed(1)}`);
  const links = tree.links();
  const [grown, grow] = useState(!moves());
  useEffect(() => {
    const io = new IntersectionObserver((es) => { if (es[es.length - 1].isIntersecting) { grow(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(root.current!);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    root.current!.querySelectorAll<HTMLElement>('.pk-one').forEach((b) => {
      const n = tree.leaves().find((q) => q.data.k?.r.key === b.dataset.key);
      if (!n) return;
      const [x, y] = at(n.x, n.y);
      const [ox, oy] = [Math.sin(n.x), -Math.cos(n.x)];
      lay(b, pose(w / 2 + x, H / 2 + y, 1, ox, oy, d), names);
    });
  });
  const on = (n: Knot) => n.data.k?.r.key === shown || !!n.children?.some((c) => c.data.k?.r.key === shown);
  return (
    <div ref={root} className={`peak tree${names ? ' named' : ''}${grown ? ' grown' : ''}`} style={{ height: H }}>
      <svg width={w} height={H} aria-hidden="true">
        <g transform={`translate(${w / 2} ${H / 2})`} key={p.key}>
          {links.map((l) => <path key={`${l.target.depth}${l.target.data.name}`} className={`tr-link d${l.target.depth}${on(l.target) ? ' on' : ''}`} d={curve(l)} pathLength={1} />)}
          {tree.children?.map((b) => {
            const [x, y] = at(b.x, b.y);
            // beside a branch that goes up or down, over one that goes across: clear of what grows on from it. A phone has no room beside
            const across = !names || Math.abs(x) > Math.abs(y);
            return <g key={b.data.name} className={`tr-knot${on(b) ? ' on' : ''}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}><circle r={3.5} /><text dy="0.35em" x={across ? 0 : x < 0 ? -10 : 10} y={across ? -14 : 0} style={{ textAnchor: across ? 'middle' : x < 0 ? 'end' : 'start' }}>{b.data.name}</text></g>;
          })}
        </g>
      </svg>
      <span className="pk-me" style={{ width: tall, height: tall, transform: `translate(${w / 2 - tall / 2}px, ${H / 2 - tall / 2}px)` }} aria-hidden="true"><Bust pid={p.o!.pid} name={p.name} tone="a" /></span>
      <Ones kin={kin} d={d} asked={asked} num />
    </div>
  );
}
