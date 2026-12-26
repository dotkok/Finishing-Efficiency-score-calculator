/**
 * The card behind a club's number in the table (Clubs.tsx), one for the whole
 * of it. A score opens into its players and the xG difference into its
 * matches, both as blocks (made.ts, spatial/core/blocks.ts): another club, and
 * the picture that is there bends into the new one. Its finishing is its
 * matches too, a match's goals against its chances (finish.ts). How many of
 * the best it has is not an average, so that one is a list of them.
 */
import type { ReactNode } from 'react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Ranked } from '../../model.ts';
import type { Role } from '../../out.ts';
import { Blocks } from '../../spatial/components/Blocks.tsx';
import type { Word } from '../../spatial/components/Blocks.tsx';
import { DepthCard } from '../../spatial/components/DepthCard.tsx';
import { MS, play } from '../../spatial/core/motion.ts';
import { Bust } from '../../ui/Bust.tsx';
import { say } from '../../ui/primitives.tsx';
import type { Ends } from './ends.ts';
import type { Club } from './figures.ts';
import { closestTo, placeIn } from './figures.ts';
import { against } from './finish.ts';
import { signed2 } from './Even.tsx';
import type { Laid, OfPlayer, Piece } from './made.ts';
import { cardOf, gamesCard, goesBy, layOut, monthName, playedOf, playersOf, struckOf } from './made.ts';
import { ord } from './words.ts';

interface Num {
  /** Its whole name: Overall, Dribbling. */
  title: string;
  of: (c: Club) => number; f: (v: number) => string;
  /** Changes too much from match to match to put clubs in order by. */
  loose?: boolean;
}
/** What a column's numbers open into. */
export type Opened =
  /** `usual` is the average of the clubs that can be placed. */
  | Num & { into: 'players'; ofPlayer: OfPlayer; usual: number; places: readonly number[] }
  | Num & { into: 'matches'; ends: ReadonlyMap<string, Ends>; months: readonly number[]; places: readonly number[] }
  | Num & { into: 'goals'; months: readonly number[]; places: readonly number[] }
  /** `share` is what a club would have if they were spread evenly. */
  | Num & { into: 'best'; ids: ReadonlySet<string>; which: string; share: number };

const n1 = (v: number) => v.toFixed(1);
const n2 = (v: number) => v.toFixed(2);
export const many = (r: Role) => r.many.charAt(0).toUpperCase() + r.many.slice(1);

/** Where the club stands, as far as that can be said. */
function placeOf(club: Club, { of, loose, into }: Opened, clubs: readonly Club[]): string {
  if (loose) return 'Changes too much to place';
  // the matches are the whole club's, however few of its players are here
  const there = into === 'matches' || (into === 'goals' && club.fin?.games) ? clubs.map((c) => ({ ...c, thin: false })) : clubs;
  const me = there.find((c) => c.name === club.name)!;
  if (me.thin) return 'Too few players here to place';
  const all = there.filter((c) => !c.thin && Number.isFinite(of(c))).length;
  const n = placeIn(there, me, of);
  if (into === 'best') {
    // counts, so many are level
    const level = there.filter((c) => !c.thin && of(c) === of(me)).length;
    if (!of(me)) return level === 1 ? 'The only club here with none' : `${level} of the ${all} clubs have none`;
    return `${level > 1 ? 'Joint ' : ''}${n === 1 ? (level > 1 ? 'most' : 'Most') : ord(n)} of the ${all} clubs`;
  }
  return `${n === 1 ? 'Highest' : n === all ? 'Lowest' : ord(n)} of the ${all} clubs`;
}
/** What it would be without the one that lifts it the most, and who it would be level with then. */
export function Without({ m, club, clubs, of }: { m: Laid<Piece & { r: Ranked }>; club: Club; clubs: readonly Club[]; of: ((c: Club) => number) | null }) {
  if (!m.best) return <>None of them is over the usual club.</>;
  const v = m.best.without;
  const next = of && !club.thin ? clubs.filter((c) => !c.thin && of(c) < of(club)).sort((a, b) => of(b) - of(a))[0] : null;
  return <>Without <b>{m.best.p.r.name}</b> it would {n1(v) === n1(m.score) ? 'still ' : ''}be {n1(v)}{next && n1(of!(next)) === n1(v) ? `, level with ${next.name}` : ''}.</>;
}

/** The words that go with the blocks. The same number of them for every club. */
export const wordsOf = <P extends Piece>(m: Laid<P>, groups: readonly string[], f: (v: number) => string, usual: ReactNode, name: (p: P) => ReactNode, mine: ReactNode = f(m.score)): Word[] => [
  ...m.groups.map((g, i) => ({ ...g, className: 'lx-role', children: groups[i] })),
  { ...m.mine, className: 'lx-mine', children: mine },
  { ...m.others, className: 'lx-usual', children: usual },
  ...m.names.map((n) => ({ ...n, late: true, className: 'lx-who', children: n.who && name(n.who) })),
];
export const Named = ({ r, v }: { r: Ranked; v: number }) => <><Bust pid={r.o!.pid} name={r.name} /><b>{goesBy(r.name)}</b> <span>{n1(v)}</span></>;

