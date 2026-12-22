/**
 * A player on top of a hill, and the ten most like them round its slopes
 * (ui/Near.tsx, 2026-12-22). The heatmap's hill, asked another question: the
 * same sums and colours (hill.ts, ramp.ts), but what falls away from the top is
 * likeness. How far somebody stands from the middle is exact, and there is a
 * ring for every point to read it by; the height and the colour only say it
 * again. From above, and on phones, it is the same picture lying flat.
 *
 * It spreads out from under the player as it comes into view, and turns to
 * bring somebody to the front, or as it is dragged. Pressing somebody opens
 * them: they go up to the top, and the hill settles round them.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import type { Around } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { moves } from '../../spatial/core/calm.ts';
import type { Follower } from '../../spatial/core/spring.ts';
import { follow } from '../../spatial/core/spring.ts';
import { Bust } from '../../ui/Bust.tsx';
import { hills, pile, planOf } from '../heat.ts';
import { inkAt, useStrip } from './Hill.tsx';
import { between, slopeAt, terraces } from './hill.ts';
import { useHeatSeat } from './seat.tsx';
import './peak.css';

/** The hill's own ground: 1 is as far out as anybody stands. */
const PLAN = planOf(-1.12, 1.12, -1.12, 1.12, 2.24 / 46);
/** Where it is cut: finely, so that it is a slope and not a flight of steps. */
const CUTS = Array.from({ length: 22 }, (_, i) => 0.05 + i * 0.042);
/** Every so many of them is drawn as a line. */
const LINED = 3;
/** The strip as far as its strongest colour: past that it goes dark on paper and pale on ink, and the player is to stand on the strongest. */
const RICH = 0.74;
/** How far it lies back, in degrees, and how high the top is, as a share of its radius. */
const LIE = 60;
const HIGH = 0.6;
/** Nobody stands straight behind the player: the first is this far round from the front. */
const ASIDE = 18;
const rad = (d: number) => (d * Math.PI) / 180;
const pc = (v: number) => (v / 1.12) * 50 + 50;
const un = (v: number) => ((v - 50) / 50) * 1.12;
type XY = readonly [number, number];
/**
 * Three ways to show it, for Grace to choose from (2026-12-22):
 * orbit: the player is the sun, and each of the ten goes round on a ring of their own;
 * hill: each of the ten is a layer of it, and only whoever is asked about shows their face;
 * both: the ten stand on the slope, as far from the middle as they are apart.
 * The first two go by order, the most alike innermost, and leave the number to be read.
 */
export type NearLook = 'orbit' | 'hill' | 'both';
/** Round the sun in this many seconds. */
const ROUND = 150;

