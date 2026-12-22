/**
 * A club's players where they play, on a pitch that lies on the page
 * (charts/stand): each stands on a coin, as wide as their minutes and as gold as
 * their score. A season is their average places; one match is where each of
 * them played that day. Pointing at a player raises their season's heatmap
 * under them (relief.ts), or lays out each match of theirs as a dot, so an
 * average place says how much it hides.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { easeHot, setHot, useHot } from '../../charts/link.ts';
import type { Place } from '../../charts/stand/ground.ts';
import { edge, face, goal, ground, lines, strips } from '../../charts/stand/ground.ts';
import { inkAt } from '../../charts/stand/Hill.tsx';
import { between, drawn, heightAt, STEPS, terraces, TOP } from '../../charts/stand/hill.ts';
import type { Seat } from '../../charts/stand/seat.tsx';
import { moves } from '../../spatial/core/calm.ts';
import type { Box } from '../../spatial/core/place.ts';
import { Bust } from '../../ui/Bust.tsx';
import { names, part } from './apart.ts';
import type { Glide } from './glide.ts';
import { glide } from './glide.ts';
import { usePoint, walk } from './point.tsx';
import type { Were } from './relief.ts';
import { heatOf, hottest } from './relief.ts';

/** What a pitch has room to say: the family name, with what belongs to it. */
export const last = (name: string) => { const p = name.split(' '); return p.length > 1 ? p.slice(1).join(' ') : name; };
const cut = (s: string) => (s.length > 13 ? `${s.split(' ').pop()!.slice(0, 13)}` : s);
/** How gold: nothing below the middle of their position, all of it at the top. */
export const goldOf = (pct: number) => Math.round(Math.max(0, Math.min(1, (pct - 40) / 58)) * 100);

interface Fit { w: number; tall: boolean; rest: number; room: { top: number; foot: number; side: number }; R: number; full: number }
/** Nobody is drawn further than this from where they played, in metres. */
export const MOST = 3.5;
/** Where everybody stands, and their names. */
export function stand(rows: readonly Stood[], { w, tall, rest, room, R, full }: Fit) {
  const g = ground(w, tall, { lie: rest, turn: 0 }, room);
  // where a metre is drawn smallest: the far end, away from us
  const metre = Math.abs(g.at(98, 98)[1] - (tall ? g.at(100, 98) : g.at(98, 100))[1]) / (tall ? 2.1 : 1.36);
  const put = part(rows.map((row) => {
    const [x, y] = g.at(...row.at);
    const size = Math.max(R * 0.6, R * Math.sqrt(Math.min(1, row.mins / full)));
    return { row, size, x, y, l: size, r: size, t: rest ? size * 1.5 : size, b: size * g.flat + (rest ? 5 : 0) };
  }), w, g.H, MOST * metre);
  const at = names(put.map((q) => ({ x: q.x, y: q.y, size: q.size, ry: q.size * g.flat, tall: rest ? q.size * 1.6 : q.size, half: (cut(last(q.row.name)).length * 6.5) / 2 })), w, g.H);
  return { H: g.H, put: put.map((q, i) => ({ row: q.row, size: q.size, at: g.back(q.x, q.y), nm: at[i] })) };
}

