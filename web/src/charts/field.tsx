/** A whole pitch, attacking to the right, and the charts drawn on one. */
import { useMemo, useRef, useState } from 'react';
import { Delaunay } from 'd3';
import type { Ranked } from '../model.ts';
import { placeOf } from '../model.ts';
import type { Game, LensId } from '../out.ts';
import { dayOf, lensOf } from '../out.ts';
import { say, sayName, topTen } from '../ui/primitives.tsx';
import { HeatMap } from './Heat.tsx';
import type { Spot as Warm } from './heat.ts';
import { halfway, hills, peakOf, pile, PITCH, planOf, playedAt, spreadOf } from './heat.ts';
import { GameTip } from './GameTip.tsx';
import { PlayerTip, Raised, Tip } from './kit.tsx';
import { easeHot, setHot, spotClass, useHot, useSpot } from './link.ts';
import { useStand } from './stand/Hill.tsx';
import { useHeatSeat } from './stand/seat.tsx';

/** The feed: x 0-100 towards their goal, y 0-100 with the left wing at 100. */
export const fieldH = (w: number) => Math.round((w * 68) / 105);
export const px = (x: number, w: number) => (x / 100) * w;
export const py = (y: number, w: number) => ((100 - y) / 100) * fieldH(w);

export function Field({ w }: { w: number }) {
  const h = fieldH(w);
  const m = (v: number) => (v / 105) * w;
  const box = (d: number, wide: number, right: boolean) => <rect x={right ? w - m(d) : 0} y={h / 2 - m(wide) / 2} width={m(d)} height={m(wide)} />;
  return (
    <g className="pbg" aria-hidden="true">
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} />
      <line x1={w / 2} x2={w / 2} y1={0} y2={h} />
      <circle cx={w / 2} cy={h / 2} r={m(9.15)} />
      {box(16.5, 40.3, false)}{box(16.5, 40.3, true)}{box(5.5, 18.3, false)}{box(5.5, 18.3, true)}
      <line className="goal" x1={w - 1} x2={w - 1} y1={h / 2 - m(3.66)} y2={h / 2 + m(3.66)} />
      <line className="goal" x1={1} x2={1} y1={h / 2 - m(3.66)} y2={h / 2 + m(3.66)} />
    </g>
  );
}

export type Zone = [x0: number, x1: number, y0: number, y1: number];
export const inZone = (z: Zone, x: number, y: number) => x >= z[0] && x <= z[1] && y >= z[2] && y <= z[3];
const PRESETS: { name: string; of: (b: { x: [number, number]; mid: number }) => Zone }[] = [
  { name: 'Left wing', of: () => [0, 100, 66, 100] },
  { name: 'Middle', of: () => [0, 100, 34, 66] },
  { name: 'Right wing', of: () => [0, 100, 0, 34] },
  { name: 'Furthest up', of: (b) => [b.mid, 100, 0, 100] },
  { name: 'Deepest', of: (b) => [0, b.mid, 0, 100] },
];

