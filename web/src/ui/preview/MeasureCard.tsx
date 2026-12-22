/**
 * What a score is, as the pile of parts it is made of: each slab is as thick
 * as the part counts for, and filled as far as the player beats the rest of
 * their position on it. Every number is the model's own (out.ts PART_W, the
 * position's weights, `p` in outfield.json, and for Finishing fin.ts).
 */
import { useMemo } from 'react';
import { median } from '../../charts/kit.tsx';
import { WEIGHTS } from '../../engine/fes.ts';
import type { Ranked } from '../../model.ts';
import { COMPONENTS } from '../../model.ts';
import type { LensId, OutData } from '../../out.ts';
import { lensOf, PART_NAMES, PART_W, roleOf, SKILLS } from '../../out.ts';
import type { Layer } from '../../spatial/components/LayerStack.tsx';
import { LayerStack } from '../../spatial/components/LayerStack.tsx';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { PARTS } from '../../parts.ts';
import { pctOn } from '../OutPanel.tsx';
import { useFin } from './fin.ts';

/** What is typical of a position: the middle of everyone in it, figure by figure. Worked out once for a board. */
const middles = new WeakMap<readonly Ranked[], Record<string, number>>();
function middle(own: readonly Ranked[]) {
  let c = middles.get(own);
  if (c) return c;
  c = {};
  for (const k of Object.keys(own[0]?.o!.c ?? {})) c[k] = median(own.map((r) => r.o!.c[k]).filter(Number.isFinite));
  // written a game but kept as a total, which people with more minutes have more of
  c.big = median(own.map((r) => r.o!.c.big / (r.o!.c.min / 90)).filter(Number.isFinite)) * (c.min / 90);
  middles.set(own, c);
  return c;
}

/** A slab filled as far as they are ahead; hatched, with a dash, where there is nothing to go by. */
const slab = (name: string, weight: number, v: number | null | undefined): Layer =>
  (v === null || v === undefined || !Number.isFinite(v) ? { name, weight, fill: null, note: '—' } : { name, weight, fill: v / 100, note: `${Math.round(v)}%` });

export function MeasureCard({ id, part, out, p, q, board, press, plain }: {
  id: LensId; out: OutData;
  /** One of its parts, pulled out of the pile and told in its own words. */
  part?: number;
  /** Whose parts fill the slabs: whoever is pinned, or the leader. */
  p: Ranked; board: readonly Ranked[];
  /** Set beside them: a mark on each slab, and their own number. */
  q?: Ranked | null;
  /** What pressing where this was asked does. */
  press?: string;
  /** Without what it counts for in the overall, where the reader has weights of their own. */
  plain?: boolean;
}) {
  const l = lensOf(id);
  const role = roleOf(out, p.o!.role);
  const own = useMemo(() => board.filter((r) => r.o!.role === p.o!.role), [board, p]);
  const all = id === 'all';
  const fin = useFin(out);
  const fes = id === 'fin';
  const parts = fes && fin ? fin(p.o!) : null;
  // two positions weigh the overall differently, so there one pile cannot speak for both
  const two = q && !(all && q.o!.role !== p.o!.role) ? q : null;
  const its = two ? board.filter((r) => r.o!.role === two.o!.role) : [];
  const theirs = two && fes && fin ? fin(two.o!) : null;
  const beside = (l: Layer, v: number | null | undefined): Layer => (two ? { ...l, mark: v === null || v === undefined || !Number.isFinite(v) ? null : v / 100, also: v === null || v === undefined || !Number.isFinite(v) ? '—' : `${Math.round(v)}%` } : l);
  // Finishing's parts come a moment after the first card: empty until then, and plain if they cannot be had
  const filled = !fes || fin !== null;
  const none = fes && !!fin && !parts;
  const layers: Layer[] = fes ? COMPONENTS.map(({ k, name }, i) => (fin ? beside(slab(name, WEIGHTS[k], parts?.[i]), theirs?.[i]) : { name, weight: WEIGHTS[k], ...(filled && { fill: 0, note: '' }) }))
    : all ? SKILLS.filter((x) => role.w[x.i] > 0).map((x) => beside(slab(x.name, role.w[x.i], pctOn(own, p, x.i)), two && pctOn(its, two, x.i)))
      : PART_NAMES[l.i].map((name, k) => beside({ ...slab(name, PART_W[l.i][k], p.o!.p[l.i]?.[k]), ...(!two && { sub: PARTS[l.i][k].fig(p.o!.c) }) }, two?.o!.p[l.i]?.[k]));
  const one = role.many.slice(0, -1);
  const share = all || plain ? null : role.w[l.i];
  // a phone has room for a smaller pile, and for the words beside it that are left
  const page = document.documentElement.clientWidth;
  const small = page < 460;
  const told = part === undefined || all || fes ? null : PARTS[l.i][part];
  return (
    <DepthCard className="mc">
      <div className="mc-head sp-z" style={z(22)}>
        <p className="mc-name">{l.name}</p>
        {share !== null && <p className="mc-share num">{share ? `${Math.round(share * 100)}% of a ${one}’s overall` : `not counted in a ${one}’s overall`}</p>}
      </div>
      {told ? (
        <>
          <p className="mc-what sp-z" style={z(14)}><b>{PART_NAMES[l.i][part!]}.</b> {told.what}</p>
          <dl className="mc-two sp-z" style={z(18)}>
            <div><dt>{p.name}</dt><dd className="num">{told.fig(p.o!.c)}</dd></div>
            <div><dt>A typical {one}</dt><dd className="num">{told.fig(middle(own))}</dd></div>
          </dl>
        </>
      ) : <p className="mc-what sp-z" style={z(14)}>{l.what[0].toUpperCase() + l.what.slice(1)}.</p>}
      <div className="mc-pile sp-z" style={z(8)}>
        <p className="mc-cols num" aria-hidden="true"><span>counts for</span>{filled && <span>better than</span>}</p>
        <LayerStack layers={layers} {...(small && { wide: 58, deep: 28 })} words={small ? Math.min(256, page - 146) : two ? 304 : 256} on={told ? part : undefined}
          label={`${l.name} is made of ${layers.map((x) => `${x.name}, ${Math.round(x.weight * 100)}%${x.fill === null || !x.note ? '' : `, where ${p.name} has ${x.sub ? `${x.sub} and ` : ''}is better than ${x.note}${two && x.also ? ` and ${two.name} than ${x.also}` : ''}`}`).join('; ')}.`} />
      </div>
      <p className="mc-key sp-z" style={z(10)}>The thicker a slab, the more it counts.{none ? ` ${p.name} has had ten shots or fewer, too few for a Finishing score.` : filled && ` The colour is how many ${role.many} ${fes ? 'with a Finishing score ' : ''}${p.name} is better than${two ? `, and the line across it is where ${two.name} comes` : ''}.`}{id === 'ball' && !two && ' Each count is weighed up for how much of the ball the team has, so the order can differ from the plain figures.'}{id === 'pass' && !two && ` Expected is what the position usually completes with the same mix of long passes and passes in the opponent’s half.`}{press && ` ${press}`}</p>
    </DepthCard>
  );
}
