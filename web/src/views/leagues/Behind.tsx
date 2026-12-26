/**
 * A club's overall score on its own page, opened under the figures at the top:
 * the blocks of the table's card (MadeOf.tsx) with room for more names, and
 * each of them can be pointed at. While one is, the club's level goes to where
 * it would be without that player, and says so.
 */
import type { ReactNode } from 'react';
import { useMemo } from 'react';
import type { Ranked } from '../../model.ts';
import type { Role } from '../../out.ts';
import { Measure } from '../../charts/kit.tsx';
import { Blocks } from '../../spatial/components/Blocks.tsx';
import { outline } from '../../spatial/core/blocks.ts';
import type { Box } from '../../spatial/core/place.ts';
import type { Club } from './figures.ts';
import { avg } from './figures.ts';
import type { Player, Put } from './made.ts';
import { layOut, pageOf, placesFor, playersOf } from './made.ts';
import { many, Named, Without, wordsOf } from './MadeOf.tsx';
import { usePoint, walk } from './point.tsx';

const n1 = (v: number) => v.toFixed(1);
/** The card goes along under the picture, or over it, and never on it. */
const CLEAR = { sides: ['below', 'above'], by: (m: Box, all: Box): Box => ({ x: m.x, y: all.y, w: m.w, h: all.h }), gap: 4 } as const;

function Picture({ w, club, clubs, roles, tip, onOpen }: { w: number; club: Club; clubs: readonly Club[]; roles: readonly Role[]; tip: (r: Ranked, says: ReactNode) => ReactNode; onOpen: (key: string) => void }) {
  const size = useMemo(() => pageOf(w), [w]);
  const names = useMemo(() => roles.map(many), [roles]);
  const m = useMemo(() => {
    const list = playersOf(club, (r) => r.all);
    return layOut(list, avg(clubs.filter((c) => !c.thin).map((c) => c.all)), size, placesFor([list], roles.length), names);
  }, [club, clubs, roles, size, names]);
  const p = usePoint<Put<Player>>(CLEAR);
  if (!m) return null;
  const alone = m.pieces.length === 1;
  const at = p.item && !alone ? m.levelAt(p.item.without) : m;
  const words = wordsOf({ ...m, mine: at.mine, others: at.others }, names, n1, <><b>{n1(m.usual)}</b>usual club</>, (x) => <Named r={x.r} v={x.v} />, p.item && !alone ? <>{n1(p.item.without)}<small>without them</small></> : n1(m.score));
  return (
    <>
      <div className="lx-behind-pic" ref={p.box} style={{ width: size.stage.w }} role="group" aria-label="Its players, as blocks" onKeyDown={(e) => { if (e.key === 'Escape') p.hide(); else walk(e); }}>
        <Blocks stage={size.stage} base={m.base} level={at.level} blocks={m.blocks} words={words} lit={p.item?.i}>
          {m.pieces.map((x, i) => {
            const edge = outline(size.stage, m.base, m.blocks[x.i]);
            const [l, t] = [Math.min(...edge.map((q) => q[0])), Math.min(...edge.map((q) => q[1]))];
            const [r, b] = [Math.max(...edge.map((q) => q[0])), Math.max(...edge.map((q) => q[1]))];
            return (
              <button key={x.p.r.key} type="button" data-mark={x.p.r.key} tabIndex={i ? -1 : 0} aria-describedby={p.item?.i === x.i ? p.pop : undefined}
                aria-label={`${x.p.r.name}, ${n1(x.p.v)} overall, ${Math.round(x.p.weight)} minutes${alone ? '' : `. Without them ${n1(x.without)}`}`}
                style={{ left: l, top: t, width: r - l, height: b - t, clipPath: `polygon(${edge.map(([ex, ey]) => `${(ex - l).toFixed(1)}px ${(ey - t).toFixed(1)}px`).join(',')})` }}
                {...p.on(x.p.r.key, x, () => onOpen(x.p.r.key))} />
            );
          })}
        </Blocks>
      </div>
      <p><Without m={m} club={club} clubs={clubs} of={(c) => c.all} /></p>
      <p className="lx-behind-key">Each block is a player: the wider, the more minutes, and as tall as their overall score. Point at one, or hold it on a phone, to see the club without them.</p>
      {p.tip((x) => tip(x.p.r, <>{Math.round(x.p.weight).toLocaleString('en-GB')} minutes{alone ? '' : <>. Without them the club would {n1(x.without) === n1(m.score) ? 'still ' : ''}be <b>{n1(x.without)}</b></>}</>), true)}
    </>
  );
}
export const Behind = (of: Omit<Parameters<typeof Picture>[0], 'w'>) => <Measure>{(w) => <Picture w={w} {...of} />}</Measure>;