/** Drags a box over something drawn at pixel size; a press that does not move is a click. */
function useBox(svg: React.RefObject<SVGSVGElement | null>, done: (b: [number, number, number, number]) => void) {
  const from = useRef<[number, number] | null>(null);
  const moved = useRef(false);
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  const at = (e: React.PointerEvent | React.MouseEvent): [number, number] => {
    const b = svg.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  return {
    box, at,
    /** True once after a drag, so the click that ends it opens nobody. */
    wasDrag: () => {
      const m = moved.current;
      moved.current = false;
      return m;
    },
    down: (e: React.PointerEvent) => {
      moved.current = false;
      if (e.button === 0 && e.pointerType !== 'touch') from.current = at(e);
    },
    move: (e: React.PointerEvent): boolean => {
      if (!from.current) return false;
      const p = at(e);
      const [x, y] = from.current;
      if (!moved.current && Math.hypot(p[0] - x, p[1] - y) < 6) return true;
      if (!moved.current) svg.current?.setPointerCapture(e.pointerId);
      moved.current = true;
      setBox([Math.min(x, p[0]), Math.min(y, p[1]), Math.max(x, p[0]), Math.max(y, p[1])]);
      return true;
    },
    up: () => {
      if (box && box[2] - box[0] > 10 && box[3] - box[1] > 10) done(box);
      from.current = null;
      setBox(null);
    },
  };
}
export { useBox };

/** Where a position's players spend their matches. Drag a box and only those in it stay lit, in every chart. */
export function WhereMap({ w, board, selected, onSelect, zone, setZone }: {
  w: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
  zone: Zone | null; setZone: (z: Zone | null) => void;
}) {
  const h = fieldH(w);
  const svg = useRef<SVGSVGElement>(null);
  const hot = useHot();
  const spot = useSpot();
  const pts = useMemo(() => board.filter((r) => r.o && Number.isFinite(r.o.c.ax)).map((r) => ({ d: r, x: px(r.o!.c.ax, w), y: py(r.o!.c.ay, w) })), [board, w]);
  const del = useMemo(() => Delaunay.from(pts, (p: { x: number }) => p.x, (p: { y: number }) => p.y), [pts]);
  const mid = useMemo(() => {
    const v = pts.map((p) => p.d.o!.c.ax).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)] ?? 50;
  }, [pts]);
  const pc = (z: number[]): Zone => [(z[0] / w) * 100, (z[2] / w) * 100, 100 - (z[3] / h) * 100, 100 - (z[1] / h) * 100];
  const B = useBox(svg, (b) => setZone(pc(b)));
  const [mine, setMine] = useState<string | null>(null);
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    if (!pts.length) return null;
    const [x, y] = B.at(e);
    const p = pts[del.find(x, y)];
    return p && Math.hypot(p.x - x, p.y - y) < 22 ? p : null;
  };
  const point = (k: string | null) => {
    setMine(k);
    if (k) setHot(k);
    else easeHot();
  };
  const inside = zone ? pts.filter((p) => inZone(zone, p.d.o!.c.ax, p.d.o!.c.ay)).sort((a, b) => a.d.rank - b.d.rank) : [];
  const h1 = hot ? pts.find((p) => p.d.key === hot) : null;
  const sel = pts.find((p) => p.d.key === selected);
  return (
    <figure className={`fchart where${h1 ? ' asked' : ''}`}>
      <div className="plot">
        <svg ref={svg} width={w} height={h} role="img" aria-label={`Where ${pts.length} players spend their matches, attacking to the right. Drag a box, or use the buttons below, to keep one part of the pitch.`}
          onPointerDown={B.down} onPointerUp={B.up} onPointerCancel={B.up} onPointerLeave={() => point(null)}
          onPointerMove={(e) => { if (!B.move(e)) point(near(e)?.d.key ?? null); }}
          onClick={(e) => { if (B.wasDrag()) return; const p = near(e); if (p) onSelect(p.d.key); else if (zone) setZone(null); }}>
          <Field w={w} />
          <g className={`pts${spot ? ' spotted' : ''}`}>
            {[...pts].sort((a, b) => b.d.rank - a.d.rank).map((p) => (
              <circle key={p.d.key} cx={p.x} cy={p.y} r={p.d.rank <= 10 ? 4.6 : 3.4} className={`${p.d.rank <= 10 ? 'top' : ''}${spotClass(spot, p.d.key)}`.trim() || undefined} />
            ))}
          </g>
          {zone && !B.box && <rect className="zoombox" x={px(zone[0], w)} y={py(zone[3], w)} width={px(zone[1] - zone[0], w)} height={py(zone[2], w) - py(zone[3], w)} />}
          {B.box && <rect className="zoombox" x={B.box[0]} y={B.box[1]} width={B.box[2] - B.box[0]} height={B.box[3] - B.box[1]} />}
          {sel && <circle className="ring" cx={sel.x} cy={sel.y} r={9} />}
          {h1 && <Raised x={h1.x} y={h1.y} r={h1.d.rank <= 10 ? 4.6 : 3.4} top={h1.d.rank <= 10} />}
          {h1 && <circle className="hover" cx={h1.x} cy={h1.y} r={8} />}
        </svg>
        {h1 && mine === h1.d.key && <PlayerTip d={h1.d} x={h1.x} y={h1.y} w={w} />}
      </div>
      <div className="namechips wherechips" role="group" aria-label="Keep one part of the pitch">
        {PRESETS.map((q) => {
          const z = q.of({ x: [0, 100], mid });
          const on = !!zone && z.every((v, i) => Math.abs(v - zone[i]) < 0.01);
          return <button key={q.name} type="button" className="chip" aria-pressed={on} onClick={() => setZone(on ? null : z)}>{q.name}</button>;
        })}
        {zone && <button type="button" className="pill" onClick={() => setZone(null)}>Whole pitch</button>}
      </div>
      {zone ? (
        <div className="flow-list">
          <p className="kicker">{inside.length} play here, best first</p>
          <div className="namechips">
            {inside.slice(0, 8).map((p) => (
              <button key={p.d.key} type="button" className="chip" onClick={() => onSelect(p.d.key)} onPointerEnter={() => setHot(p.d.key)} onPointerLeave={() => setHot(null)}>{p.d.name} <span className="num">{say(p.d)}</span></button>
            ))}
          </div>
        </div>
      ) : <p className="hint">Gold is the {topTen(board).replace('T', 't')}. Drag a box to keep one part of the pitch: every chart on the page follows.</p>}
    </figure>
  );
}