/** A wide hill under the player with a peak on it, and the slope swelling a little under each of the ten. */
function fieldOf(kin: readonly XY[], look: NearLook): Float32Array {
  const f = pile([
    ...hills([{ x: 0, y: 0, w: 1 }], PLAN, look === 'hill' ? 0.42 : 0.36), ...hills([{ x: 0, y: 0, w: 0.5 }], PLAN, 0.15), ...hills(kin.map(([x, y]) => ({ x, y, w: look === 'hill' ? 0.012 : 0.1 })), PLAN, 0.17),
  ], PLAN, new Float32Array(PLAN.cols * PLAN.rows));
  const top = f.reduce((a, b) => Math.max(a, b), 0);
  return f.map((v) => v / top);
}
const TURN = Array.from({ length: 61 }, (_, i): XY => [Math.cos((i * Math.PI) / 30), Math.sin((i * Math.PI) / 30)]);
const line = (pts: readonly XY[]) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function Peak({ w, p, near, look, shown, front, held, names, onPoint, onLeave, onKey, onSelect }: {
  w: number; p: Ranked; near: Around; look: NearLook;
  /** Somebody is pointed at: the orbits wait. */
  held: boolean;
  /** Whoever is set beside the player: their orbit is drawn, and the line up to the top. */
  shown: string;
  /** Whoever it has turned to. */
  front: string | null;
  /** There is room for everybody's name. */
  names: boolean;
  onPoint: (key: string) => void; onLeave: () => void; onKey: (key: string) => void; onSelect: (key: string) => void;
}) {
  const { kin, edge } = near;
  const id = useId();
  const sun = look === 'orbit';
  // a phone's heatmaps lie flat, and so does the hill; orbits are no heatmap
  const flat = useHeatSeat() === 'above' && !sun;
  const strip = useStrip();
  const root = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLSpanElement>(null);
  const go = useRef<Follower | null>(null);

  // room for a name at either end, and over whoever stands at the back
  const side = names ? (sun ? 88 : 74) : 20;
  const R = Math.min(w / 2 - side, flat ? 190 : 330);
  const [cl, sl] = flat ? [1, 0] : [Math.cos(rad(sun && !names ? 38 : LIE)), Math.sin(rad(sun && !names ? 38 : LIE))];
  const top = sun ? 0 : HIGH;
  const tall = sun ? (names ? 104 : 54) : names ? 82 : flat ? 46 : 60;
  const size = (gap: number) => (names ? (look === 'hill' ? 54 : sun ? 44 : 50 - 14 * (gap / edge)) : look === 'hill' ? 40 : 32);
  const lip = names ? 62 : 24;
  const cy = Math.round(Math.max(R * cl + lip, flat || sun ? 0 : R * top * sl + tall + 6));
  const H = Math.round(cy + R * cl + lip);

  // the innermost clears the player
  const from = sun || !names ? 0.36 : 0.27;
  const spots = useMemo(() => new Map<string, XY>([[p.key, [0, 0]], ...kin.map((k, n) => {
    if (look === 'both') return [k.r.key, [k.x / edge, k.y / edge]] as [string, XY];
    // by order: a ring each, evenly out from the middle. Whoever comes next is a third of the way round, so nobody crowds anybody
    const [r, a] = [from + ((0.98 - from) * n) / (kin.length - 1), Math.PI / 2 + ((n * 3) % kin.length) * ((2 * Math.PI) / kin.length)];
    return [k.r.key, [r * Math.cos(a), r * Math.sin(a)]] as [string, XY];
  })]), [p.key, kin, edge, look, from]);
  const field = useMemo(() => fieldOf([...spots.values()].slice(1), look), [spots, look]);
  /** The lines round the middle: a ring for every half point, or one for each of the ten. */
  const rings = useMemo(() => {
    if (look !== 'both') return [...spots.values()].slice(1).map(([x, y]) => Math.hypot(x, y));
    const n = [];
    for (let r = 0.5; r <= edge + 0.01; r += 0.5) n.push(r / edge);
    return n;
  }, [edge, look, spots]);
  // from one player's hill to the next: `k` runs a hundred on for every new one
  const on = useRef({ from: field, to: field, now: field, start: 0, end: 0, cut: null as null | { of: Float32Array; steps: ReturnType<typeof terraces> }, was: new Map<string, XY>(), at: spots });
  const seen = useRef(!moves());
  /** How far the orbits have gone round by themselves, in degrees. */
  const drift = useRef(0);
  const drawn = useRef('');
  const pulled = useRef<{ x: number; turn: number; far: boolean } | null>(null);

  /** How one of the ten, their face and their name are set down with everything turned this far, and how near the front that is. Only finished pictures slide: the page never has to work out its layout again. */
  const pose = (spot: XY, i: number, turn: number, up: number): [one: string, bust: string, name: string, near: number] => {
    const [c, s] = [Math.cos(rad(turn)), Math.sin(rad(turn))];
    const [ux, uy] = [spot[0] * c - spot[1] * s, spot[0] * s + spot[1] * c];
    const far = Math.hypot(ux, uy) || 1;
    // the name on the outside of them, whichever side that is by now
    const [ox, oy, d] = [ux / far, uy / far, size(kin[i].gap) / 2];
    return [
      `translate3d(${(w / 2 + R * ux).toFixed(2)}px, ${(cy + R * (uy * cl - up * top * sl)).toFixed(2)}px, 0)`,
      sun ? `scale(${(1 + 0.2 * uy).toFixed(3)})` : 'none',
      `translate(${(ox * (d + 9)).toFixed(1)}px, ${(oy * (d + 20)).toFixed(1)}px) translate(${(50 * ox - 50).toFixed(1)}%, -50%)`,
      uy,
    ];
  };
  /** In front of the player, or behind. */
  const deep = (b: HTMLElement, near: number) => {
    const z = String(20 + Math.round(near * 10));
    if (b.style.zIndex !== z) b.style.zIndex = z;
  };

  const paint = useRef((_: readonly number[]) => {});
  paint.current = ([open, aimed, k]) => {
    const turn = aimed + drift.current;
    const el = root.current;
    if (!el) return;
    const f = on.current;
    const t = f.end > f.start ? clamp((k - f.start) / (f.end - f.start)) : 1;
    f.now = between(f.from, f.to, t);
    if (f.cut?.of !== f.now) f.cut = { of: f.now, steps: terraces(f.now, CUTS, PLAN) };
    const [c, s, q] = [Math.cos(rad(turn)), Math.sin(rad(turn)), clamp(open / 100)];
    const at = (x: number, y: number, up: number): XY => [w / 2 + R * (x * c - y * s), cy + R * ((x * s + y * c) * cl - up * top * sl)];
    const high = (x: number, y: number) => slopeAt(f.now, pc(x), pc(y), PLAN) * q;
    /** What is nearest to the player comes out from under them first. */
    const out = (late: number) => clamp(q * 1.6 - 0.6 * late);
    const set = (sel: string, d: string) => el.querySelector(sel)!.setAttribute('d', d);
    const mound = el.querySelector('.pk-hill');
    if (mound) f.cut.steps.forEach((rs, i) => {
      const o = out(1 - i / (CUTS.length - 1));
      const up = ((CUTS[i] - 0.04) / 0.92) * q;
      mound.children[i].setAttribute('d', rs.map((ring) => `${line(ring.map(([a, b]) => at(un(a) * o, un(b) * o, up)))}Z`).join(''));
    });
    const grown = out(1);
    const laid = (r: number) => line(TURN.map(([a, b]) => at(a * r * grown, b * r * grown, high(a * r, b * r))));
    // a circle turned is the same circle: orbits are drawn again only when they grow, or another is asked about
    const same = `${q} ${w} ${rings.join()} ${shown}`;
    const fresh = !sun || drawn.current !== same;
    drawn.current = same;
    if (fresh) {
      el.querySelectorAll('.pk-ring').forEach((e, i) => e.setAttribute('d', laid(rings[i])));
      el.querySelectorAll('.pk-layer').forEach((e, i) => e.setAttribute('d', `${laid(rings[rings.length - 1 - i])}Z`));
    }
    // its number stays in the gap between two of the ten while the hill turns under it
    el.querySelectorAll<SVGTextElement>('.pk-far').forEach((e, i) => {
      const [a, r] = [rad(90 - (flat ? 0 : ASIDE) - 180 / kin.length - turn), (i + 1) / edge];
      const [x, y] = at(r * grown * Math.cos(a), r * grown * Math.sin(a), high(r * Math.cos(a), r * Math.sin(a)));
      e.setAttribute('x', x.toFixed(1));
      e.setAttribute('y', (y + 4).toFixed(1));
    });

    /** Where somebody is by now, on the ground. */
    const place = (key: string, late: number): XY => {
      const [a, b] = [f.was.get(key) ?? [0, 0], f.at.get(key) ?? [0, 0]];
      const o = out(late);
      return [(a[0] + (b[0] - a[0]) * t) * o, (a[1] + (b[1] - a[1]) * t) * o];
    };
    let held: XY | null = null;
    el.querySelectorAll<HTMLElement>('.pk-one').forEach((b, i) => {
      const spot = place(b.dataset.key!, i / kin.length);
      const [one, bust, name, uy] = pose(spot, i, turn, high(...spot));
      b.style.transform = one;
      (b.firstElementChild as HTMLElement).style.transform = bust;
      if (names) (b.lastElementChild as HTMLElement).style.transform = name;
      deep(b, uy);
      if (b.dataset.key === shown) held = spot;
    });
    const me = place(p.key, 0);
    const [mx, my] = at(me[0], me[1], high(...me));
    face.current!.style.transform = `translate3d(${(mx - tall / 2).toFixed(1)}px, ${(my - (flat || sun ? tall / 2 : tall - 4)).toFixed(1)}px, 0)`;
    const h = held as XY | null;
    if (fresh) set('.pk-lit', h ? laid(Math.hypot(...h) / (grown || 1)) : '');
    if (!sun) set('.pk-tie', h ? line(Array.from({ length: 17 }, (_, i) => { const [x, y] = [h[0] * (i / 16), h[1] * (i / 16)]; return at(x, y, high(x, y)); })) : '');
  };

  /**
   * Round they go, slowly, while they can be seen and nobody is asking about
   * one of them. The browser is given the whole way round at once and plays it
   * by itself, so the page does no work while they turn. Anything else that
   * moves them stops it first (`halt`), and it goes on from there.
   */
  const rolling = useRef<{ list: Animation[]; depth: number } | null>(null);
  const inView = useRef(false);
  const soon = useRef(0);
  const halt = () => {
    clearTimeout(soon.current);
    const r = rolling.current;
    if (!r) return;
    rolling.current = null;
    clearInterval(r.depth);
    drift.current = (drift.current + (Number(r.list[0]?.currentTime ?? 0) * 360) / (ROUND * 1000)) % 360;
    r.list.forEach((a) => a.cancel());
    if (go.current) paint.current(go.current.now());
  };
  const roll = useRef(() => {});
  roll.current = () => {
    if (rolling.current || !sun || held || !inView.current || !seen.current || !go.current || !moves()) return;
    const from = go.current.now()[1] + drift.current;
    const list: Animation[] = [];
    const ones = [...root.current!.querySelectorAll<HTMLElement>('.pk-one')];
    ones.forEach((b, n) => {
      const spot = spots.get(b.dataset.key!)!;
      const way = Array.from({ length: 91 }, (_, q) => pose(spot, n, from + q * 4, 0));
      const run = (e: Element, k: 0 | 1 | 2) => list.push(e.animate(way.map((v) => ({ transform: v[k] })), { duration: ROUND * 1000, iterations: Infinity }));
      run(b, 0);
      run(b.firstElementChild!, 1);
      if (names) run(b.lastElementChild!, 2);
    });
    const depth = window.setInterval(() => {
      const turn = from + (Number(list[0].currentTime ?? 0) * 360) / (ROUND * 1000);
      ones.forEach((b, n) => deep(b, pose(spots.get(b.dataset.key!)!, n, turn, 0)[3]));
    }, 300);
    rolling.current = { list, depth };
  };
  /** Once whatever is moving now has come to rest. */
  const later = () => { clearTimeout(soon.current); soon.current = window.setTimeout(() => roll.current(), 900); };
  useEffect(() => {
    if (!sun) return;
    const io = new IntersectionObserver((es) => {
      inView.current = es[es.length - 1].isIntersecting;
      if (inView.current) later();
      else halt();
    });
    io.observe(root.current!);
    return () => { io.disconnect(); halt(); };
  }, [sun]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (held) halt(); else if (sun) later(); }, [held, sun]); // eslint-disable-line react-hooks/exhaustive-deps

  const i = Math.max(0, kin.findIndex((k) => k.r.key === front));
  const [fx, fy] = spots.get(kin[i].r.key)!;
  const facing = (flat ? 0 : ASIDE) + 90 - (Math.atan2(fy, fx) * 180) / Math.PI;
  const aim = useRef(facing);
  useLayoutEffect(() => {
    const f = on.current;
    if (f.at !== spots) {
      const k = go.current?.now()[2] ?? 0;
      const t = f.end > f.start ? clamp((k - f.start) / (f.end - f.start)) : 1;
      // everybody goes on from where they were standing, and whoever is new comes out from under the player
      const now = (key: string): XY => { const [a, b] = [f.was.get(key) ?? [0, 0], f.at.get(key) ?? [0, 0]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
      f.was = new Map([...spots.keys()].map((key) => [key, now(key)]));
      f.at = spots;
      f.from = f.now;
      f.to = field;
      f.start = k;
      f.end += 100;
    }
  }, [spots, field]);
  useLayoutEffect(() => {
    go.current ??= follow([seen.current ? 100 : 0, seen.current ? facing : facing - 80, on.current.end], (x) => paint.current(x), { pace: 8 });
    halt();
    const now = go.current.now();
    // the short way round
    const to = facing - drift.current;
    aim.current = now[1] + ((((to - now[1]) % 360) + 540) % 360) - 180;
    if (seen.current) go.current.to([100, aim.current, on.current.end]);
    else paint.current(now);
    if (sun) later();
  }, [facing, front, spots, w, flat]);
  // set beside the player where they stand, turning or not
  useLayoutEffect(() => { if (go.current) paint.current(go.current.now()); });
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      if (!es[es.length - 1].isIntersecting) return;
      seen.current = true;
      go.current?.to([100, aim.current, on.current.end]);
      io.disconnect();
    }, { threshold: 0.4 });
    io.observe(root.current!);
    return () => { io.disconnect(); go.current?.stop(); go.current = null; };
  }, []);

  const drag = flat ? {} : {
    onPointerDown: (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && e.button === 0) pulled.current = { x: e.clientX, turn: go.current!.now()[1], far: false }; },
    onPointerMove: (e: React.PointerEvent) => {
      const d = pulled.current;
      if (!d) return;
      if (!(e.buttons & 1)) { pulled.current = null; return; }
      if (!d.far && Math.abs(e.clientX - d.x) < 4) return;
      if (!d.far) { d.far = true; halt(); d.turn = go.current!.now()[1]; root.current!.setPointerCapture(e.pointerId); onLeave(); }
      aim.current = d.turn - ((e.clientX - d.x) / R) * 57;
      go.current!.to([100, aim.current, on.current.end], true);
    },
    // letting go of the hill is not pressing whoever is under the pointer
    onPointerUp: () => { if (pulled.current?.far && sun) later(); },
    onClickCapture: (e: React.MouseEvent) => { if (pulled.current?.far) { e.stopPropagation(); e.preventDefault(); } pulled.current = null; },
  };
  return (
    <div ref={root} className={`peak ${look}${flat ? ' flat' : ''}${names ? ' named' : ''}`} style={{ height: H }} {...drag}>
      <svg width={w} height={H} aria-hidden="true">
        <defs>
          <radialGradient id={`${id}s`}><stop offset="0.4" className="pk-shade" stopOpacity="0.22" /><stop offset="1" className="pk-shade" stopOpacity="0" /></radialGradient>
          {CUTS.map((_, n) => (
            <linearGradient key={n} id={`${id}${n}`} x1="0.12" y1="0" x2="0.78" y2="1" style={{ '--c': inkAt(strip, (RICH * n) / (CUTS.length - 1)) } as React.CSSProperties}>
              <stop className="pk-sun" offset="0" /><stop className="pk-own" offset="0.5" /><stop className="pk-lee" offset="1" />
            </linearGradient>
          ))}
          <radialGradient id={`${id}g`}>{[0, 0.35, 1].map((v, n) => <stop key={v} offset={v} style={{ stopColor: inkAt(strip, RICH * [1, 0.7, 0.3][n]), stopOpacity: [0.95, 0.4, 0][n] }} />)}</radialGradient>
          <linearGradient id={`${id}o`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={cy - R * cl} y2={cy + R * cl}><stop className="pk-back" offset="0" /><stop className="pk-fore" offset="1" /></linearGradient>
        </defs>
        {sun && <ellipse cx={w / 2} cy={cy} rx={R * 0.62} ry={R * 0.62 * cl} fill={`url(#${id}g)`} />}
        {!flat && !sun && <ellipse cx={w / 2 + R * 0.03} cy={cy + R * 0.07} rx={R * 0.8} ry={R * 0.8 * cl} fill={`url(#${id}s)`} />}
        {!sun && <g className="pk-hill">{CUTS.map((v, n) => <path key={v} className={n % LINED === 0 ? 'lined' : undefined} fill={`url(#${id}${n})`} style={{ fillOpacity: Math.min(1, 0.2 + n * 0.12) }} />)}</g>}
        {look !== 'hill' && rings.map((r, n) => <path key={n} className={`pk-ring${look !== 'both' || n % 2 ? ' whole' : ''}`} stroke={sun ? `url(#${id}o)` : undefined} />)}
        {look === 'both' && rings.filter((_, n) => n % 2).map((_, n) => <text key={n} className="pk-far">{n + 1}</text>)}
        {look === 'hill' && [...kin].reverse().map((k) => <path key={k.r.key} className={`pk-layer${k.r.key === shown ? ' on' : ''}`} onPointerEnter={() => { if (!pulled.current?.far) onPoint(k.r.key); }} onPointerLeave={onLeave} onClick={() => onSelect(k.r.key)} />)}
        <path className="pk-lit" /><path className="pk-tie" />
      </svg>
      <span ref={face} className="pk-me" style={{ width: tall, height: tall }} aria-hidden="true"><Bust pid={p.o!.pid} name={p.name} tone="a" /></span>
      {kin.map((k) => (
        <button key={k.r.key} type="button" className={`pk-one${k.r.key === shown ? ' on' : ''}`} data-key={k.r.key} style={{ '--d': `${Math.round(size(k.gap))}px` } as React.CSSProperties}
          onPointerEnter={() => { if (!pulled.current?.far) onPoint(k.r.key); }} onPointerLeave={onLeave} onClick={() => onSelect(k.r.key)}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onKey(k.r.key); }} onBlur={onLeave}>
          <Bust pid={k.r.o!.pid} name={k.r.name} />
          <span className={names ? 'pk-name' : 'sr'}>{k.r.name.replace(/ (?=\S+$)/, '\n')}{look !== 'both' && names && <small className="num"> {k.gap.toFixed(1)}</small>} <span className="sr">{k.gap.toFixed(1)} points a score apart</span></span>
        </button>
      ))}
    </div>
  );
}
