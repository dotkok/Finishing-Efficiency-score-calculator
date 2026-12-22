/**
 * What a score is, as the pile of parts it is made of: each slab is as thick
 * as the part counts for, and filled as far as the player beats the rest of
 * their position on it. Every number is the model's own (out.ts PART_W, the
 * position's weights, and `p` in outfield.json).
 */
import { WEIGHTS } from '../../engine/fes.ts';
import type { Ranked } from '../../model.ts';
import type { LensId, OutData } from '../../out.ts';
import { lensOf, PART_NAMES, PART_W, roleOf, SKILLS } from '../../out.ts';
import type { Layer } from '../../spatial/components/LayerStack.tsx';
import { LayerStack } from '../../spatial/components/LayerStack.tsx';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { pctOn } from '../OutPanel.tsx';

/** Finishing is FES, which has four parts of its own; how each player does on them is not in this season's scores. */
const FES_PARTS: Layer[] = [['Goal overperformance', WEIGHTS.WGP], ['Shot selection', WEIGHTS.SSQ], ['Conversion', WEIGHTS.CE], ['Big-chance finishing', WEIGHTS.BCC]]
  .map(([name, weight]) => ({ name: name as string, weight: weight as number }));

export function MeasureCard({ id, out, p, board, ranks }: {
  id: LensId; out: OutData;
  /** Whose parts fill the slabs: whoever is pinned, or the leader. */
  p: Ranked; board: readonly Ranked[];
  /** Pressing where this was asked ranks the board by it. */
  ranks: boolean;
}) {
  const l = lensOf(id);
  const role = roleOf(out, p.o!.role);
  const own = board.filter((r) => r.o!.role === p.o!.role);
  const all = id === 'all';
  const fes = id === 'fin';
  const layers: Layer[] = fes ? FES_PARTS : all
    ? SKILLS.filter((x) => role.w[x.i] > 0).map((x) => {
      const v = pctOn(own, p, x.i);
      return { name: x.name, weight: role.w[x.i], fill: Number.isFinite(v) ? v / 100 : null, note: Number.isFinite(v) ? String(Math.round(v)) : '—' };
    })
    : PART_NAMES[l.i].map((name, k) => {
      const v = p.o!.p[l.i]?.[k];
      const has = v !== null && v !== undefined;
      return { name, weight: PART_W[l.i][k], fill: has ? v / 100 : null, note: has ? String(Math.round(v)) : '—' };
    });
  const one = role.many.slice(0, -1);
  const share = all ? null : role.w[l.i];
  return (
    <DepthCard className="mc">
      <div className="mc-head sp-z" style={z(22)}>
        <p className="mc-name">{l.name}</p>
        {share !== null && <p className="mc-share num">{share ? `${Math.round(share * 100)}% of a ${one}’s overall` : `not counted in a ${one}’s overall`}</p>}
      </div>
      <p className="mc-what sp-z" style={z(14)}>{l.what[0].toUpperCase() + l.what.slice(1)}.</p>
      <div className="mc-pile sp-z" style={z(8)}>
        <p className="mc-cols num" aria-hidden="true"><span>counts</span>{!fes && <span>ahead of</span>}</p>
        <LayerStack layers={layers} 
          label={`${l.name} is made of ${layers.map((x) => `${x.name}, ${Math.round(x.weight * 100)}%${x.fill === null || x.fill === undefined ? '' : `, where ${p.name} is ahead of ${x.note}%`}`).join('; ')}.`} />
      </div>
      <p className="mc-key sp-z" style={z(10)}>The thicker a slab, the more it counts. {!fes && ` The colour is the share of ${role.many} ${p.name} is ahead of.`}{ranks && ' Press to rank by it.'}</p>
    </DepthCard>
  );
}