// ── where one player plays, as heat ─────────────────────────────────────

/** The map runs on past the lines, so a hill beside one is cut off by it rather than bent around it. */
const WHOLE = planOf(-12, PITCH.long + 12, -12, PITCH.wide + 12);
/** One place a match, counted by the minutes played there. The fewer the matches, the softer the map. */
const warm = (games: readonly Game[]): Warm[] => games.filter((g) => g.x !== null).map((g) => ({ x: (g.x! / 100) * PITCH.long, y: (g.y! / 100) * PITCH.wide, w: g.mins }));
/** What the map is, and what it is not. */
export const PLAYED_NOTE = 'Point, tap or drag to bring the matches back. Made from one average position a match, counted by minutes: where their games were centred, not every touch. Attacking to the right.';

/** Their matches as a heatmap; the lens brings the matches back. `about` adds what the map is made of. */
export function MatchHeat({ w, games, by, about }: { w: number; games: readonly Game[]; by: LensId; about?: boolean }) {
  const list = useMemo(() => games.filter((g) => g.x !== null), [games]);
  const spots = useMemo(() => warm(list), [list]);
  const spread = spreadOf(spots.length, 13, 6.5, 11);
  const [peak, half] = useMemo(() => {
    const f = pile(hills(spots, WHOLE, spread), WHOLE, new Float32Array(WHOLE.cols * WHOLE.rows));
    const top = peakOf(f, WHOLE);
    return [top, halfway(f, top.v)] as const;
  }, [spots, spread]);
  const seat = useHeatSeat();
  const stand = useStand({ w, h: fieldH(w), spots, spread, half });
  const mins = spots.reduce((t, s) => t + s.w, 0);
  const read = (found: number[]) => {
    if (!found.length) return 'No match was centred here.';
    const at = found.map((i) => list[i]);
    if (at.length === 1) {
      const [g] = at;
      return `${g.home ? 'Home to' : 'Away at'} ${g.opp}, ${dayOf(g)}: ${g.mins} minutes, ${lensOf(by).name.toLowerCase()} ${g.s[by].toFixed(1)}.`;
    }
    const here = at.reduce((t, g) => t + g.mins, 0);
    return `${at.length} of their ${list.length} matches were centred here, ${Math.round((100 * here) / mins)}% of these minutes. ${lensOf(by).name}: ${(at.reduce((t, g) => t + g.s[by], 0) / at.length).toFixed(1)} on average.`;
  };
  return (
    <HeatMap key={seat} view={seat === 'stand' ? stand : undefined} w={w} h={fieldH(w)} plan={WHOLE} spots={spots} spread={spread} reach={7} start={peak}
      to={(x, y) => [(x / PITCH.long) * w, (1 - y / PITCH.wide) * fieldH(w)]} pitch={<Field w={w} />} mark={() => ({ r: 3.6, solid: true })}
      label="A heatmap of where they play, attacking to the right." said={playedAt(peak)} read={read} card={(i) => <GameTip g={list[i]} by={by} />}
      less="Less often" more="Most often" half="Half their minutes inside this line" note={about && PLAYED_NOTE} />
  );
}

