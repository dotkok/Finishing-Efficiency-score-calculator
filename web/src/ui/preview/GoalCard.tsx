/**
 * A goal as television shows it: the two sides, the score with the goal just
 * in it, the minute, who scored and who set it up. The number that changed
 * turns over as the card comes up.
 */
import type { Goal } from '../../out.ts';
import type { Score } from '../../scores.ts';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import './goal.css';

export function GoalCard({ g, score, full }: {
  g: Goal;
  /** How it stood; without it the card has the sides and no numbers. */
  score: Score | null;
  /** A player's name in full. */
  full: (pid: number) => string;
}) {
  const sides = score ? [{ name: score.home, n: score.h, scored: score.atHome }, { name: score.away, n: score.a, scored: !score.atHome }]
    : [{ name: g.t, n: null, scored: true }, ...(g.o ? [{ name: g.o, n: null, scored: false }] : [])];
  const from = g.a ? full(g.a) : score?.assist;
  return (
    <DepthCard className="gc">
      <div className="gc-bug sp-z" style={z(20)}>
        <ul>
          {sides.map((s) => (
            <li key={s.name} className={s.scored ? 'on' : undefined}>
              <span>{s.name}</span>
              {s.n !== null && <b className="num">{s.scored ? <i className="gc-turn"><u aria-hidden="true">{s.n - 1}</u><em>{s.n}</em></i> : s.n}</b>}
            </li>
          ))}
        </ul>
        <p className="gc-min num">{score?.minute ?? g.m}′</p>
      </div>
      <dl className="gc-who sp-z" style={z(12)}>
        <div><dt>{g.only === 'pen' ? 'Penalty' : 'Goal'}</dt><dd>{full(g.s)}</dd></div>
        {from ? <div><dt>Assist</dt><dd>{from}</dd></div> : g.only !== 'pen' && score && <div><dt>Assist</dt><dd className="none">None</dd></div>}
      </dl>
    </DepthCard>
  );
}
