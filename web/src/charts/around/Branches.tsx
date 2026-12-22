/**
 * What each of the ten is closest to the player on (2026-12-22): D3's radial
 * tree, drawn with a nib. All seven scores grow out of the player, thick where
 * they leave and thin at the end, and each of the ten hangs on the one where
 * the two of them are nearest. A score that nobody is nearest on is a short
 * twig, so the shape is always the player's own.
 */
import { cluster, hierarchy } from 'd3';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Around, Kin } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { SKILLS } from '../../out.ts';
import { moves } from '../../spatial/core/calm.ts';
import type { Follower } from '../../spatial/core/spring.ts';
import { follow } from '../../spatial/core/spring.ts';
import type { XY } from './ink.ts';
import { spark, stroke } from './ink.ts';
import type { Asked } from './ones.tsx';
import { among, faceOf, lay, Me, Ones, pose, useTags } from './ones.tsx';

interface Twig { name: string; k?: Kin; children?: Twig[] }
/** A knot of D3's tree, which comes without types here: how far round it is, and how far out. */
interface Knot { x: number; y: number; depth: number; data: Twig; parent: Knot | null; children?: Knot[]; each: (f: (n: Knot) => void) => void; leaves: () => Knot[]; links: () => { source: Knot; target: Knot }[] }
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function Branches({ w, p, near, asked }: { w: number; p: Ranked; near: Around; asked: Asked }) {
  const { kin } = near;
  const { names, shown, high: H } = asked;
  const root = useRef<HTMLDivElement>(null);
  const tall = names ? 112 : 66;
  const face = faceOf(near, names);
  const rank = among(near);
  const R = H / 2 - (names ? 62 : 24);
  const wide = Math.min(1.75, (w / 2 - (names ? 126 : 24)) / R);
  const at = (a: number, r: number): XY => [Math.sin(a) * r * wide, -Math.cos(a) * r];
  const tree = useMemo(() => {
    const made = hierarchy({ name: p.name, children: SKILLS.map((l) => ({ name: l.name, children: kin.filter((k) => k.near === l.i).map((k) => ({ name: k.r.name, k })) })) } satisfies Twig, (t: Twig) => (t.children?.length ? t.children : null));
    const t: Knot = cluster().size([2 * Math.PI, R]).separation((a: Knot, b: Knot) => (a.parent === b.parent && a.depth === 2 ? 1 : 1.25))(made);
    // how far out somebody is, is how far apart they are
    t.each((n) => { n.y = n.depth === 1 ? R * (n.children ? 0.5 : 0.56) : n.depth === 2 ? R * (0.84 + 0.16 * rank(n.data.k!)) : 0; });
    return t;
  }, [p.key, kin, R]); // eslint-disable-line react-hooks/exhaustive-deps
  const links = useMemo(() => tree.links(), [tree]);
  const knots = tree.children ?? [];
  const leaves = useMemo(() => tree.leaves().filter((n) => n.data.k), [tree]);
  /** Each score's name goes where it covers least: the faces, the player and the other names are all in the way. */
  const words = useMemo(() => {
    type Box = readonly [l: number, t: number, r: number, b: number];
    const over = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    const round = (x: number, y: number, r: number): Box => [x - r, y - r, x + r, y + r];
    const full: Box[] = [round(0, 0, tall / 2 + 4), ...leaves.map((n) => round(...at(n.x, n.y), face(n.data.k!) / 2 + 3)), ...knots.map((n) => round(...at(n.x, n.y), names ? 12 : 8))];
    // the strokes are in the way too: a few places along each
    const lines: Box[] = links.flatMap((l) => [0.3, 0.45, 0.6, 0.75, 0.9].map((u) => { const [a, b] = [at(l.source.x, l.source.y), at(l.target.x, l.target.y)]; return round(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 7); }));
    const [em, up] = names ? [8.6, 20] : [6.6, 15];
    return knots.map((b) => {
      const [x, y] = at(b.x, b.y);
      const long = b.data.name.length * em;
      const all = ([['middle', 0, -up], ['middle', 0, up], ['start', 13, 0], ['end', -13, 0], ['start', 7, -up * 0.8], ['end', -7, -up * 0.8], ['start', 7, up * 0.8], ['end', -7, up * 0.8]] as const).map(([side, dx, dy]) => {
        const l = x + dx - (side === 'middle' ? long / 2 : side === 'end' ? long : 0);
        const box: Box = [l, y + dy - up * 0.45, l + long, y + dy + up * 0.45];
        const out = Math.max(0, -w / 2 + 4 - box[0], box[2] - w / 2 + 4) * 40;
        return { side, x: dx, y: dy, box, bad: out + full.reduce((t, f) => t + 3 * over(box, f), 0) + 2.5 * lines.reduce((t, f) => t + over(box, f), 0) };
      });
      const best = all.reduce((a, q) => (q.bad < a.bad - 1 ? q : a));
      full.push(best.box);
      return best;
    });
  }, [tree, w, names]); // eslint-disable-line react-hooks/exhaustive-deps

  const tags = useTags(root, [kin, w, names]);
  const grow = useRef<Follower | null>(null);
  const paint = useRef((_: readonly number[]) => {});
  paint.current = ([g]) => {
    const el = root.current;
    if (!el) return;
    // the boughs first, then what hangs on them, and the faces as the ink arrives
    const bough = clamp(g / 48);
    const twig = clamp((g - 40) / 52);
    el.querySelectorAll('.br-ink').forEach((e, i) => {
      const { source: s, target: t } = links[i];
      const mid = (s.y + t.y) / 2;
      const thin = names ? 1 : 0.7;
      e.setAttribute('d', s.depth === 0
        ? stroke([0, 0], at(t.x, t.y * 0.45), at(t.x, t.y * 0.75), at(t.x, t.y), (t.children ? 22 : 13) * thin, (t.children ? 5 : 1.4) * thin, bough)
        : stroke(at(s.x, s.y), at(s.x, mid), at(t.x, mid), at(t.x, t.y), 6 * thin, 1.4 * thin, twig));
    });
    el.style.setProperty('--knot', clamp((bough - 0.7) / 0.3).toFixed(3));
    el.querySelectorAll<HTMLElement>('.pk-one').forEach((b) => {
      const n = leaves.find((q) => q.data.k!.r.key === b.dataset.key);
      if (!n) return;
      const [x, y] = at(n.x, n.y);
      const r = Math.hypot(x, y) || 1;
      const come = clamp((twig - 0.72) / 0.28);
      lay(b, pose(w / 2 + x, H / 2 + y, 0.4 + 0.6 * come, x / r, y / r, face(n.data.k!), tags.get(b.dataset.key!), w), names, x / r);
      b.style.opacity = come < 1 ? String(come) : '';
    });
  };
  const ready = useRef(!moves() || asked.settled);
  useLayoutEffect(() => {
    grow.current ??= follow([ready.current ? 100 : 0], (x) => paint.current(x), { pace: 3.4, near: 0.3 });
    paint.current(grow.current.now());
  });
  // somebody else's page: it grows again
  const whose = useRef(p.key);
  useEffect(() => {
    if (whose.current === p.key) return;
    whose.current = p.key;
    grow.current?.to([0], true);
    grow.current?.to([100]);
  }, [p.key]);
  useEffect(() => {
    const io = new IntersectionObserver((es) => { if (es[es.length - 1].isIntersecting) { grow.current?.to([100]); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(root.current!);
    return () => { io.disconnect(); grow.current?.stop(); grow.current = null; };
  }, []);
  const on = (n: Knot) => n.data.k?.r.key === shown || !!n.children?.some((c) => c.data.k?.r.key === shown);
  return (
    <div ref={root} className={`peak tree${names ? ' named' : ''}`} style={{ height: H }}>
      <svg width={w} height={H} aria-hidden="true">
        <g transform={`translate(${w / 2} ${H / 2})`}>
          {links.map((l) => <path key={`${l.target.depth}${l.target.data.name}`} className={`br-ink${on(l.target) ? ' on' : ''}${l.target.depth === 1 && !l.target.children ? ' bare' : ''}`} />)}
          {knots.map((b, n) => {
            const [x, y] = at(b.x, b.y);
            return <g key={b.data.name} className={`br-knot${on(b) ? ' on' : ''}${b.children ? '' : ' bare'}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}><path d={spark(names ? (b.children ? 11 : 7) : b.children ? 8 : 5)} /><text dy="0.35em" x={words[n].x} y={words[n].y} style={{ textAnchor: words[n].side }}>{b.data.name}</text></g>;
          })}
        </g>
      </svg>
      <Me p={p} tall={tall} at={[w / 2, H / 2]} />
      <Ones kin={kin} d={face} asked={asked} />
    </div>
  );
}
