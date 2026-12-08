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
 */
import { useMemo } from 'react';
import type { Shot } from '../data.ts';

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

export function ShotMap({ shots, width = 320, caption, upto }: {
  shots: readonly Shot[];
  width?: number;
  caption?: string;
  /** The replay: only the first `upto` shots in date order. */
  upto?: number | null;
}) {
  const H = pitchHeight(width);
  const sx = (y: number) => (1 - y) * width; // across
  // along, goal at the top; a shot from the own half sits on the bottom edge
  const sy = (x: number) => Math.min(1, Math.max(0, (1 - x) * (L / 52.5))) * H;
  const ordered = useMemo(() => [...shots].sort(byDate), [shots]);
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

  return (
    <figure className="shotmap">
      <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img"
        aria-label={`${shown.length} shots: ${goals} goals, ${onT} on target, ${xg.toFixed(1)} xG.`}>
        <Pitch width={width} />
        <g className="shots">
          {shown.map((s, i) => {
            const r = 2 + Math.sqrt(Math.max(0, Number(s.xG) || 0)) * scale;
            const cls = s.outcome === 'goal' ? 'goal' : s.on_target ? 'on' : 'off';
            return (
              <circle key={i} className={cls} cx={sx(s.y)} cy={sy(s.x)} r={r}
                style={step ? { animationDelay: `${Math.round(i * step)}ms` } : undefined}>
                <title>{`${s.date.slice(0, 10)}, ${s.minute}′: ${s.outcome}, xG ${Number(s.xG).toFixed(2)}${s.situation === 'Penalty' ? ', penalty' : ''}`}</title>
              </circle>
            );
          })}
        </g>
        {last && <circle className="latest" cx={sx(last.y)} cy={sy(last.x)} r={4 + Math.sqrt(Math.max(0, Number(last.xG) || 0)) * scale} />}
      </svg>
      <figcaption className="chart-key">
        <span><i className="k-goal" />Goal <b className="num">{goals}</b></span>
        <span><i className="k-on" />On target <b className="num">{onT}</b></span>
        <span><i className="k-off" />Off target or blocked</span>
        <span className="muted">size = xG</span>
        {caption && <span className="muted">{caption}</span>}
      </figcaption>
    </figure>
  );
}
