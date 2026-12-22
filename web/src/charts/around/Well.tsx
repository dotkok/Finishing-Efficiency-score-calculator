/**
 * The ten most like a player in orbit round them, with weight (2026-12-22).
 * A level one looked flat to Grace, as if the player in the middle had no
 * gravity: so here they bend the sheet everybody goes round on, and the most
 * alike goes round deepest in it. The sheet is lines and no surface, and each
 * of the ten draws a comma of ink behind them, so which way they go is seen
 * even when they stand still.
 *
 * It begins level. The player drops onto it, it gives, and the ten are drawn
 * in and caught one after another. Then they go round slowly by themselves,
 * played by the browser so the page does no work, and wait while anybody is
 * pointed at. Dragging turns it, and tips it to be seen from higher or lower.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import type { Around } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { moves } from '../../spatial/core/calm.ts';
import type { Follower } from '../../spatial/core/spring.ts';
import { follow } from '../../spatial/core/spring.ts';
import type { XY } from './ink.ts';
import { line } from './ink.ts';
import type { Asked, Pose } from './ones.tsx';
import { faceOf, lay, Me, Ones, pose, useTags } from './ones.tsx';

const rad = (d: number) => (d * Math.PI) / 180;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Once round, in seconds. */
const ROUND = 140;
/** The eye, in radii: near enough for the front to be bigger than the back. */
const EYE = 3.3;
/** The edge of the sheet, and how far down the middle of it goes. */
const RIM = 1.17;
const DEEP = 0.5;
const sag = (r: number) => DEEP / (1 + (r / 0.33) ** 2);
/** How far under the edge the sheet is, this far out. */
const down = (r: number) => sag(r) - sag(RIM);
/** The first is this far round from the front, so nobody stands straight behind the player. */
const ASIDE = 20;
const RINGS = Array.from({ length: 13 }, (_, i) => 0.15 + (RIM - 0.15) * (i / 12) ** 1.15);
/** How much of the way round the ink trails behind them, in degrees. */
const TRAIL = 78;
/** A comma of ink on a circle `r` across: nothing where it begins, broad where they are. It is drawn once, lying flat, and only ever turned. */
const comma = (r: number, fat: number) => {
  const at = (u: number, out: number): XY => { const a = rad(-TRAIL + (TRAIL - 3) * u); return [Math.cos(a) * (r + out * (fat / 2) * u ** 1.5), Math.sin(a) * (r + out * (fat / 2) * u ** 1.5)]; };
  const us = Array.from({ length: 25 }, (_, i) => i / 24);
  return `${line([...us.map((u) => at(u, 1)), ...us.reverse().map((u) => at(u, -1))])}Z`;
};