export interface Stood { key: string; pid: number; name: string; at: Place; mins: number; /** 0 to 100, from goldOf. */ gold: number; /** For whoever cannot see it. */ say: string }
const oval = (x: number, y: number, r: number, ry: number) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${ry.toFixed(1)} 0 1 0 ${2 * r} 0a${r} ${ry.toFixed(1)} 0 1 0 ${-2 * r} 0Z`;

/** Under the near line, level with whoever it is about: a card there covers nobody. */
const CLEAR = { sides: ['below', 'above'], by: (m: Box, pitch: Box): Box => ({ x: m.x, y: pitch.y, w: m.w, h: pitch.h }), gap: 2 } as const;
export function Team({ w, rows, full, seat, trail, laid, ink, mean, onOpen, name, tip }: {
  w: number; rows: readonly Stood[];
  /** The minutes that fill a coin. */
  full: number;
  seat: Seat;
  /** Where a player was in each of their matches. */
  trail: (pid: number) => readonly Were[];
  /** What is laid out for the player pointed at, and the heatmap's colours. */
  laid: 'heat' | 'dots'; ink: Uint8Array;
  /** How far up the pitch the team stood, on average: 0 to 100. */
  mean: number;
  onOpen: (key: string) => void; name: string; tip: (r: Stood) => ReactNode;
}) {
  const p = usePoint<Stood>(CLEAR);
  const hot = useHot();
  // on a phone the pitch stands up, so eleven names have somewhere to go
  const tall = w < 520;
  const R = tall ? 17 : Math.min(25, w / 28);
  const thick = tall ? 5 : 7;
  const rest = seat === 'above' ? 0 : tall ? 30 : 36;
  const room = useMemo(() => (seat === 'above' ? { top: 8, foot: thick + 8, side: tall ? 6 : 18 } : { top: tall ? 26 : 34, foot: thick + 22, side: tall ? 6 : 18 }), [seat, tall, thick]);

  const spots = useMemo(() => stand(rows, { w, tall, rest, room, R, full }), [w, tall, rest, room, rows, full, R]);
  const all = useMemo(() => new Map(spots.put.map((q) => [q.row.key, q])), [spots]);
  // a finger is gone once it has tapped, but the card it opened is still about someone
  const lit = hot !== null && all.has(hot) ? hot : p.id !== null && all.has(p.id) ? p.id : null;
  const heats = useMemo(() => new Map(rows.map((r) => [r.key, heatOf(trail(r.pid))])), [rows, trail]);
  const want = laid === 'heat' && lit ? heats.get(lit) ?? null : null;

  // the drawing is one thing, moved by hand: React says what is on it, this says where
  const now = useRef({ look: [moves() ? 0 : rest, 0] as readonly number[], at: new Map<string, Glide>() });
  const look = useRef<Glide | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const paint = useRef(() => {});
  // everything that moves in a frame is drawn once in it
  const due = useRef(false);
  const soon = () => {
    if (due.current) return;
    due.current = true;
    queueMicrotask(() => { due.current = false; paint.current(); });
  };
  // the hill under whoever is pointed at: how far up it is, and how far from the last player's to this one's
  const hill = useRef({ from: null as Float32Array | null, to: null as Float32Array | null, now: null as Float32Array | null, cut: [] as ReturnType<typeof terraces>, of: null as Float32Array | null, k: 0, start: 0, end: 0, up: 0 });
  const rise = useRef<Glide | null>(null);
  useLayoutEffect(() => {
    const h = hill.current;
    rise.current ??= glide([0, 0], ([k, up]) => {
      h.k = k;
      h.up = Math.max(0, up / 100);
      if (h.from && h.to) h.now = between(h.from, h.to, h.end > h.start ? (k - h.start) / (h.end - h.start) : 1);
      soon();
    });
    if (want && want !== h.to) {
      // from flat ground it only rises; from another player's it becomes theirs on the way
      h.from = h.up < 0.05 || !h.now ? want : h.now;
      h.to = want;
      h.now = h.from;
      h.start = h.k;
      h.end += 100;
    }
    rise.current.to([h.end, want ? 100 : 0]);
  }, [want]); // eslint-disable-line react-hooks/exhaustive-deps
  // it is seen from above first, and lies back as it comes into view
  const seen = useRef(!moves());
  paint.current = () => {
    const [lie, turn] = now.current.look;
    const g = ground(w, tall, { lie, turn }, room);
    const stands = rest ? Math.min(1, lie / rest) : lie / 36;
    const set = (sel: string, d: string) => svg.current?.querySelector(sel)?.setAttribute('d', d);
    set('.face', face(g.at));
    set('.mown', strips(g.at));
    set('.edge', edge(g.at, tall, thick * stands));
    set('.lines', lines(g.at));
    set('.mean', `M${g.at(mean, 0).join(' ')}L${g.at(mean, 100).join(' ')}`);
    for (const far of [false, true]) {
      const f = goal(g.at, far);
      set(far ? '.frame.far' : '.frame.near', f.frame);
      set(far ? '.net.far' : '.net.near', f.net);
    }
    const h = hill.current;
    const up = h.now ? h.up : 0;
    if (h.now && up && h.of !== h.now) { h.cut = terraces(h.now); h.of = h.now; }
    const mound = svg.current?.querySelector<SVGGElement>('.hill');
    if (mound) {
      mound.style.opacity = String(Math.min(1, up * 1.5));
      STEPS.forEach((_, i) => {
        const [wall, tread] = [mound.children[2 * i], mound.children[2 * i + 1]];
        const step = (TOP * up) / STEPS.length;
        wall.setAttribute('d', up ? drawn(h.cut[i], g.at, step * i) : '');
        tread.setAttribute('d', up ? drawn(h.cut[i], g.at, step * (i + 1)) : '');
      });
    }
    for (const [key, q] of all) {
      const place = now.current.at.get(key)?.now() ?? q.at;
      // whoever stands where the hill is stands on it
      const [x, y] = g.at(place[0], place[1], up ? heightAt(h.now!, place[0], place[1]) * TOP * up : 0);
      const ry = q.size * g.flat;
      const high = 5 * stands;
      const coin = svg.current?.querySelector(`[data-b="${CSS.escape(key)}"]`);
      if (coin) {
        coin.children[0].setAttribute('d', oval(x + 3 * stands, y + high + 2 * stands, q.size + 2, ry + 1));
        coin.children[1].setAttribute('d', `M${x - q.size} ${y}a${q.size} ${ry} 0 0 0 ${2 * q.size} 0v${high}a${q.size} ${ry} 0 0 1 ${-2 * q.size} 0Z`);
        coin.children[2].setAttribute('d', oval(x, y, q.size, ry));
      }
      const el = p.box.current?.querySelector<HTMLElement>(`[data-t="${CSS.escape(key)}"]`);
      if (el) {
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.style.zIndex = String(10 + Math.round(y));
        el.style.setProperty('--stand', stands.toFixed(3));
        el.style.setProperty('--ry', `${ry.toFixed(1)}px`);
        el.style.setProperty('--rise', `${(g.at(place[0], place[1])[1] - y).toFixed(1)}px`);
      }
    }
    const who = lit && !want ? all.get(lit)! : null;
    const from = who ? g.at(...(now.current.at.get(lit!)?.now() ?? who.at) as unknown as Place) : null;
    const pts = who ? trail(who.row.pid).map((q) => g.at(q[0], q[1])) : [];
    set('.trail', from ? pts.map((q) => `M${from[0].toFixed(1)} ${from[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('') : '');
    set('.were', pts.map((q) => oval(q[0], q[1], 3.2, 3.2 * g.flat)).join(''));
  };
  useLayoutEffect(() => {
    const n = now.current;
    look.current ??= glide(n.look, (x) => { n.look = x; soon(); });
    if (seen.current) look.current.to([rest, 0]);
    // whoever is still on the pitch walks to their new place; whoever has just come on is there already
    for (const [key, f] of n.at) if (!all.has(key)) { f.stop(); n.at.delete(key); }
    for (const [key, q] of all) {
      const f = n.at.get(key);
      if (f) f.to(q.at);
      else n.at.set(key, glide(q.at, soon));
    }
    paint.current();
  }, [all, rest, w]);
  useLayoutEffect(() => { paint.current(); });
  useEffect(() => () => { look.current?.stop(); look.current = null; rise.current?.stop(); rise.current = null; now.current.at.forEach((f) => f.stop()); now.current.at.clear(); }, []);

  const settle = useRef(() => {});
  settle.current = () => look.current?.to([rest, 0]);
  useEffect(() => {
    if (seen.current || !p.box.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.current = true; settle.current(); io.disconnect(); } }, { threshold: 0.45 });
    io.observe(p.box.current);
    return () => io.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // taken by an empty part it turns with the hand, and settles back when it is let go
  const held = useRef<[number, number] | null>(null);
  const grab = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button || (e.target as Element).closest('button')) return;
      held.current = [e.clientX, e.clientY];
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.classList.add('held');
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (!held.current) return;
      const [dx, dy] = [e.clientX - held.current[0], e.pointerType === 'touch' ? 0 : e.clientY - held.current[1]];
      look.current?.to([Math.max(0, Math.min(62, rest - dy * 0.12)), Math.max(-26, Math.min(26, -dx * 0.09))]);
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => { held.current = null; e.currentTarget.classList.remove('held'); look.current?.to([rest, 0]); },
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => { held.current = null; e.currentTarget.classList.remove('held'); look.current?.to([rest, 0]); },
  };
  const near = [...spots.put].sort((a, b) => b.row.mins - a.row.mins);
  return (
    <div className={`lx-team ${seat}${lit ? ' lit' : ''}${want ? ' warm' : ''}`} ref={p.box} style={{ height: spots.H }} {...grab}>
      <svg ref={svg} className="stand" width={w} height={spots.H} aria-hidden="true">
        <path className="edge" /><path className="face" /><path className="mown" /><path className="lines" /><path className="mean" />
        <path className="net far" /><path className="frame far" />
        <g className="hill">{STEPS.flatMap((s, i) => {
          const c = inkAt(ink, (s + (STEPS[i + 1] ?? 1)) / 2);
          return [<path key={`w${s}`} className="wall" style={{ '--c': c, fillOpacity: 0.3 + 0.7 * s } as React.CSSProperties} />, <path key={`t${s}`} className="tread" style={{ '--c': c, fillOpacity: 0.42 + 0.58 * s } as React.CSSProperties} />];
        })}</g>
        <path className="trail" /><path className="were" />
        {spots.put.map(({ row }) => (
          <g key={row.key} data-b={row.key} className={`coin${lit === row.key ? ' hot' : ''}`} style={{ '--gold-part': `${row.gold}%` } as React.CSSProperties}><path className="shade" /><path className="rim" /><path className="top" /></g>
        ))}
        <path className="net near" /><path className="frame near" />
      </svg>
      <div className="who" role="group" aria-label={`${name}’s players where they play, attacking ${tall ? 'up the page' : 'to the right'}. The arrow keys go through them.`} onKeyDown={walk}>
        {near.map(({ row, size, nm }, i) => {
          const m = p.on(row.key, row, () => onOpen(row.key));
          return (
            <button key={row.key} type="button" data-mark data-t={row.key} tabIndex={i ? -1 : 0} className={`${lit === row.key ? 'hot' : ''}${nm ? '' : ' mute'}`.trim() || undefined} style={{ '--r': `${size.toFixed(1)}px`, '--nx': `${(nm?.[0] ?? 0).toFixed(1)}px`, '--ny': `${(nm?.[1] ?? size + 12).toFixed(1)}px` } as React.CSSProperties} {...m}
              onPointerEnter={(e) => { m.onPointerEnter(e); setHot(row.key); }} onPointerLeave={(e) => { m.onPointerLeave(e); easeHot(); }}
              onFocus={(e) => { m.onFocus(e); setHot(row.key); }} onBlur={() => { m.onBlur(); setHot(null); }} aria-label={heats.get(row.key) ? `${row.say}. ${hottest(heats.get(row.key)!)}` : row.say}>
              <Bust pid={row.pid} name={row.name} /><span className="nm">{cut(last(row.name))}</span>
            </button>
          );
        })}
      </div>
      {p.tip(tip, true)}
    </div>
  );
}
