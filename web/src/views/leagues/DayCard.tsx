/** A player's card for one match, beside the season's own (ui/preview/PlayerCard.tsx): the same card, with that day's figures on it. */
import type { Ranked } from '../../model.ts';
import type { Game, LensId } from '../../out.ts';
import { lensOf, SKILLS } from '../../out.ts';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { Bust } from '../../ui/Bust.tsx';

/** One match says too little about finishing, so it has six scores and not seven. */
const SIX = SKILLS.filter((l) => l.id !== 'fin');
const many = (n: number, one: string) => (n === 1 ? `a ${one}` : `${n} ${one}s`);

export function DayCard({ r, g, by, when }: { r: Ranked; g: Game; by: LensId; when: string }) {
  const best = SIX.filter((l) => Number.isFinite(g.s[l.id])).sort((a, b) => g.s[b.id] - g.s[a.id])[0];
  const did = [g.g ? many(g.g, 'goal') : '', g.a ? (g.a === 1 ? 'an assist' : `${g.a} assists`) : ''].filter(Boolean).join(' and ');
  return (
    <DepthCard className="pc">
      <div className="pc-top">
        <span className="pc-face sp-z" style={z(10)}><Bust pid={r.o!.pid} name={r.name} /></span>
        <div className="pc-who sp-z" style={z(20)}><p className="pc-name">{r.name}</p><p className="pc-club">{when}</p><p className="pc-place">{g.mins} minutes{did && `, ${did}`}</p></div>
        <p className="pc-score sp-z" style={z(38)}><b>{(g.s[by] ?? NaN).toFixed(1)}</b><span>{by === 'all' ? 'Match score' : lensOf(by).name}</span></p>
      </div>
      <div className="pc-low sp-z" style={z(14)}>
        <span className="pc-seven" role="img" aria-label={SIX.map((l) => `${l.name} ${Number.isFinite(g.s[l.id]) ? g.s[l.id].toFixed(1) : 'none'}`).join(', ')}>
          {SIX.map((l) => <i key={l.id} className={l === best ? 'on' : undefined}><b style={{ height: `${(g.s[l.id] || 0) * 10}%` }} /></i>)}
        </span>
        <p>{best && <span>Best that day at {best.name.toLowerCase()} <b className="num">{g.s[best.id].toFixed(1)}</b></span>}<span className="pc-gap">Against every match played in that position</span></p>
      </div>
    </DepthCard>
  );
}
