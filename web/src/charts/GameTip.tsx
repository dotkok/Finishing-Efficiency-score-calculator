/** One match, on a chart's slip: against whom, when, and what it came to. */
import type { Game, LensId } from '../out.ts';
import { dayOf, lensOf } from '../out.ts';

export function GameTip({ g, by, name }: { g: Game; by: LensId; name?: string }) {
  const did = [g.g ? `${g.g} ${g.g === 1 ? 'goal' : 'goals'}` : '', g.a ? `${g.a} ${g.a === 1 ? 'assist' : 'assists'}` : ''].filter(Boolean).join(', ');
  return (
    <>
      {name && <p className="tip-sub">{name}</p>}
      <p className="tip-name">{g.home ? 'Home to' : 'Away at'} {g.opp}</p>
      <p className="tip-sub">{dayOf(g)} · {g.mins} minutes</p>
      <p className="tip-nums num">{lensOf(by).name} {g.s[by].toFixed(1)}{did && ` · ${did}`}</p>
    </>
  );
}
