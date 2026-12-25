/**
 * The card behind a club's score: the players it is made of, as blocks
 * (made.ts, spatial/core/blocks.ts). One card for the whole table: another
 * score, and the picture that is there bends into the new one.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Role } from '../../out.ts';
import { Blocks } from '../../spatial/components/Blocks.tsx';
import type { Word } from '../../spatial/components/Blocks.tsx';
import { DepthCard } from '../../spatial/components/DepthCard.tsx';
import { MS, play } from '../../spatial/core/motion.ts';
import { Bust } from '../../ui/Bust.tsx';
import type { Club } from './figures.ts';
import { placeIn } from './figures.ts';
import type { OfPlayer } from './made.ts';
import { goesBy, madeOf, stageOf } from './made.ts';
import { ord } from './words.ts';

export interface Score {
  /** Its whole name: Overall, Dribbling. */
  title: string;
  ofClub: (c: Club) => number; ofPlayer: OfPlayer;
  /** The average of the clubs that can be placed. */
  usual: number;
  /** Changes too much from match to match to put clubs in order by. */
  loose?: boolean;
}
const n1 = (v: number) => v.toFixed(1);

/** Where the club stands, as far as that can be said. */
function placeOf(club: Club, { ofClub, loose }: Score, clubs: readonly Club[]): string {
  if (club.thin) return 'Too few players here to place';
  if (loose) return 'Changes too much to place';
  const all = clubs.filter((c) => !c.thin && Number.isFinite(ofClub(c))).length;
  const n = placeIn(clubs, club, ofClub);
  return `${n === 1 ? 'Highest' : n === all ? 'Lowest' : ord(n)} of the ${all} clubs`;
}
/** Who comes next under it, if that is where it would be. */
function levelWith(club: Club, { ofClub, loose }: Score, clubs: readonly Club[], v: number): string {
  if (club.thin || loose) return '';
  const next = clubs.filter((c) => !c.thin && ofClub(c) < ofClub(club)).sort((a, b) => ofClub(b) - ofClub(a))[0];
  return next && n1(ofClub(next)) === n1(v) ? `, level with ${next.name}` : '';
}

export function MadeOf({ club, score, clubs, roles, places }: { club: Club; score: Score; clubs: readonly Club[]; roles: readonly Role[]; places: readonly number[] }) {
  const room = document.documentElement.clientWidth;
  const stage = useMemo(() => (room < 700 ? stageOf(Math.min(room - 22, 372), 188) : stageOf(408, 200)), [room]);
  const names = useMemo(() => roles.map((r) => r.many.charAt(0).toUpperCase() + r.many.slice(1)), [roles]);
  const m = useMemo(() => madeOf(club, score.ofPlayer, score.usual, stage, places, names), [club, score, stage, places, names]);
  const shown = n1(score.ofClub(club));

  const big = useRef<HTMLElement>(null);
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (was.current !== shown && big.current) play(big.current, { transform: 'translateY(35%)', opacity: 0 }, { ms: MS.quick });
    was.current = shown;
  }, [shown]);

  const words: Word[] = m ? [
    ...m.roles.map((r, i) => ({ ...r, className: 'lx-role', children: names[i] })),
    { ...m.mine, className: 'lx-mine', children: n1(m.score) },
    { ...m.others, className: 'lx-usual', children: <><b>{n1(m.usual)}</b>usual club</> },
    ...m.names.map((n) => ({ ...n, late: true, className: 'lx-who', children: n.who && <><Bust pid={n.who.o.pid} name={n.who.r.name} /><b>{goesBy(n.who.r.name)}</b> <span>{n1(n.who.v)}</span></> })),
  ] : [];
  return (
    <DepthCard className="lx-made" sheets={1}>
      <div className="lx-made-in" style={{ width: stage.w }}>
        <p className="lx-made-top"><b>{club.name}</b><span>{score.title}</span></p>
        <p className="lx-made-n"><b ref={big}>{shown}</b><span>{placeOf(club, score, clubs)}</span></p>
        {m && <Blocks stage={stage} base={m.base} level={m.level} blocks={m.blocks} words={words} />}
        {m && <p>{m.best ? <>Without <b>{m.best.who.r.name}</b> it would {n1(m.best.without) === shown ? 'still ' : ''}be {n1(m.best.without)}{levelWith(club, score, clubs, m.best.without)}.</> : 'None of them is over the usual club.'}</p>}
        {m && <p className="lx-made-key">Each block is a player. Wider means more minutes.</p>}
      </div>
    </DepthCard>
  );
}
