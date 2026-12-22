/**
 * What a score is, as the pile of parts it is made of: each slab is as thick
 * as the part counts for, and filled as far as the player beats the rest of
 * their position on it. Every number is the model's own (out.ts PART_W, the
 * position's weights, `p` in outfield.json, and for Finishing fin.ts).
 */
import { WEIGHTS } from '../../engine/fes.ts';
import type { Ranked } from '../../model.ts';
import { COMPONENTS } from '../../model.ts';
import type { LensId, OutData } from '../../out.ts';
import { lensOf, PART_NAMES, PART_W, roleOf, SKILLS } from '../../out.ts';
import type { Layer } from '../../spatial/components/LayerStack.tsx';
import { LayerStack } from '../../spatial/components/LayerStack.tsx';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { pctOn } from '../OutPanel.tsx';
import { useFin } from './fin.ts';

/** A slab filled as far as they are ahead; hatched, with a dash, where there is nothing to go by. */
const slab = (name: string, weight: number, v: number | null | undefined): Layer =>
  (v === null || v === undefined || !Number.isFinite(v) ? { name, weight, fill: null, note: '—' } : { name, weight, fill: v / 100, note: String(Math.round(v)) });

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
  const fin = useFin(out);
  const fes = id === 'fin';
  const parts = fes && fin ? fin(p.o!) : null;
  // Finishing's parts come a moment after the first card: empty until then, and plain if they cannot be had
  const filled = !fes || fin !== null;
  const none = fes && !!fin && !parts;
  const layers: Layer[] = fes ? COMPONENTS.map(({ k, name }, i) => (fin ? slab(name, WEIGHTS[k], parts?.[i]) : { name, weight: WEIGHTS[k], ...(filled && { fill: 0, note: '' }) }))
    : all ? SKILLS.filter((x) => role.w[x.i] > 0).map((x) => slab(x.name, role.w[x.i], pctOn(own, p, x.i)))
      : PART_NAMES[l.i].map((name, k) => slab(name, PART_W[l.i][k], p.o!.p[l.i]?.[k]));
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
        <p className="mc-cols num" aria-hidden="true"><span>counts</span>{filled && <span>ahead of</span>}</p>
        <LayerStack layers={layers} words={212}
          label={`${l.name} is made of ${layers.map((x) => `${x.name}, ${Math.round(x.weight * 100)}%${x.fill === null || !x.note ? '' : `, where ${p.name} is ahead of ${x.note}%`}`).join('; ')}.`} />
      </div>
      <p className="mc-key sp-z" style={z(10)}>The thicker a slab, the more it counts. {none ? ` ${p.name} has had ten shots or fewer, too few for a Finishing score.` : filled && ` The colour is the share of ${role.many} ${fes ? 'with a Finishing score ' : ''}${p.name} is ahead of.`}{ranks && ' Press to rank by it.'}</p>
    </DepthCard>
  );
}
