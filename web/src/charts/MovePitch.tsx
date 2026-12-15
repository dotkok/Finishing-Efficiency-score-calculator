/**
 * One goal's move on a pitch, and the key to it (2026-12-15).
 * ============================================================
 * Every touch is a numbered mark, in order. Every way the ball travels has
 * its own line and its own end, so the kinds can be told apart in one colour:
 * a pass is a plain line, a carry a ripple (the mark coaches draw for running
 * with the ball), a cross bows out and ends in two arrowheads, a shot is a
 * double line. The geometry is charts/moves.ts; this only draws it.
 * Used by the goals (GoalMoves.tsx) and by About's "two names" (Names.tsx).
 */
import { useMemo } from 'react';
import type { Goal } from '../out.ts';
import { Field } from './field.tsx';
import type { End, Frame, Layout, Pt, Shape, Way } from './moves.ts';
import { ballAt, dOf, labelsOf, layout, legsOf, shapeOf, upTo, wave } from './moves.ts';

const HEAD = 'M0 0 L-10 -5 L-7 0 L-10 5 Z';
const OPEN = 'M-8 -5.5 L0 0 L-8 5.5';
function Tail({ way, end, tip, angle }: { way: Way; end: End; tip: Pt; angle: number }) {
  const at = `translate(${tip.x.toFixed(1)} ${tip.y.toFixed(1)}) rotate(${angle.toFixed(1)})`;
  if (way === 'gap' || end === 'none') return null;
  if (end === 'save') return <path className="stop" d="M1 -8 L1 8" transform={at} />;
  if (end === 'miss') return <path className="stop" d="M-5 -5 L5 5 M5 -5 L-5 5" transform={at} />;
  if (end === 'post') return <g transform={at}><rect className="post" x={-1} y={-5} width={10} height={10} /></g>;
  if (way === 'cross') return <g transform={at}><path className="head" d={HEAD} /><path className="head" d={HEAD} transform="translate(-9 0)" /></g>;
  if (way === 'throw' || way === 'clear') return <path className="open" d={OPEN} transform={at} />;
  if (end === 'goal') return <path className="head" d="M1 0 L-14 -8 L-10 0 L-14 8 Z" transform={at} />;
  return <path className="head" d={HEAD} transform={at} />;
}
/** A shot is two lines: one wide stroke with the paper showing down its middle. */
function Stroke({ way, pts }: { way: Way; pts: readonly Pt[] }) {
  if (pts.length < 2) return null;
  const d = dOf(pts);
  return <><path className={`w ${way}`} d={d} />{way === 'shot' && <path className="w shot core" d={d} />}</>;
}
function Mark({ shape, r }: { shape: Shape; r: number }) {
  if (shape === 'tackle') return <path className="disc" d={`M0 ${-r * 1.3} L${r * 1.3} 0 L0 ${r * 1.3} L${-r * 1.3} 0 Z`} />;
  if (shape === 'interception') return <rect className="disc" x={-r * 0.95} y={-r * 0.95} width={r * 1.9} height={r * 1.9} />;
  if (shape === 'block') return <path className="disc" d={`M${-r * 0.6} ${-r * 1.05} H${r * 0.6} L${r * 1.2} 0 L${r * 0.6} ${r * 1.05} H${-r * 0.6} L${-r * 1.2} 0 Z`} />;
  return <circle className={shape === 'touch' ? 'disc loose' : 'disc'} r={r} />;
}

/** The words beside a name where the mark alone would not say enough. */
const SAY: Record<string, string> = { tackle: 'tackle', interception: 'interception', block: 'block', 'ball-touch': 'touch', save: 'saved', miss: 'missed', post: 'off the post', 'throw-in': 'throw-in', clearance: 'clearance', 'free-kick': 'free kick', 'penalty-save': 'saved' };

