/**
 * A season of shots on a printed half pitch, goal at the top.
 * Understat coordinates: X runs 0 -> 1 toward the goal being attacked, Y runs
 * across with low values on the attacker's right (checked 2026-11-27 against
 * right- and left-sided players), so across = 1 - Y with the goal at the top.
 * Pitch 105 x 68 m. Goals gold, saved shots solid ink, the rest hollow; size
 * = xG. Under Full motion the shots arrive in date order (CSS, off in the
 * Lighter and Still tiers).
 *
 * Round R2: `upto` shows only the first n shots in date order (the season
 * replay; each new shot blooms as it mounts) and rings the latest; `Pitch` is
 * shared with the league zone maps.
 *
 * 2026-12-09: point at a shot (or step through them with the arrow keys) and
 * it is named, here and in every other chart of the same shots (charts/link.ts).
 * `rival` draws a second player's season on the same pitch, gold against ink.
 */
import { useMemo, useRef, useState } from 'react';
import type { Shot } from '../data.ts';
import { Tip } from '../charts/kit.tsx';
import { setHotShot, useHotShot } from '../charts/link.ts';
import { ShotNote } from './shotwords.tsx';

export const PITCH_L = 105;
export const PITCH_W = 68;
const L = PITCH_L;
const W = PITCH_W;

export const pitchHeight = (width: number) => Math.round((width * 52.5) / W);

/** The half pitch's markings, for a drawing `width` wide (goal at the top). */
export function Pitch({ width }: { width: number }) {
  const H = pitchHeight(width);
  const mx = (m: number) => (m / W) * width;
  const my = (m: number) => (m / 52.5) * H;
  return (
    <g className="pitch" aria-hidden="true">
      <rect x={0.5} y={0.5} width={width - 1} height={H - 1} />
      <rect x={mx(W / 2 - 20.16)} y={0.5} width={mx(40.32)} height={my(16.5)} />
      <rect x={mx(W / 2 - 9.16)} y={0.5} width={mx(18.32)} height={my(5.5)} />
      <line x1={mx(W / 2 - 3.66)} x2={mx(W / 2 + 3.66)} y1={1} y2={1} className="goal" />
      <circle cx={mx(W / 2)} cy={my(11)} r={1.5} className="spot" />
      <path d={`M ${mx(W / 2 - 7.3)} ${my(16.5)} A ${mx(9.15)} ${my(9.15)} 0 0 0 ${mx(W / 2 + 7.3)} ${my(16.5)}`} />
      <path d={`M ${mx(W / 2 - 9.15)} ${H} A ${mx(9.15)} ${my(9.15)} 0 0 1 ${mx(W / 2 + 9.15)} ${H}`} />
    </g>
  );
}

export const byDate = (a: Shot, b: Shot) => a.date.localeCompare(b.date) || a.minute - b.minute;

const count = (list: readonly Shot[]) => ({ n: list.length, g: list.filter((s) => s.outcome === 'goal').length });

