/**
 * A player's season of shots on a printed half pitch, goal at the top.
 * Understat coordinates: X runs 0 -> 1 toward the goal being attacked, Y runs
 * across with low values on the attacker's right (checked 2026-11-27 against
 * right- and left-sided players), so across = 1 - Y with the goal at the top.
 * Pitch 105 x 68 m. Goals gold, saved shots solid ink, the rest hollow; size
 * = xG. Under Full motion the shots arrive in date order (CSS, off in the
 * Lighter and Still tiers).
 */
import { useMemo } from 'react';
import type { Shot } from '../data.ts';

const L = 105;
const W = 68;

export function ShotMap({ shots, width = 320, caption }: { shots: readonly Shot[]; width?: number; caption?: string }) {
  const H = Math.round((width * 52.5) / W);
  const sx = (y: number) => (1 - y) * width; // across
  // along, goal at the top; a shot from the own half sits on the bottom edge
  const sy = (x: number) => Math.min(1, Math.max(0, (1 - x) * (L / 52.5))) * H;
  const mx = (m: number) => (m / W) * width;
  const my = (m: number) => (m / 52.5) * H;
  const ordered = useMemo(() => [...shots].sort((a, b) => a.date.localeCompare(b.date) || a.minute - b.minute), [shots]);
  const goals = shots.filter((s) => s.outcome === 'goal').length;
  const onT = shots.filter((s) => s.on_target).length;
  const xg = shots.reduce((t, s) => t + (Number(s.xG) || 0), 0);
  const step = ordered.length ? Math.min(14, 1200 / ordered.length) : 0;

  return (
    <figure className="shotmap">
      <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img"
        aria-label={`${shots.length} shots: ${goals} goals, ${onT} on target, ${xg.toFixed(1)} xG.`}>
        <g className="pitch" aria-hidden="true">
          <rect x={0.5} y={0.5} width={width - 1} height={H - 1} />
          <rect x={mx(W / 2 - 20.16)} y={0.5} width={mx(40.32)} height={my(16.5)} />
          <rect x={mx(W / 2 - 9.16)} y={0.5} width={mx(18.32)} height={my(5.5)} />
          <line x1={mx(W / 2 - 3.66)} x2={mx(W / 2 + 3.66)} y1={1} y2={1} className="goal" />
          <circle cx={mx(W / 2)} cy={my(11)} r={1.5} className="spot" />
          <path d={`M ${mx(W / 2 - 7.3)} ${my(16.5)} A ${mx(9.15)} ${my(9.15)} 0 0 0 ${mx(W / 2 + 7.3)} ${my(16.5)}`} />
          <path d={`M ${mx(W / 2 - 9.15)} ${H} A ${mx(9.15)} ${my(9.15)} 0 0 1 ${mx(W / 2 + 9.15)} ${H}`} />
        </g>
        <g className="shots">
          {ordered.map((s, i) => {
            const r = 2 + Math.sqrt(Math.max(0, Number(s.xG) || 0)) * (width / 34);
            const cls = s.outcome === 'goal' ? 'goal' : s.on_target ? 'on' : 'off';
            return (
              <circle key={i} className={cls} cx={sx(s.y)} cy={sy(s.x)} r={r}
                style={{ animationDelay: `${Math.round(i * step)}ms` }}>
                <title>{`${s.minute}′ ${s.outcome}, xG ${Number(s.xG).toFixed(2)}${s.situation === 'Penalty' ? ', penalty' : ''}`}</title>
              </circle>
            );
          })}
        </g>
      </svg>
      <figcaption className="chart-key">
        <span><i className="k-goal" />Goal <b className="num">{goals}</b></span>
        <span><i className="k-on" />On target <b className="num">{onT}</b></span>
        <span><i className="k-off" />Off target or blocked</span>
        {caption && <span className="muted">{caption}</span>}
      </figcaption>
    </figure>
  );
}
