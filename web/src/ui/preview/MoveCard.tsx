/** Why somebody moved when the weights did: the scores that did it, in points of their overall (why.ts). */
import type { Ranked } from '../../model.ts';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import type { Why } from '../../why.ts';
import { ord } from '../primitives.tsx';
import './move.css';

const signed = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** Their own score on it, and what your weights did to how much it counts. */
function told({ v, was, now }: Why['reasons'][number]) {
  const score = v === null ? 'Too little to judge, so taken as average' : `Scores ${v.toFixed(1)}`;
  if (pct(now) === pct(was)) return `${score}. It still counts for ${pct(now)}.`;
  if (!Math.round(now * 100)) return `${score}, and it no longer counts (was ${pct(was)}).`;
  return `${score}, and it counts for ${pct(now)} (was ${Math.round(was * 100) ? pct(was) : 'nothing'}).`;
}

export function MoveCard({ r, from, to, why, names }: {
  r: Ranked;
  /** Their place on its own weights, and on the reader's. */
  from: number; to: number; why: Why;
  /** What each score is called. */
  names: readonly string[];
}) {
  const gain = from - to;
  const moved = why.reasons.filter((x) => Math.abs(x.d) >= 0.05).slice(0, 3);
  const most = Math.max(...moved.map((x) => Math.abs(x.d)), 0.01);
  const diff = why.after - why.before;
  // a place is against everybody else, so it can go the other way from the score
  const odd = gain > 0 && diff < -0.05 ? ' Their score fell, but others fell further.' : gain < 0 && diff > 0.05 ? ' Their score rose, but others rose further.' : '';
  return (
    <DepthCard className="vc">
      <div className="vc-top">
        <div className="sp-z" style={z(16)}>
          <p className="vc-name">{r.name}</p>
          <p className="vc-club">{r.squad} · {r.league}</p>
        </div>
        <p className={`vc-gain num sp-z${gain > 0 ? ' up' : ''}`} style={z(26)}><b>{gain ? `${gain > 0 ? '+' : '−'}${Math.abs(gain)}` : '0'}</b><span>{Math.abs(gain) === 1 ? 'place' : 'places'}</span></p>
      </div>
      <p className="vc-from sp-z" style={z(12)}>{gain ? `${ord(from)} on its own weights, ${ord(to)} on your mix.` : `${ord(to)} on both.`}{odd}</p>
      {moved.length > 0 ? (
        <>
          <p className="vc-sum sp-z" style={z(9)}>Overall score: <b className="num">{why.before.toFixed(1)}</b> before, <b className="num">{why.after.toFixed(1)}</b> on your mix. What changed it most, in points:</p>
          <ul className="vc-why sp-z" style={z(9)}>
            {moved.map((x) => (
              <li key={x.i} className={x.d > 0 ? 'up' : undefined}>
                <p><span>{names[x.i]}</span><b className="num">{signed(x.d)}</b></p>
                <i aria-hidden="true"><u style={{ width: `${(100 * Math.abs(x.d)) / most}%` }} /></i>
                <small>{told(x)}</small>
              </li>
            ))}
          </ul>
        </>
      ) : <p className="vc-sum sp-z" style={z(9)}>{Math.abs(diff) < 0.05 ? 'Your weights leave their score where it was.' : `Overall score: ${why.before.toFixed(1)} before, ${why.after.toFixed(1)} on your mix.`}</p>}
    </DepthCard>
  );
}
