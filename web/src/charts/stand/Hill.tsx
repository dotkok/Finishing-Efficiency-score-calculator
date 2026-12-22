/**
 * A heatmap seen from the stand: the pitch lies back as it comes into view and
 * the hill rises on it, and from one player to the next the one hill becomes
 * the other. `useStand` gives the map (charts/Heat.tsx) everything it needs to
 * put its lens, its points and their cards on the hill instead of the flat
 * picture, so all that can be done there can be done here.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { moves } from '../../spatial/core/calm.ts';
import type { Follower } from '../../spatial/core/spring.ts';
import { follow } from '../../spatial/core/spring.ts';
import type { View } from '../Heat.tsx';
import { readInk } from '../Heat.tsx';
import type { Spot } from '../heat.ts';
import { PITCH } from '../heat.ts';
import { gradient } from '../ramp.ts';
import { edge, face, goal, ground, lines, strips } from './ground.ts';
import { between, drawn, fieldOf, heightAt, laid, levelOf, seenAt, slopeAt, STEPS, terraces, TOP } from './hill.ts';
import './stand.css';

const REST = 36;
/** How thick the sheet the pitch is drawn on is, in pixels. */
const THICK = 6;
/** The pitch in the middle of a drawing as big as the flat map, whatever it leans: nothing on the page moves for it. */
function stage(w: number, h: number, lie: number) {
  const k = lie / REST;
  const room = { top: 10 * k, foot: (THICK + 10) * k, side: Math.min(14, w / 40) * k };
  const g = ground(w, false, { lie, turn: 0 }, room);
  return ground(w, false, { lie, turn: 0 }, { ...room, top: room.top + Math.max(0, (h - g.H) / 2) });
}

/** The strip of the site's heatmaps, and a new one when the theme changes. */
export function useStrip(): Uint8Array {
  const [now, set] = useState(() => readInk().ramp);
  useEffect(() => {
    const mo = new MutationObserver(() => set((was) => { const next = readInk().ramp; return next.every((v, i) => v === was[i]) ? was : next; }));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-skin', 'data-themes'] });
    return () => mo.disconnect();
  }, []);
  return now;
}
/** A colour of the strip, 0 the faintest and 1 the hottest. */
export const inkAt = (s: Uint8Array, t: number) => { const i = Math.round(t * 255) * 4; return `rgb(${s[i]} ${s[i + 1]} ${s[i + 2]})`; };

function Hill({ w, h, field, half, strip }: { w: number; h: number; field: Float32Array; half: number; strip: Uint8Array }) {
  const root = useRef<SVGGElement>(null);
  const still = !moves();
  // from one field to the next: `k` runs a hundred on for every new one
  const on = useRef({ from: field, to: field, now: field, start: 0, end: 0, cut: null as null | { of: Float32Array; steps: ReturnType<typeof terraces>; half: ReturnType<typeof levelOf> } });
  const seen = useRef(still);
  const go = useRef<Follower | null>(null);
  const paint = useRef((_: readonly number[]) => {});
  paint.current = ([lie, rise, k]) => {
    const el = root.current;
    if (!el) return;
    const f = on.current;
    f.now = between(f.from, f.to, f.end > f.start ? (k - f.start) / (f.end - f.start) : 1);
    if (f.cut?.of !== f.now) f.cut = { of: f.now, steps: terraces(f.now), half: levelOf(f.now, half) };
    const { at } = stage(w, h, lie);
    const up = Math.max(0, rise / 100);
    const set = (sel: string, d: string) => el.querySelector(sel)!.setAttribute('d', d);
    set('.edge', edge(at, false, (THICK * lie) / REST));
    set('.face', face(at));
    set('.mown', strips(at));
    set('.lines', lines(at));
    const near = goal(at, false);
    const far = goal(at, true);
    set('.net', near.net + far.net);
    set('.frame', near.frame + far.frame);
    const step = (TOP * up) / STEPS.length;
    const mound = el.querySelector<SVGGElement>('.mound')!;
    mound.style.opacity = String(Math.min(1, up * 1.5));
    STEPS.forEach((_, i) => {
      mound.children[2 * i].setAttribute('d', drawn(f.cut!.steps[i], at, step * i));
      mound.children[2 * i + 1].setAttribute('d', drawn(f.cut!.steps[i], at, step * (i + 1)));
    });
    set('.half', f.cut.half.map((r) => laid(r, f.now, at, up)).join(''));
  };
  useLayoutEffect(() => {
    const f = on.current;
    if (f.to !== field) {
      f.from = f.now;
      f.to = field;
      f.start = go.current?.now()[2] ?? 0;
      f.end += 100;
    }
    go.current ??= follow([still ? REST : 0, still ? 100 : 0, f.end], (x) => paint.current(x), { pace: 11 });
    if (seen.current) go.current.to([REST, 100, f.end]);
    else paint.current(go.current.now());
  }, [field, half, w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      if (!es[es.length - 1].isIntersecting) return;
      seen.current = true;
      go.current?.to([REST, 100, on.current.end]);
      io.disconnect();
    }, { threshold: 0.35 });
    io.observe(root.current!.ownerSVGElement!);
    return () => { io.disconnect(); go.current?.stop(); go.current = null; };
  }, []);
  return (
    <g ref={root} className="stand" aria-hidden="true">
      <path className="edge" /><path className="face" /><path className="mown" /><path className="lines" />
      <g className="hill">
        <g className="mound">{STEPS.flatMap((s, i) => {
          const c = inkAt(strip, (s + (STEPS[i + 1] ?? 1)) / 2);
          return [<path key={`w${s}`} className="wall" style={{ '--c': c, fillOpacity: 0.3 + 0.7 * s } as React.CSSProperties} />, <path key={`t${s}`} className="tread" style={{ '--c': c, fillOpacity: 0.42 + 0.58 * s } as React.CSSProperties} />];
        })}</g>
        <path className="half" />
      </g>
      <path className="net" /><path className="frame" />
    </g>
  );
}

/** Spots and distances in metres, as the flat map has them; `half` as a share of the hottest spot. */
export function useStand({ w, h, spots, spread, half }: { w: number; h: number; spots: readonly Spot[]; spread: number; half: number }): View {
  const strip = useStrip();
  const field = useMemo(() => fieldOf(spots, spread), [spots, spread]);
  return useMemo(() => {
    const g = stage(w, h, REST);
    const pc = (x: number, y: number) => [(x / PITCH.long) * 100, (y / PITCH.wide) * 100] as const;
    return {
      key: gradient(strip),
      scene: <Hill w={w} h={h} field={field} half={half} strip={strip} />,
      to: (x, y) => { const [a, b] = pc(x, y); return g.at(a, b, heightAt(field, a, b) * TOP); },
      back: (x, y) => { const p = seenAt(field, g, x, y); return { x: (p[0] / 100) * PITCH.long, y: (p[1] / 100) * PITCH.wide }; },
      ring: (x, y, r) => `M${Array.from({ length: 48 }, (_, i) => {
        const t = (i / 48) * 2 * Math.PI;
        const [a, b] = pc(Math.max(0, Math.min(PITCH.long, x + r * Math.cos(t))), Math.max(0, Math.min(PITCH.wide, y + r * Math.sin(t))));
        return g.at(a, b, slopeAt(field, a, b) * TOP + 0.3).map((v) => v.toFixed(1)).join(' ');
      }).join('L')}Z`,
    };
  }, [w, h, field, half, strip]);
}