export function ShotMap({ shots, width = 320, caption, upto, rival, names, lit }: {
  shots: readonly Shot[];
  width?: number;
  caption?: string;
  /** The replay: only the first `upto` shots in date order. */
  upto?: number | null;
  /** A second player's shots on the same pitch. */
  rival?: readonly Shot[];
  /** Who is who, when two share the pitch. */
  names?: [string, string];
  /** Shots to keep bright while the rest step back. */
  lit?: ((s: Shot) => boolean) | null;
}) {
  const H = pitchHeight(width);
  const sx = (y: number) => (1 - y) * width; // across
  // along, goal at the top; a shot from the own half sits on the bottom edge
  const sy = (x: number) => Math.min(1, Math.max(0, (1 - x) * (L / 52.5))) * H;
  const ordered = useMemo(() => [...shots, ...(rival ?? [])].sort(byDate), [shots, rival]);
  const theirs = useMemo(() => new Set(rival ?? []), [rival]);
  const shown = upto === null || upto === undefined ? ordered : ordered.slice(0, upto);
  const goals = shown.filter((s) => s.outcome === 'goal').length;
  const onT = shown.filter((s) => s.on_target).length;
  const xg = shown.reduce((t, s) => t + (Number(s.xG) || 0), 0);
  const replay = upto !== null && upto !== undefined;
  const step = !replay && ordered.length ? Math.min(14, 1200 / ordered.length) : 0;
  const last = replay && shown.length ? shown[shown.length - 1] : null;
  // marks scale with the map up to the panel's size, then stop: a big map
  // spreads the shots out instead of inflating them
  const scale = Math.min(width, 340) / 34;
  const rOf = (s: Shot) => 2 + Math.sqrt(Math.max(0, Number(s.xG) || 0)) * scale;

  const svg = useRef<SVGSVGElement>(null);
  const hot = useHotShot();
  const at = hot ? shown.indexOf(hot) : -1;
  // the note belongs where the pointer is; elsewhere the same shot is ringed
  const [mine, setMine] = useState(false);
  const point = (s: Shot | null) => {
    setMine(!!s);
    setHotShot(s);
  };
  const pick = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    const k = b.width / width;
    const x = (e.clientX - b.left) / k;
    const y = (e.clientY - b.top) / k;
    let best: Shot | null = null;
    let bd = 12;
    for (const s of shown) {
      const d = Math.hypot(sx(s.y) - x, sy(s.x) - y) - rOf(s);
      // inside two circles at once, the smaller one is the one meant
      const score = d < 0 ? rOf(s) / 1000 : d;
      if (score < bd) {
        bd = score;
        best = s;
      }
    }
    return best;
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') point(null);
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && shown.length) {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      point(shown[at < 0 ? (d > 0 ? 0 : shown.length - 1) : (at + d + shown.length) % shown.length]);
    }
  };
  const k = svg.current ? svg.current.getBoundingClientRect().width / width || 1 : 1;
  const a = count(shots);
  const b = count(rival ?? []);
  const said = rival && names
    ? `${names[0]}: ${a.n} shots, ${a.g} goals. ${names[1]}: ${b.n} shots, ${b.g} goals.`
    : `${shown.length} shots: ${goals} goals, ${onT} on target, ${xg.toFixed(1)} xG.`;

  return (
    <figure className={`shotmap${rival ? ' duel' : ''}`}>
      <div className="sm-plot">
        <svg ref={svg} width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="application" tabIndex={0}
          aria-label={`Shot map. ${said} The left and right arrow keys read them one by one.`}
          onPointerMove={(e) => { if (e.pointerType !== 'touch') point(pick(e)); }}
          onPointerDown={(e) => { if (e.pointerType === 'touch') point(pick(e)); }}
          onPointerLeave={(e) => { if (e.pointerType !== 'touch') point(null); }}
          onKeyDown={key} onBlur={() => point(null)}>
          <Pitch width={width} />
          <g className="shots">
            {shown.map((s, i) => {
              const cls = s.outcome === 'goal' ? 'goal' : s.on_target ? 'on' : 'off';
              const bright = at >= 0 ? i === at : lit ? lit(s) : true;
              return (
                <circle key={i} className={`${cls}${theirs.has(s) ? ' rival' : ''}${bright ? '' : ' dim'}`} cx={sx(s.y)} cy={sy(s.x)} r={rOf(s)}
                  style={step ? { animationDelay: `${Math.round(i * step)}ms` } : undefined} />
              );
            })}
          </g>
          {last && <circle className="latest" cx={sx(last.y)} cy={sy(last.x)} r={rOf(last) + 2} />}
          {at >= 0 && <circle className="pointed" cx={sx(shown[at].y)} cy={sy(shown[at].x)} r={rOf(shown[at]) + 3.5} aria-hidden="true" />}
        </svg>
        {at >= 0 && mine && (
          <Tip x={sx(shown[at].y) * k} y={sy(shown[at].x) * k + (sy(shown[at].x) < H * 0.4 ? 84 : 0)} w={width * k}>
            <ShotNote s={shown[at]} who={names && rival ? names[theirs.has(shown[at]) ? 1 : 0] : undefined} />
          </Tip>
        )}
      </div>
      <figcaption className="chart-key">
        {rival && names ? (
          <>
            <span><i className="k-goal" />{names[0]}: <b className="num">{a.n}</b> shots, <b className="num">{a.g}</b> goals</span>
            <span><i className="k-b" />{names[1]}: <b className="num">{b.n}</b> shots, <b className="num">{b.g}</b> goals</span>
            <span className="muted">filled = goal · size = xG</span>
          </>
        ) : (
          <>
            <span><i className="k-goal" />Goal <b className="num">{goals}</b></span>
            <span><i className="k-on" />On target <b className="num">{onT}</b></span>
            <span><i className="k-off" />Off target or blocked</span>
            <span className="muted">size = xG</span>
          </>
        )}
        {caption && <span className="muted">{caption}</span>}
      </figcaption>
    </figure>
  );
}