type Drawn = { club: Club; clubs: readonly Club[]; room: number };
function OfPlayers({ club, clubs, room, it, roles }: Drawn & { it: Opened & { into: 'players' }; roles: readonly Role[] }) {
  const size = useMemo(() => cardOf(room, room < 400 ? 188 : 200), [room]);
  const names = useMemo(() => roles.map(many), [roles]);
  const m = useMemo(() => layOut(playersOf(club, it.ofPlayer), it.usual, size, it.places, names), [club, it, size, names]);
  if (!m) return null;
  return (
    <>
      <Blocks stage={size.stage} base={m.base} level={m.level} blocks={m.blocks} words={wordsOf(m, names, n1, <><b>{n1(m.usual)}</b>usual club</>, (p) => <Named r={p.r} v={p.v} />)} />
      <p><Without m={m} club={club} clubs={clubs} of={it.loose ? null : it.of} /></p>
      <p className="lx-made-key">Each block is a player. Wider means more minutes.</p>
    </>
  );
}
function OfMatches({ club, room, it }: Drawn & { it: Opened & { into: 'matches' } }) {
  const size = useMemo(() => gamesCard(room, room < 400 ? 176 : 188), [room]);
  const names = useMemo(() => it.months.map(monthName), [it]);
  const e = it.ends.get(club.name);
  const m = useMemo(() => e && layOut(playedOf(e, it.months), 0, size, it.places, names), [e, it, size, names]);
  if (!m || !e) return null;
  return (
    <>
      <Blocks stage={size.stage} base={m.base} level={m.level} blocks={m.blocks} words={wordsOf(m, names, it.f, <><b>0</b>even</>, (p) => <><b>{p.says}</b> <span>{it.f(p.v)}</span></>)} />
      <p>Makes <b>{n2(e.f)}</b> xG a match from <b>{n1(e.nf)}</b> shots, gives up <b>{n2(e.a)}</b> from <b>{n1(e.na)}</b>.</p>
      <p className="lx-made-key">Each block is a match. Up means it had the better chances.</p>
    </>
  );
}
/** Its goals against its chances: match by match for the whole club, and by player where one position is chosen. */
function OfGoals({ club, room, it }: Drawn & { it: Opened & { into: 'goals' } }) {
  const size = useMemo(() => gamesCard(room, room < 400 ? 176 : 188), [room]);
  const names = useMemo(() => it.months.map(monthName), [it]);
  const fin = club.fin;
  const m = useMemo(() => (fin?.games ? layOut(struckOf(fin.games, it.months), 0, size, it.places, names) : null), [fin, it, size, names]);
  if (!fin) return null;
  const most = m ? [] : club.rows.filter((r) => r.o!.c.xg > 0).sort((a, b) => b.o!.c.xg - a.o!.c.xg).slice(0, 5);
  return (
    <>
      {m && <Blocks stage={size.stage} base={m.base} level={m.level} blocks={m.blocks} words={wordsOf(m, names, signed2, <><b>0</b>even</>, (p) => <><b>{p.says}</b> <span>{signed2(p.v)}</span></>, <>{signed2(m.score)}<small>a match</small></>)} />}
      <p><b>{fin.g}</b> goals from chances worth <b>{n1(fin.x)}</b>: {against(fin.g - fin.x)}.</p>
      {most.length > 0 && <ol className="lx-made-list">{most.map((r) => <li key={r.key}><Bust pid={r.o!.pid} name={r.name} /><b>{r.name}</b><span>from {n1(r.o!.c.xg)}</span><i>{r.o!.c.gls}</i></li>)}</ol>}
      <p className="lx-made-key">{m ? 'Each block is a match. Up means more goals than its chances were worth.' : 'Those with the most chances: what they were worth, and the goals from them.'} The average club is 5.</p>
    </>
  );
}
function OfBest({ club, it, roles }: Drawn & { it: Opened & { into: 'best' }; roles: readonly Role[] }) {
  const has = club.rows.filter((r) => it.ids.has(r.key)).sort((a, b) => a.rank - b.rank || b.fes - a.fes);
  const near = has.length ? null : closestTo(club.rows);
  const place = (r: Ranked) => `${ord(r.rank)} of ${r.of ?? ''} ${roles[r.o!.role].many}`;
  return (
    <>
      {has.length > 0 && <ol className="lx-made-list">{has.map((r) => <li key={r.key}><Bust pid={r.o!.pid} name={r.name} /><b>{r.name}</b><span>{place(r)}</span><i>{say(r)}</i></li>)}</ol>}
      {near && <p>The closest is <b>{near.name}</b>, {place(near)}.</p>}
      <p className="lx-made-key">{it.which} Spread evenly, a club would have {n1(it.share)}.</p>
    </>
  );
}

/** How wide such a card is. */
export const roomFor = () => { const wide = document.documentElement.clientWidth; return wide < 700 ? Math.min(wide - 22, 372) : 408; };
/** The card's own figure, which turns over when it changes. */
export function Turning({ children: shown }: { children: string }) {
  const big = useRef<HTMLElement>(null);
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (was.current !== shown && big.current) play(big.current, { transform: 'translateY(35%)', opacity: 0 }, { ms: MS.quick });
    was.current = shown;
  }, [shown]);
  return <b ref={big}>{shown}</b>;
}

export function MadeOf({ club, it, clubs, roles }: { club: Club; it: Opened; clubs: readonly Club[]; roles: readonly Role[] }) {
  const room = roomFor();
  const at = { club, clubs, room };
  return (
    <DepthCard className="lx-made" sheets={1}>
      <div className="lx-made-in" style={{ width: room }}>
        <p className="lx-made-top"><b>{club.name}</b><span>{it.title}</span></p>
        <p className="lx-made-n"><Turning>{it.f(it.of(club))}</Turning><span>{placeOf(club, it, clubs)}</span></p>
        {it.into === 'players' ? <OfPlayers {...at} it={it} roles={roles} /> : it.into === 'matches' ? <OfMatches {...at} it={it} /> : it.into === 'goals' ? <OfGoals {...at} it={it} /> : <OfBest {...at} it={it} roles={roles} />}
      </div>
    </DepthCard>
  );
}