export function MovePitch({ g, f, t, gold, label, hot = null, onHot, onPress, scored, children }: {
  g: Goal; f: Frame;
  /** Where the move has got to: touch k at k, the goal at the number of touches. */
  t: number;
  /** Whose touches are gold. */
  gold: (pid: number) => boolean;
  label: string;
  /** The touch pointed at, here or in the list. */
  hot?: number | null; onHot?: (k: number | null) => void; onPress?: (k: number) => void;
  /** Ring the goal: the move has ended. */
  scored?: boolean;
  children?: React.ReactNode;
}) {
  const L: Layout = useMemo(() => layout(g.e, f), [g, f]);
  const names = useMemo(() => {
    const said = g.e.map((e) => [...e] as typeof e);
    said.forEach((e) => { if (SAY[e[4]]) e[1] = `${e[1]}, ${SAY[e[4]]}`; });
    return labelsOf(L, said, (p) => (gold(p) ? 0 : p === g.s ? 1 : 2));
  }, [L, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = g.e.length;
  const now = Math.min(n - 1, Math.floor(t + 1e-6));
  const ball = ballAt(L, t);
  const on = Math.abs(t - Math.round(t)) < 1e-6 && t < n;   // resting at a touch
  const W = 105 * f.s;
  const m = (v: number) => v * f.s;
  return (
    <div className="fchart move one">
      <svg width={f.w} height={f.h} role="img" aria-label={label} onPointerLeave={() => onHot?.(null)}>
        <g transform={`translate(${f.ox} ${f.oy})`}>
          <path className="net" aria-hidden="true" d={`M${W} ${m(34 - 3.66)} h${m(2.2)} v${m(7.32)} h${-m(2.2)} M${W + m(0.75)} ${m(34 - 3.66)} v${m(7.32)} M${W + m(1.5)} ${m(34 - 3.66)} v${m(7.32)} M${W} ${m(32.2)} h${m(2.2)} M${W} ${m(34)} h${m(2.2)} M${W} ${m(35.8)} h${m(2.2)}`} />
          <Field w={W} />
        </g>
        {L.nodes.map((q) => q.off && (
          <g key={`o${q.k}`} className="lead" aria-hidden="true"><line x1={q.ax} y1={q.ay} x2={q.x} y2={q.y} /><circle cx={q.ax} cy={q.ay} r={2} /></g>
        ))}
        {/* what is still to come, faintly, then what has been */}
        {L.lines.map((l, j) => {
          const me = gold(g.e[l.k][0]) && l.way !== 'gap' ? ' me' : '';
          const done = t >= l.k + l.f1 - 1e-6;
          const part = !done && t > l.k + l.f0;
          const lit = hot === l.k ? ' on' : '';
          return (
            <g key={j} className={`leg ${l.way}${me}${lit}`}>
              {!done && <g className="next"><Stroke way={l.way} pts={l.pts} /><Tail {...l} /></g>}
              {done && <><Stroke way={l.way} pts={l.pts} /><Tail {...l} /></>}
              {part && <Stroke way={l.way} pts={upTo(l.pts, (t - l.k - l.f0) / (l.f1 - l.f0))} />}
            </g>
          );
        })}
        {scored && (
          <g className="burst" transform={`translate(${L.goal.x} ${L.goal.y})`} aria-hidden="true"><circle r={9} /><circle r={9} /></g>
        )}
        {L.nodes.map((q) => (
          <g key={q.k} className={`tch${gold(g.e[q.k][0]) ? ' me' : ''}${q.k > now ? ' next' : ''}${hot === q.k ? ' on' : ''}${on && q.k === now ? ' now' : ''}`} transform={`translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})`} aria-hidden="true">
            {on && q.k === now && <circle className="halo" r={L.r + 5} />}
            <Mark shape={q.shape} r={L.r} />
            <text className="no" y={4} textAnchor="middle">{q.k + 1}</text>
          </g>
        ))}
        {names.map((q) => <text key={q.k} className={`nm${gold(g.e[q.k][0]) ? ' me' : ''}${q.k > now ? ' next' : ''}`} x={q.x} y={q.y} textAnchor={q.anchor} aria-hidden="true">{q.text}</text>)}
        {!on && <circle className="ball" cx={ball.x} cy={ball.y} r={4.5} />}
        {onHot && L.nodes.map((q) => (
          <circle key={`h${q.k}`} className="hit" cx={q.x} cy={q.y} r={L.r + 7} onPointerEnter={(e) => { if (e.pointerType !== 'touch') onHot(q.k); }} onPointerLeave={() => onHot(null)} onClick={() => onPress?.(q.k)} />
        ))}
      </svg>
      {children}
    </div>
  );
}

// ── the key ─────────────────────────────────────────────────────────────

const WAY_NAME: Record<Way, string> = { pass: 'Pass', cross: 'Cross', throw: 'Throw-in', clear: 'Clearance', carry: 'Carry', shot: 'Shot', gap: 'Not on record' };
const END_NAME: Partial<Record<End, string>> = { save: 'Saved', miss: 'Missed', post: 'Off the post' };
const SHAPE_NAME: Partial<Record<Shape, string>> = { tackle: 'Won it: tackle', interception: 'Won it: interception', block: 'Won it: block', touch: 'A loose touch' };
const ORDER: Way[] = ['pass', 'cross', 'throw', 'clear', 'carry', 'shot', 'gap'];
function Swatch({ way, end = 'arrow' }: { way: Way; end?: End }) {
  const a = { x: 2, y: way === 'cross' ? 5 : 8 };
  const b = { x: 40, y: way === 'cross' ? 10 : 8 };
  const pts = way === 'carry' ? wave(a, b, 3.4, 10) : way === 'cross'
    ? Array.from({ length: 13 }, (_, i) => ({ x: a.x + (38 * i) / 12, y: 4 + Math.sin((i / 12) * Math.PI) * 8 })) : [a, b];
  const tip = pts[pts.length - 1];
  return (
    <svg width={48} height={16} aria-hidden="true">
      <g className={`leg ${way}`}><Stroke way={way} pts={pts} /><Tail way={way} end={way === 'gap' ? 'none' : end} tip={tip} angle={way === 'cross' ? -38 : 0} /></g>
    </svg>
  );
}

/** Only what is in the move on screen. */
export function MoveKey({ g, name, off }: {
  g: Goal;
  /** Whose touches are gold, in words. */
  name: string;
  /** Some touches had to step aside from where they were. */
  off?: boolean;
}) {
  const legs = legsOf(g.e);
  const ways = ORDER.filter((w) => legs.some((l) => l.way === w));
  const ends = (['save', 'miss', 'post'] as const).filter((e) => legs.some((l) => l.end === e));
  const shapes = [...new Set(g.e.map(shapeOf))].filter((s) => SHAPE_NAME[s]);
  return (
    <ul className="mv-key" aria-label="How to read the lines">
      <li><svg width={18} height={16} aria-hidden="true"><g className="tch me" transform="translate(9 8)"><circle className="disc" r={7} /></g></svg>{name}</li>
      {ways.map((w) => <li key={w} title={w === 'gap' ? 'The feed records a run with the ball only from about 15 metres, and not how a loose ball travelled.' : w === 'carry' ? 'A run with the ball of about 15 metres or more.' : undefined}><Swatch way={w} end={w === 'shot' ? 'goal' : 'arrow'} />{WAY_NAME[w]}</li>)}
      {ends.map((e) => <li key={e}><Swatch way="shot" end={e} />{END_NAME[e]}</li>)}
      {shapes.map((s) => <li key={s}><svg width={20} height={18} aria-hidden="true"><g className="tch" transform="translate(10 9)"><Mark shape={s} r={6.4} /></g></svg>{SHAPE_NAME[s]}</li>)}
      {off && <li><svg width={24} height={16} aria-hidden="true"><g className="lead"><line x1={4} y1={11} x2={17} y2={5} /><circle cx={4} cy={11} r={2} /></g></svg>Moved aside to be read; the dot is the true spot</li>}
    </ul>
  );
}