export function Well({ w, p, near, asked }: { w: number; p: Ranked; near: Around; asked: Asked }) {
  const { kin } = near;
  const { names, shown, front, held } = asked;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const R = Math.min(w / 2 - (names ? 86 : 22), 320) / 1.12;
  const tall = names ? 108 : 60;
  const face = faceOf(near, names);
  const d = (k: (typeof kin)[number]) => Math.round(face(k) * 0.86);
  const wide = useMemo(() => new Map(kin.map((k) => [k.r.key, d(k)])), [kin, names]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = R * (names ? 0.5 : 0.74) + (names ? 58 : 18);
  const H = asked.high;
  const cy = Math.round(over + Math.max(0, H - over - R * (names ? 1.03 : 1.22) - 6) / 2);
  /** How far it lies back, and whatever turns it: by hand, by the arrows, by itself. */
  const lie = useRef(names ? 52 : 38);
  const drift = useRef(0);
  const [start, end] = [names ? 0.42 : 0.46, 1];

  const spots = useMemo(() => new Map<string, XY>([[p.key, [0, 0]], ...kin.map((k, n) => {
    // a ring each by order, and whoever comes next a third of the way round, so nobody crowds anybody
    const [r, a] = [start + ((end - start) * n) / (kin.length - 1), Math.PI / 2 + ((n * 3) % kin.length) * ((2 * Math.PI) / kin.length)];
    return [k.r.key, [r * Math.cos(a), r * Math.sin(a)]] as [string, XY];
  })]), [p.key, kin]); // eslint-disable-line react-hooks/exhaustive-deps
  const radii = useMemo(() => kin.map((k) => Math.hypot(...spots.get(k.r.key)!)), [kin, spots]);

  const tags = useTags(root, [kin, w, names]);
  /** Where a place on the sheet is seen, and how big things are there. */
  const seen = (x: number, y: number, under: number): [x: number, y: number, size: number] => {
    const [c, s] = [Math.cos(rad(lie.current)), Math.sin(rad(lie.current))];
    const q = EYE / (EYE - (y * s - under * c));
    return [w / 2 + R * x * q, cy + R * (y * c + under * s) * q, q];
  };
  const turned = ([x, y]: XY, t: number): XY => { const [c, s] = [Math.cos(rad(t)), Math.sin(rad(t))]; return [x * c - y * s, x * s + y * c]; };
  const poseAt = (key: string, spot: XY, t: number, dip = 1): { pose: Pose; y: number } => {
    const [x, y] = turned(spot, t);
    const r = Math.hypot(x, y) || 1;
    const [px, py, q] = seen(x, y, r > RIM ? 0 : down(r) * dip);
    // the name stands on the outside of them, whichever side that is by now: the only side nobody else is on
    return { pose: pose(px, py, q, x / r, y / r, wide.get(key) ?? 40, tags.get(key), w), y };
  };
  /** Somebody's trail, lying on the sheet and turned to where they are: the same sum as `seen`, left to the browser (rotateX is the tilt, translateZ how far down). */
  const trailAt = (spot: XY, t: number, dip = 1) => `rotateX(${lie.current.toFixed(2)}deg) translateZ(${(-down(Math.hypot(...spot)) * dip * R).toFixed(2)}px) rotateZ(${((Math.atan2(spot[1], spot[0]) * 180) / Math.PI + t).toFixed(2)}deg)`;
  const deep = (b: HTMLElement, y: number) => { const z = String(20 + Math.round(y * 12)); if (b.style.zIndex !== z) b.style.zIndex = z; };

  // `open` runs once, from the level sheet to the ten in orbit; `go` is the turn, and from one player to the next
  const open = useRef<Follower | null>(null);
  const go = useRef<Follower | null>(null);
  const on = useRef({ was: new Map<string, XY>(), at: spots, start: 0, end: 0 });
  const begun = useRef(!moves() || asked.settled);
  const drawn = useRef('');
  const pulled = useRef<{ x: number; y: number; turn: number; lie: number; far: boolean } | null>(null);

  const paint = useRef(() => {});
  paint.current = () => {
    const el = root.current;
    if (!el || !go.current || !open.current) return;
    const o = open.current.now()[0] / 100;
    const [aim, k] = go.current.now();
    const f = on.current;
    const t = f.end > f.start ? clamp((k - f.start) / (f.end - f.start)) : 1;
    const turn = aim + drift.current;
    // they fall faster and faster, and the sheet gives, swings a little and settles
    const fall = 1 - clamp(o / 0.36) ** 2;
    const x = clamp((o - 0.34) / 0.6);
    const dip = o > 0.995 ? 1 : 1 - Math.exp(-4.6 * x) * Math.cos(8.5 * x);
    const set = (sel: string, v: string) => el.querySelector(sel)!.setAttribute('d', v);
    const ring = (r: number) => line(Array.from({ length: 65 }, (_, i) => { const a = (i * Math.PI) / 32; const [px, py] = seen(r * Math.cos(a), r * Math.sin(a), down(r) * dip); return [px, py] as const; }));
    // the sheet is the same however it is turned: it is drawn again only while it gives, or is tipped
    const same = `${dip} ${lie.current} ${w}`;
    if (drawn.current !== same) {
      drawn.current = same;
      set('.wl-net', RINGS.map(ring).join('') + Array.from({ length: 36 }, (_, i) => { const a = (i * Math.PI) / 18; return line(RINGS.map((r) => { const [px, py] = seen(r * Math.cos(a), r * Math.sin(a), down(r) * dip); return [px, py] as const; })); }).join(''));
    }
    let held: XY | null = null;
    const tails = el.querySelectorAll<SVGElement>('.wl-trail');
    el.querySelectorAll<HTMLElement>('.pk-one').forEach((b, i) => {
      const key = b.dataset.key!;
      const [a, c] = [f.was.get(key) ?? [0, 0], f.at.get(key) ?? [0, 0]];
      // caught: from outside the sheet, round and in
      const late = (1 - clamp((o - 0.36 - 0.02 * i) / 0.36)) ** 2;
      const spot = turned([(a[0] + (c[0] - a[0]) * t) * (1 + 0.9 * late), (a[1] + (c[1] - a[1]) * t) * (1 + 0.9 * late)], -170 * late);
      const at = poseAt(key, spot, turn, dip);
      lay(b, at.pose, names);
      const tail = tails[i];
      tail.style.transform = trailAt(spots.get(key)!, turn, dip);
      // the ink runs once they have been caught
      tail.style.opacity = String(t < 1 ? 0 : clamp(1 - late * 6));
      b.style.opacity = late > 0.001 ? String(clamp(1.15 - late * 1.5)) : '';
      deep(b, at.y);
      if (key === shown && late < 0.05) held = turned(spot, turn);
    });
    // the player rests on the bottom of it
    const [ma, mc] = [f.was.get(p.key) ?? [0, 0], [0, 0]];
    const me = turned([ma[0] + (mc[0] - ma[0]) * t, ma[1] + (mc[1] - ma[1]) * t], turn);
    const [mx, my] = seen(me[0], me[1], down(Math.hypot(...me)) * dip);
    el.querySelector<HTMLElement>('.pk-me')!.style.transform = `translate3d(${(mx - tall / 2).toFixed(1)}px, ${(my - tall * 0.72 - fall * R * 1.1).toFixed(1)}px, 0)`;
    const h = held as XY | null;
    // the pull: from them down the slope to the player
    set('.wl-pull', h ? line(Array.from({ length: 15 }, (_, i) => { const n = 1 - i / 14; const [px, py] = seen(h[0] * n, h[1] * n, down(Math.hypot(h[0] * n, h[1] * n)) * dip); return [px, py] as const; })) : '');
  };

  // ── what turns it ─────────────────────────────────────────────────────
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
    paint.current();
  };
  const roll = useRef(() => {});
  roll.current = () => {
    if (rolling.current || held || pulled.current?.far || !inView.current || !begun.current || !go.current || !moves()) return;
    // still falling, or turning: a little later
    if ((open.current?.now()[0] ?? 0) < 99.5) { later(400); return; }
    const from = go.current.now()[0] + drift.current;
    const ones = [...root.current!.querySelectorAll<HTMLElement>('.pk-one')];
    const list: Animation[] = [];
    const once = { duration: ROUND * 1000, iterations: Infinity };
    const tails = root.current!.querySelectorAll('.wl-trail');
    ones.forEach((b, i) => {
      const key = b.dataset.key!;
      const name = b.lastElementChild as HTMLElement;
      const way = Array.from({ length: 91 }, (_, q) => poseAt(key, spots.get(key)!, from + q * 4).pose);
      const run = (e: Element, k: 0 | 1 | 2) => list.push(e.animate(way.map((v) => ({ transform: v[k] })), once));
      run(b, 0);
      run(b.firstElementChild!, 1);
      if (names) run(name, 2);
      list.push(tails[i].animate([{ transform: trailAt(spots.get(key)!, from) }, { transform: trailAt(spots.get(key)!, from + 360) }], once));
    });
    const depth = window.setInterval(() => {
      const t = from + (Number(list[0].currentTime ?? 0) * 360) / (ROUND * 1000);
      ones.forEach((b) => deep(b, turned(spots.get(b.dataset.key!)!, t)[1]));
    }, 300);
    rolling.current = { list, depth };
    root.current!.querySelector('.wl-pull')!.setAttribute('d', '');
  };
  const later = (ms = 900) => { clearTimeout(soon.current); soon.current = window.setTimeout(() => roll.current(), ms); };

  const i = Math.max(0, kin.findIndex((k) => k.r.key === front));
  const [fx, fy] = spots.get(kin[i].r.key)!;
  const facing = ASIDE + 90 - (Math.atan2(fy, fx) * 180) / Math.PI;
  useLayoutEffect(() => {
    open.current ??= follow([begun.current ? 100 : 0], () => paint.current(), { pace: 2.7, near: 0.2 });
    go.current ??= follow([facing, 0], () => paint.current(), { pace: 7 });
    halt();
    const f = on.current;
    const [turn, k] = go.current.now();
    if (f.at !== spots) {
      const t = f.end > f.start ? clamp((k - f.start) / (f.end - f.start)) : 1;
      // everybody goes on from where they were; whoever is new comes out from the player
      const now = (key: string): XY => { const [a, b] = [f.was.get(key) ?? [0, 0], f.at.get(key) ?? [0, 0]]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
      const was = new Map([...spots.keys()].map((key) => [key, now(key)]));
      Object.assign(f, { was, at: spots, start: k, end: f.end + 100 });
    }
    // the short way round
    const to = facing - drift.current;
    go.current.to([turn + ((((to - turn) % 360) + 540) % 360) - 180, f.end]);
    paint.current();
    later();
  }, [facing, front, spots, w]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (!rolling.current) paint.current(); });
  useEffect(() => { if (held) halt(); else later(); }, [held]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      const e = es[es.length - 1];
      inView.current = e.isIntersecting;
      if (e.intersectionRatio >= 0.4 && !begun.current) { begun.current = true; open.current?.to([100]); }
      if (e.isIntersecting) later();
      else halt();
    }, { threshold: [0, 0.4] });
    io.observe(root.current!);
    return () => { io.disconnect(); halt(); open.current?.stop(); go.current?.stop(); open.current = go.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={root} className={`peak well${names ? ' named' : ''}`} style={{ height: H }}
      onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button === 0) pulled.current = { x: e.clientX, y: e.clientY, turn: 0, lie: lie.current, far: false }; }}
      onPointerMove={(e) => {
        const g = pulled.current;
        if (!g) return;
        if (!(e.buttons & 1)) { pulled.current = null; return; }
        if (!g.far && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
        if (!g.far) { g.far = true; halt(); g.turn = go.current!.now()[0]; root.current!.setPointerCapture(e.pointerId); asked.onLeave(); }
        lie.current = clamp(g.lie - (e.clientY - g.y) * 0.22, 24, 72);
        go.current!.to([g.turn - ((e.clientX - g.x) / R) * 57, on.current.end], true);
      }}
      onPointerUp={() => { if (pulled.current?.far) later(); }}
      onClickCapture={(e) => { if (pulled.current?.far) { e.stopPropagation(); e.preventDefault(); } pulled.current = null; }}>
      <svg width={w} height={H} aria-hidden="true">
        <defs>
          <radialGradient id={`${id}n`} gradientUnits="userSpaceOnUse" cx={w / 2} cy={cy + R * 0.42} r={R * 1.15}>
            <stop className="wl-hot" offset="0.06" /><stop className="wl-warm" offset="0.42" /><stop className="wl-cold" offset="1" />
          </radialGradient>
          <radialGradient id={`${id}g`}><stop className="wl-glow" offset="0" stopOpacity="0.5" /><stop className="wl-glow" offset="1" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse cx={w / 2} cy={cy + R * 0.4} rx={R * 0.5} ry={R * 0.34} fill={`url(#${id}g)`} />
        <path className="wl-net" stroke={`url(#${id}n)`} />
        <path className="wl-pull" />
      </svg>
      <div className="wl-trails" style={{ perspective: EYE * R, perspectiveOrigin: `${w / 2}px ${cy}px` }} aria-hidden="true">
        {kin.map((k, n) => {
          const r = radii[n] * R;
          const m = r + 6;
          return <svg key={k.r.key} className={`wl-trail${k.r.key === shown ? ' on' : ''}`} width={2 * m} height={2 * m} viewBox={`${-m} ${-m} ${2 * m} ${2 * m}`} style={{ left: w / 2 - m, top: cy - m }}><circle r={r} /><path d={comma(r, names ? 9 : 6)} /></svg>;
        })}
      </div>
      <Me p={p} tall={tall} />
      <Ones kin={kin} d={d} asked={asked} busy={() => !!pulled.current?.far} />
    </div>
  );
}
