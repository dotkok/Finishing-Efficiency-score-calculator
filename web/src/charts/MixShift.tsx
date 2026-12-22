/**
 * Your mix against the position's own weights: fifteen players, and a line
 * from their place on one to their place on the other. Gold is lifted by your
 * mix; the further a player has moved the nearer the front their line lies,
 * and each passes over the ones behind it. Point at anyone, on a name or on a
 * line, to bring theirs forward; press to keep it there and point at another
 * to set the two side by side. Why they moved is on the card (MoveCard.tsx).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useFollow } from '../spatial/components/useFollow.ts';
import { moves } from '../spatial/core/calm.ts';
import { css, EASE, MS, play } from '../spatial/core/motion.ts';
import { ALONG } from '../spatial/core/spring.ts';
import { cards } from '../ui/cards.ts';
import { leave, peek } from '../ui/preview/peek.ts';
import { easeHot, setHot, useHot } from './link.ts';
import type { Shift } from './Shapes.tsx';
import './mixshift.css';

type Way = 'up' | 'down';
interface Row extends Shift { way: Way; y1: number; y2: number; /** How far they have moved, 0 to 1, against whoever moved most. */ far: number }
interface Plan { lw: number; rx: number; w: number; RH: number }

/** As much of a name as there is room for beside its place. */
const name = (s: string, { lw }: Pick<Plan, 'lw'>) => {
  const n = Math.min(20, Math.floor((lw - 24) / 6.4));
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};
const curve = ({ lw, rx }: Plan, a: number, b: number) => `M ${lw + 8} ${a.toFixed(2)} C ${(lw + 8 + rx) / 2} ${a.toFixed(2)}, ${(lw + 8 + rx) / 2} ${b.toFixed(2)}, ${rx} ${b.toFixed(2)}`;
/** How much of its second end a line has taken on at `x` across. */
function taken({ lw, rx }: Plan, x: number) {
  const k = (x - lw - 8) / (rx - lw - 8);
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2;
    if (1.5 * t * (1 - t) + t ** 3 < k) lo = t;
    else hi = t;
  }
  return 3 * (1 - lo) * lo * lo + lo ** 3;
}
/** Rows go to their new places together, lines and all. */
const PACE = 18;

/** One of the fifteen, where they lie among the rest. */
function Lying({ r, plan, paint, fresh, k }: { r: Row; plan: Plan; paint: string; /** Come into the list since it was first drawn. */ fresh: boolean; k: number }) {
  const g = useRef<SVGGElement>(null);
  useFollow([r.y1, r.y2], ([a, b]) => {
    const el = g.current!;
    el.querySelectorAll('path').forEach((p) => p.setAttribute('d', curve(plan, a, b)));
    const [p, q] = el.querySelectorAll('text');
    p.setAttribute('y', (a + 4).toFixed(2));
    q.setAttribute('y', (b + 4).toFixed(2));
  }, PACE);
  useLayoutEffect(() => {
    const el = g.current!;
    if (fresh) play(el, { opacity: 0, transform: 'translateY(10px)' }, { ms: MS.state });
    else if (moves()) el.querySelectorAll('path').forEach((p) => p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 700, delay: 120 + k * 24, easing: css(EASE.pen), fill: 'backwards' }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <g ref={g} className={`ms-row ${r.way}`} style={{ '--far': r.far } as React.CSSProperties}>
      <path className="over" pathLength={1} />
      <path className="ln" pathLength={1} stroke={paint} />
      <text className="rowname" x={plan.lw} textAnchor="end"><tspan className="rk">{r.a}</tspan>{'  '}{name(r.name, plan)}</text>
      <text className="rowname" x={plan.rx + 8}>#{r.b}</text>
    </g>
  );
}

/** The one asked about, or the one kept: a slip at each end, and their line over everybody's. It goes from player to player. */
function Lifted({ r, plan, kept, beside, runs, pace }: { r: Row; plan: Plan; kept?: boolean; /** Set against somebody kept, whose line is the solid one. */ beside?: boolean; /** The pointer has come to rest here. */ runs?: boolean; pace: number }) {
  const g = useRef<SVGGElement>(null);
  const pulse = useRef<SVGPathElement>(null);
  const { lw, rx, w, RH } = plan;
  useFollow([r.y1, r.y2], ([a, b]) => {
    const el = g.current!;
    el.querySelectorAll('path').forEach((p) => p.setAttribute('d', curve(plan, a, b)));
    el.querySelectorAll('[data-end]').forEach((e) => e.setAttribute('transform', `translate(0 ${((e as SVGElement).dataset.end === 'a' ? a : b).toFixed(2)})`));
  }, pace);
  useLayoutEffect(() => {
    play(g.current!, { opacity: 0 }, { ms: MS.press });
    if (moves()) g.current!.querySelectorAll('.pen').forEach((p) => p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 320, easing: css(EASE.ink) }));
  }, []);
  // a light runs along it once, from your mix to its own
  useEffect(() => {
    if (!runs || !moves()) return;
    const a = pulse.current!.animate([{ opacity: 1, strokeDashoffset: 0.14 }, { opacity: 1, strokeDashoffset: -0.9, offset: 0.9 }, { opacity: 0, strokeDashoffset: -1 }], { duration: 420, easing: css(EASE.pen) });
    return () => a.cancel();
  }, [runs, r.key]);
  const slip = (x: number, wide: number) => (
    <>
      <rect className="shade" x={x + 1.5} y={3 - RH / 2} width={wide} height={RH} rx={4} />
      <rect className="face" x={x} y={-RH / 2} width={wide} height={RH} rx={4} />
      <rect className="tint" x={x + 0.5} y={0.5 - RH / 2} width={wide - 1} height={RH - 1} rx={3.5} />
    </>
  );
  return (
    <g ref={g} className={`ms-up ${r.way}${kept ? ' kept' : ''}${beside ? ' beside' : ''}`} aria-hidden="true">
      <g transform="translate(0 3)"><path className="under pen" pathLength={1} /></g>
      <path className={beside ? 'ln' : 'ln pen'} pathLength={beside ? undefined : 1} />
      <path ref={pulse} className="pulse" pathLength={1} />
      <g data-end="a">{slip(0, lw + 8)}<text className="rowname on" x={lw} y={4} textAnchor="end"><tspan className="rk">{r.a}</tspan>{'  '}{name(r.name, plan)}</text></g>
      <g data-end="b">{slip(rx, w - rx)}<text className="rowname on" x={rx + 8} y={4}>#{r.b}</text></g>
    </g>
  );
}

