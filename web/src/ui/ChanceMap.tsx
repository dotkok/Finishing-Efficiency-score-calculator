/**
 * Where a player gets their chances: the season's shots as a heatmap on the
 * half pitch, each counted by its xG, so one clear chance warms the map more
 * than five hopeful ones. Penalties are left out: they are all from one spot
 * and say nothing about where a player is when a chance comes. The lens
 * (charts/Heat.tsx) brings back the shots themselves, filled for a goal.
 * Too few shots to mean anything, and it is the shot map with a line on why.
 */
import { useEffect, useMemo } from 'react';
import type { ComponentProps } from 'react';
import type { Shot } from '../data.ts';
import { HeatMap } from '../charts/Heat.tsx';
import type { Spot } from '../charts/heat.ts';
import { chancesAt, hills, peakOf, pile, planOf, spreadOf } from '../charts/heat.ts';
import { Measure } from '../charts/kit.tsx';
import { setHotShot, useHotShot } from '../charts/link.ts';
import { byDate, Pitch, PITCH_L as L, PITCH_W as W, pitchHeight, ShotMap } from './ShotMap.tsx';
import { bodyOf, dayOf, metres, outOf, ShotNote, sitOf } from './shotwords.tsx';

/** Fewer than this says where one afternoon went, not where a player gets their chances. */
const LEAST = 5;
/** The attacking half, and on past its lines, so a hill beside one is cut off rather than bent around it. */
const HALF = planOf(L / 2 - 10, L + 10, -10, W + 10, 0.9);
const isChance = (s: Shot) => s.situation !== 'Penalty' && Number(s.xG) > 0;
const some = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function ChanceMap(props: Omit<ComponentProps<typeof ShotMap>, 'rival' | 'names'>) {
  const { shots, upto, lit, caption } = props;
  const inOrder = useMemo(() => [...shots].sort(byDate), [shots]);
  const list = useMemo(() => inOrder.filter(isChance), [inOrder]);
  const spots = useMemo((): Spot[] => list.map((s) => ({ x: s.x * L, y: s.y * W, w: Number(s.xG) })), [list]);
  const spread = spreadOf(spots.length, 8.5, 2.8, 6);
  const peak = useMemo(() => peakOf(pile(hills(spots, HALF, spread), HALF, new Float32Array(HALF.cols * HALF.rows)), HALF), [spots, spread]);
  const hot = useHotShot();
  useEffect(() => () => setHotShot(null), []);
  const total = spots.reduce((t, s) => t + s.w, 0);

  if (spots.length < LEAST) {
    return (
      <>
        <ShotMap {...props} />
        <p className="hint">A heatmap needs at least {LEAST} shots, penalties aside, and there {spots.length === 1 ? 'is' : 'are'} {spots.length}: the dots say more.</p>
      </>
    );
  }
  const read = (found: number[]) => {
    if (!found.length) return 'No shots from here.';
    const at = found.map((i) => list[i]);
    if (at.length === 1) {
      const [s] = at;
      return `${outOf(s)}, ${dayOf(s)}, ${s.minute}′. ${sitOf(s)}, ${bodyOf(s).toLowerCase()}, ${Math.round(metres(s))} m out: ${Number(s.xG).toFixed(2)} xG.`;
    }
    const xg = at.reduce((t, s) => t + Number(s.xG), 0);
    const goals = at.filter((s) => s.outcome === 'goal').length;
    return `${at.length} shots from here, ${goals ? some(goals, 'goal') : 'no goals'}: ${xg.toFixed(1)} xG, ${Math.round((100 * xg) / total)}% of all they had.`;
  };
  // a replay counts every shot in date order; the heat only those that are in it
  const reached = upto === null || upto === undefined ? null : inOrder.slice(0, upto).filter(isChance).length;
  const pens = shots.length - list.length;
  return (
    <Measure className="chance-map">
      {(w) => {
        const h = pitchHeight(w);
        return (
          <HeatMap w={w} h={h} plan={HALF} spots={spots} spread={spread} upto={reached} reach={4} start={peak}
            to={(x, y) => [(1 - y / W) * w, ((L - x) / (L / 2)) * h]} pitch={<Pitch width={w} />}
            mark={(i) => ({ r: 2.5 + Math.sqrt(spots[i].w) * 8, solid: list[i].outcome === 'goal' })}
            card={(i) => <ShotNote s={list[i]} />}
            on={(i) => list[i] === hot || (!!lit && lit(list[i]))} onNear={(i) => setHotShot(i === null ? null : list[i])}
            label={`Where their chances come from, ${some(spots.length, 'shot')} on a half pitch with the goal at the top.`}
            said={chancesAt(peak, spots)} read={read} less="Few chances" more="Most of them" half="Half their xG inside this line"
            note={<>Point, tap or drag to bring the shots back: a filled one is a goal, and bigger is a better chance. Each counts by its xG{pens > 0 && `; ${some(pens, 'penalty').replace('penaltys', 'penalties')} left out`}.{caption && ` ${caption}.`}</>} />
        );
      }}
    </Measure>
  );
}
