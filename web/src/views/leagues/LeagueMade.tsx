/**
 * The card behind a league's number: its clubs, a block each, as the club card
 * is its players (MadeOf.tsx). One card for the whole of a chart: another
 * league, or another number, and the picture that is there bends into it.
 */
import type { ReactNode } from 'react';
import { useMemo } from 'react';
import type { Ranked } from '../../model.ts';
import type { Word } from '../../spatial/components/Blocks.tsx';
import { Blocks } from '../../spatial/components/Blocks.tsx';
import { DepthCard } from '../../spatial/components/DepthCard.tsx';
import type { Ends } from './ends.ts';
import { signed2 } from './Even.tsx';
import type { Club, Strength, StyleRow } from './figures.ts';
import type { Behind } from './five.ts';
import { bestBehind, drawn, gapBehind, gapOf, goalsBehind, sizeOf, standsAt, styleBehind, typical, without } from './five.ts';
import { roomFor, Turning } from './MadeOf.tsx';

/** What a number of the leagues opens into. */
export interface Into {
  title: string;
  /** The leagues' own numbers, how one is written, and how its two ends read. */
  v: ReadonlyMap<string, number>; f: (v: number) => string; words?: { top: string; low: string; by?: string }; unit?: string;
  behind: (league: string) => Behind;
  /** How a club's is written, and what the blocks stand on. */
  one: (v: number) => string; usual: string;
  /** The league's number is the average of its clubs', so it has a height of its own on the picture. */
  level: boolean;
  says: (b: Behind) => ReactNode;
  key: string;
}
const n1 = (v: number) => v.toFixed(1);
const n2 = (v: number) => v.toFixed(2);

export const gapInto = (strong: readonly Strength[], v: ReadonlyMap<string, number>): Into => ({
  title: 'Gap between clubs', v, f: (x) => `±${n2(x)}`, words: { top: 'the widest', low: 'the closest', by: 'widest' }, unit: 'xG a game',
  behind: (l) => gapBehind(strong, l), one: signed2, usual: 'level', level: false,
  says: (b) => { const w = without(b.list, gapOf); return w && <>Without <b>{w.name}</b> it would {n2(w.v) === n2(gapOf(b.list)) ? 'still ' : ''}be ±{n2(w.v)}.</>; },
  key: 'Each block is a club. Up means it makes the better chances.',
});
export const bestInto = (best: readonly Ranked[], names: ReadonlyMap<string, readonly string[]>, v: ReadonlyMap<string, number>): Into => ({
  title: `Of the best ${best.length}`, v, f: String, words: { top: 'the most', low: 'the fewest' },
  behind: (l) => bestBehind(best, names, l), one: (x) => (Number.isInteger(x) ? String(x) : n1(x)), usual: 'even share', level: false,
  says: (b) => {
    const none = b.list.filter((c) => !c.v).length;
    const moved = best.length ? (b as ReturnType<typeof bestBehind>).moved : 0;
    return <>{none ? <><b>{none}</b> of its {b.list.length} clubs {none === 1 ? 'has' : 'have'} none.</> : <>All {b.list.length} of its clubs have at least one.</>}{moved > 0 && ` ${moved} more changed clubs, and ${moved === 1 ? 'counts' : 'count'} for neither.`}</>;
  },
  key: 'Each block is a club. An even share is what each would have if they were spread evenly.',
});
export const goalsInto = (ends: readonly Ends[], v: ReadonlyMap<string, number>): Into => ({
  title: 'Goals a match', v, f: n2, words: { top: 'the most', low: 'the fewest' },
  behind: (l) => goalsBehind(ends, l), one: n2, usual: 'usual club', level: true,
  says: (b) => { const m = b.list.reduce((t, c) => t + c.weight, 0) / 2; return <><b>{Math.round(b.list.reduce((t, c) => t + c.v * c.weight, 0) / 2)}</b> goals in <b>{m}</b> matches, own goals counted.</>; },
  key: 'Each block is a club: the goals in its matches, both sides together.',
});
export const styleInto = (clubs: readonly Club[], r: StyleRow): Into => {
  const [top, low] = r.m.ends ?? ['most', 'fewest'];
  return {
    title: r.m.label, v: r.v, f: r.m.f, words: { top: `the ${top}`, low: `the ${low}` },
    behind: (l) => styleBehind(clubs, r.m, l), one: r.m.f, usual: 'average', level: true,
    says: (b) => { const t = typical(b.list, r.v.get(b.league) ?? NaN); return <>{t && <><b>{t.name}</b> is its most typical club, at {r.m.f(t.v)}.</>}{!r.real && ' No real gap between the leagues here.'}</>; },
    key: 'Each block is a club. Up means over the average club.',
  };
};

export function LeagueMade({ league, it, places }: { league: string; it: Into; places: number }) {
  const room = roomFor();
  const b = useMemo(() => it.behind(league), [it, league]);
  const p = useMemo(() => drawn(b, sizeOf(room, room < 400 ? 172 : 184), places, it.one), [b, it, room, places]);
  if (!p) return null;
  const { m } = p;
  const v = it.v.get(league) ?? NaN;
  const words: Word[] = [
    { ...m.mine, on: it.level, className: 'lx-mine', children: it.f(v) },
    { ...m.others, className: 'lx-usual', children: <><b>{it.one(b.usual)}</b>{it.usual}</> },
    ...p.names.map((n, i) => ({ x: n.x, y: n.y, on: n.on, late: true, className: `lx-who ${i === 2 ? 'to' : 'from'}`, children: n.of && <><b>{n.of.name}</b> <span>{it.one(n.of.v)}</span></> })),
  ];
  const stands = standsAt(it.v, league, it.f, it.words);
  return (
    <DepthCard className="lx-made" sheets={1}>
      <div className="lx-made-in" style={{ width: room }}>
        <p className="lx-made-top"><b>{league}</b><span>{it.title}</span></p>
        <p className="lx-made-n"><Turning>{it.f(v)}</Turning><span>{[it.unit, stands].filter(Boolean).join(', ').replace(/^[a-z]/, (c) => (it.unit ? c : c.toUpperCase()))}</span></p>
        <Blocks stage={sizeOf(room, room < 400 ? 172 : 184).stage} base={m.base} level={it.level ? m.level : m.base} blocks={m.blocks} words={words} />
        <p>{it.says(b)}</p>
        <p className="lx-made-key">{it.key}</p>
      </div>
    </DepthCard>
  );
}
