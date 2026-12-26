/** How even each league is: every club on one line, by its expected goals less the other side's. */
import { scaleLinear } from 'd3';
import type { Strength } from './figures.ts';
import { spreadOf } from './figures.ts';
import { usePoint, walk } from './point.tsx';

const R = 5.5;
export const signed2 = (v: number) => (Number.isFinite(v) ? `${v > 0.004 ? '+' : v < -0.004 ? '−' : ''}${Math.abs(v).toFixed(2)}` : '—');
/** Dots that would touch are stacked, up and down by turns. */
function stack(xs: number[]) {
  const put: { x: number; y: number }[] = [];
  for (const x of xs) {
    let y = 0;
    for (let k = 1; put.some((q) => Math.hypot(q.x - x, q.y - y) < 2 * R + 1); k++) y = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (R + 1);
    put.push({ x, y });
  }
  return put;
}

export function Even({ clubs, leagues, w, lit, onClub, onLeague }: {
  clubs: Strength[]; leagues: string[]; w: number; lit?: string | null;
  onClub: (lg: string, club: string) => void; onLeague?: (lg: string) => void;
}) {
  const p = usePoint<Strength & { n: number; of: number }>();
  const side = w >= 640;
  const pw = side ? w - 250 : w;
  const x = scaleLinear().domain([Math.min(0, ...clubs.map((c) => c.v)), Math.max(0, ...clubs.map((c) => c.v))]).range([R + 2, pw - R - 2]);
  const H = 66;
  return (
    <div className={`lx-even${side ? '' : ' narrow'}`} ref={p.box}>
      {leagues.map((lg, li) => {
        const cs = clubs.filter((c) => c.league === lg).sort((a, b) => b.v - a.v);
        const pos = stack(cs.map((c) => x(c.v)));
        const ends = [cs[0], cs[cs.length - 1]];
        return (
          <div key={lg} className="row" data-lg={leagues.length > 1 ? li : undefined}>
            {onLeague ? <button type="button" className="link lx-name" onClick={() => onLeague(lg)}>{lg}</button> : <span className="lx-name">{lg}</span>}
            <svg width={pw} height={H} role="group" aria-label={`${lg}: ${cs.length} clubs, from ${ends[0]?.name} to ${ends[1]?.name}`} onKeyDown={walk}>
              <line className="base" x1={0} x2={pw} y1={42} y2={42} />
              <line className="level" x1={x(0)} x2={x(0)} y1={20} y2={62} />
              {cs.map((c, i) => (
                <circle key={c.name} data-mark role="button" tabIndex={i ? -1 : 0} className={c.name === lit ? 'on' : undefined} cx={pos[i].x} cy={42 + pos[i].y} r={c.name === lit ? R + 1.5 : R}
                  aria-label={`${c.name}, ${signed2(c.v)} expected goals a game, ${i + 1} of ${cs.length}`} {...p.on(`${lg}|${c.name}`, { ...c, n: i + 1, of: cs.length }, () => onClub(lg, c.name))} />
              ))}
              {ends[0] && <text x={x(ends[0].v) + R} y={14} textAnchor="end">{ends[0].name}</text>}
              {ends[1] && <text x={Math.max(0, x(ends[1].v) - R)} y={14}>{ends[1].name}</text>}
            </svg>
            <span className="gap num"><b>±{spreadOf(cs.map((c) => c.v)).toFixed(2)}</b></span>
          </div>
        );
      })}
      {p.tip((c) => (
        <>
          <p className="tip-name">{c.name}</p>
          <p className="tip-sub">{c.n} of {c.of} in {c.league}</p>
          <p className="tip-nums num">{signed2(c.v)} xG a game</p>
        </>
      ))}
    </div>
  );
}