export function MixShift({ w, items, selected, held, leans, onSelect, children }: {
  w: number; items: Shift[];
  /** Whoever is being followed; `held` when the reader chose them, and it is not only the leader. */
  selected: string; held: boolean;
  /** A weight is being dragged: the sheet leans back until it is let go. */
  leans: boolean;
  /** Null lets go. */
  onSelect: (k: string | null) => void;
  /** Under the chart, after a tap: the card a pointer would have had. */
  children?: React.ReactNode;
}) {
  const id = useId();
  const RH = w < 520 ? 28 : 24;
  const H = items.length * RH + 40;
  const lw = Math.min(190, Math.max(120, w * 0.36));
  const plan: Plan = { lw, rx: w - 58, w, RH };
  const most = Math.max(1, ...items.map((s) => Math.abs(s.b - s.a)));
  const at = new Map([...items].sort((p, q) => p.b - q.b).map((s, i) => [s.key, i]));
  const rows: Row[] = [...items].sort((p, q) => p.a - q.a).map((s, i) => ({
    ...s, way: s.b > s.a ? 'up' : 'down', y1: 36 + i * RH, y2: 36 + at.get(s.key)! * RH, far: Math.abs(s.b - s.a) / most,
  }));
  const hot = useHot();
  const [over, setOver] = useState<Way | null>(null);
  const [kept, setKept] = useState<Way | null>(null);
  const group = over ?? kept;
  const [rest, setRest] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const svg = useRef<SVGSVGElement>(null);
  const first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  const still = useRef<{ key: string | null; x: number; y: number; t: number; timer: number }>({ key: null, x: 0, y: 0, t: 0, timer: 0 });
  useEffect(() => () => clearTimeout(still.current.timer), []);
  const asked = rows.find((r) => r.key === hot) ?? null;
  const mine = rows.find((r) => r.key === selected) ?? null;
  const ups = rows.filter((r) => r.way === 'up').length;

  /** The row at a name or a place, or whichever line is nearest in between. */
  const near = (e: React.PointerEvent | React.MouseEvent): Row | null => {
    const b = svg.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - b.left, e.clientY - b.top];
    const k = x <= lw + 8 ? 0 : x >= plan.rx ? 1 : taken(plan, x);
    const best = rows.map((r) => ({ r, d: Math.abs(r.y1 + (r.y2 - r.y1) * k - y) })).sort((p, q) => p.d - q.d)[0];
    return best && best.d <= RH / 2 ? best.r : null;
  };
  const about = (r: Row) => ({ kind: 'move', key: r.key, from: 'mark', el: svg.current!, tip: { x: plan.rx + 8, y: r.y2, row: r.y1 } } as const);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const r = near(e);
    const s = still.current;
    const now = performance.now();
    const fast = Math.hypot(e.clientX - s.x, e.clientY - s.y) / Math.max(1, now - s.t) > 0.2;
    const same = s.key === (r?.key ?? null);
    Object.assign(s, { key: r?.key ?? null, x: e.clientX, y: e.clientY, t: now });
    if (!same) setRest(null);
    if (!same || fast) {
      clearTimeout(s.timer);
      if (r) s.timer = window.setTimeout(() => setRest(r.key), 90);
    }
    if (!r) {
      easeHot();
      leave();
      return;
    }
    setHot(r.key);
    if (cards('mix-why')) peek.over(about(r), e.clientX, e.clientY);
  };
  const off = () => {
    clearTimeout(still.current.timer);
    still.current.key = null;
    setRest(null);
    easeHot();
    leave();
  };
  const key = (e: React.KeyboardEvent) => {
    const i = asked ? rows.indexOf(asked) : -1;
    const to: Record<string, number> = { ArrowDown: asked ? i + 1 : mine ? rows.indexOf(mine) : 0, ArrowUp: asked ? i - 1 : mine ? rows.indexOf(mine) : 0, Home: 0, End: rows.length - 1 };
    if (e.key in to) {
      e.preventDefault();
      const r = rows[Math.max(0, Math.min(rows.length - 1, to[e.key]))];
      setHot(r.key);
      setRest(r.key);
      if (cards('mix-why')) peek.now({ ...about(r), keyed: true });
      setSaid(`${r.name}: ${r.a} on your mix, ${r.b} on its own`);
    } else if ((e.key === 'Enter' || e.key === ' ') && asked) {
      e.preventDefault();
      onSelect(held && asked.key === selected ? null : asked.key);
    } else if (e.key === 'Escape' && (asked || held)) {
      e.preventDefault();
      if (asked) off();
      else onSelect(null);
    }
  };
  // the furthest moved lie on top; a group that is asked for lies over the other
  const order = [...rows].sort((p, q) => Number(p.way === group) - Number(q.way === group) || p.far - q.far);
  const paint = (way: Way) => `url(#${CSS.escape(id)}-${way})`;
  return (
    <figure className={`bars ms${asked ? ' asked' : held ? ' held' : ''}${group && !asked ? ` only-${group}` : ''}${leans ? ' leans' : ''}`}>
      <div className="ms-sheet">
        <svg ref={svg} width={w} height={H} role="application" tabIndex={0} onPointerMove={move} onPointerLeave={off} onKeyDown={key} onBlur={off}
          onClick={(e) => { const r = near(e); if (r) onSelect(held && r.key === selected ? null : r.key); else if (held) onSelect(null); }}
          aria-label={`${rows.length} players, by their place on your mix and on its own weights: ${ups} rise up the order, ${rows.length - ups} hold or fall. The up and down arrows go from player to player; Enter keeps one.`}>
          <defs>
            {(['up', 'down'] as const).map((way) => (
              <linearGradient key={way} id={`${id}-${way}`} className={way} gradientUnits="userSpaceOnUse" x1={lw + 8} x2={plan.rx} y1={0} y2={0}>
                <stop offset="0" /><stop offset="0.24" /><stop offset="0.5" stopOpacity={0.5} /><stop offset="0.76" /><stop offset="1" />
              </linearGradient>
            ))}
          </defs>
          <text className="colhead" x={lw} y={14} textAnchor="end">On your mix</text>
          <text className="colhead" x={w - 2} y={14} textAnchor="end">On its own</text>
          {order.map((r) => <Lying key={r.key} r={r} plan={plan} paint={paint(r.way)} fresh={!first.current} k={rows.indexOf(r)} />)}
          {mine && <Lifted key="kept" r={mine} plan={plan} kept pace={PACE} runs={rest === mine.key} />}
          {asked && asked !== mine && <Lifted key={held ? 'beside' : 'asked'} beside={held} r={asked} plan={plan} runs={rest === asked.key} pace={ALONG} />}
        </svg>
      </div>
      <p className="sr" role="status">{said}</p>
      {children}
      <figcaption className="chart-key keys" role="group" aria-label="Bring one group forward">
        {([['up', 'k-top', 'Rises up the order', ups], ['down', 'k-neg', 'Falls or holds', rows.length - ups]] as const).map(([way, dot, words, n]) => (
          <button key={way} type="button" disabled={!n} aria-pressed={kept === way} onClick={() => setKept((k) => (k === way ? null : way))}
            onPointerEnter={(e) => { if (e.pointerType !== 'touch') setOver(way); }} onPointerLeave={() => setOver(null)}><i className={dot} />{words} <span className="num">{n}</span></button>
        ))}
      </figcaption>
    </figure>
  );
}