/** The season's one average position, for someone whose matches are not kept. */
export function SeasonSpot({ w, at }: { w: number; at: { x: number; y: number; tone: 'a' | 'b' }[] }) {
  return (
    <div className="fchart spots">
      <svg width={w} height={fieldH(w)} role="img" aria-label={`The season’s average position, attacking to the right: ${Math.round(at[0].x)} of 100 up the pitch.`}>
        <Field w={w} />
        {at.map((a) => <circle key={a.tone} className={`mk ${a.tone}`} cx={px(a.x, w)} cy={py(a.y, w)} r={8} />)}
      </svg>
    </div>
  );
}

/** A player's matches as dots on a pitch: where they were, on average, each time. */
export function MatchSpots({ w, sets, hot, setHot: point, tip, lit }: {
  w: number; sets: { games: readonly Game[]; tone: 'a' | 'b'; on?: (i: number) => boolean }[];
  hot: [number, number] | null; setHot: (h: [number, number] | null) => void; tip: (g: Game, set: number) => React.ReactNode;
  /** Matches pointed at on another chart: they come forward here, and are read there. */
  lit?: (g: Game) => boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pts = sets.flatMap((s, k) => s.games.map((g, i) => ({ g, i, k, tone: s.tone, on: s.on ? s.on(i) : true })).filter((p) => p.g.x !== null).map((p) => ({ ...p, x: px(p.g.x!, w), y: py(p.g.y!, w) })));
  const near = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - b.left, e.clientY - b.top];
    let best: (typeof pts)[number] | null = null;
    for (const p of pts) if (Math.hypot(p.x - x, p.y - y) < 18 && (!best || Math.hypot(p.x - x, p.y - y) < Math.hypot(best.x - x, best.y - y))) best = p;
    return best;
  };
  const look = (e: React.PointerEvent) => {
    const p = near(e);
    point(p ? [p.k, p.i] : null);
  };
  const h = hot ? pts.find((p) => p.k === hot[0] && p.i === hot[1]) : null;
  const beside = !h && lit ? pts.filter((p) => lit(p.g)) : [];
  const avg = sets.map((s, k) => {
    const q = pts.filter((p) => p.k === k && p.on);
    return q.length ? { x: q.reduce((t, p) => t + p.x, 0) / q.length, y: q.reduce((t, p) => t + p.y, 0) / q.length, tone: s.tone } : null;
  });
  return (
    <div className={`fchart spots${beside.length ? ' linked' : ''}`}>
      <svg ref={svg} width={w} height={fieldH(w)} role="img" aria-label="Where they were on average in each match, attacking to the right. The large dot is the season."
        onPointerMove={look} onPointerDown={look} onPointerLeave={() => point(null)}>
        <Field w={w} />
        {pts.map((p) => <circle key={`${p.k}${p.i}`} className={`spot ${p.tone}${p.on ? '' : ' dim'}`} cx={p.x} cy={p.y} r={4} />)}
        {avg.map((a, k) => a && <circle key={k} className={`mk ${a.tone}`} cx={a.x} cy={a.y} r={8} />)}
        {beside.map((p) => <g key={`w${p.k}`} className="with" aria-hidden="true"><circle className="shade" cx={p.x + 1.5} cy={p.y + 3} r={7} /><circle className={`spot ${p.tone}`} cx={p.x} cy={p.y} r={7} /><circle className="hover" cx={p.x} cy={p.y} r={11} /></g>)}
        {h && <circle className="hover" cx={h.x} cy={h.y} r={8} />}
      </svg>
      {h && <Tip x={h.x} y={h.y} w={w}>{tip(h.g, h.k)}</Tip>}
    </div>
  );
}
