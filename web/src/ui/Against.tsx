/**
 * The seven scores on a player's page, all of them open: everyone in the
 * position on a line each, and what the score is made of beside it.
 *
 * Point at a tick to see who it is. Press a score's name and its crowd spreads
 * out while the other rows step back, and whoever is pointed at there is drawn
 * down through all seven: whose page it is solid, the other dashed. Point at a
 * part, or a score's name, for what it counts and by how much. Which of these
 * bring a card is ui/cards.ts's to say.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { SKILLS } from '../out.ts';
import { Measure } from '../charts/kit.tsx';
import { useHot } from '../charts/link.ts';
import { along, Strip } from '../charts/Strip.tsx';
import { Thread } from '../charts/Thread.tsx';
import { Glide } from '../spatial/components/Glide.tsx';
import { cards } from './cards.ts';
import { askScore, leave, peek } from './preview/peek.ts';
import { one, Parts, pctOn, scoreOn } from './OutPanel.tsx';
import { ord } from './primitives.tsx';

type Board = readonly Ranked[];
type Skill = (typeof SKILLS)[number];
/** Where the strips lie on the list: their left edge and width, and the middle of each. */
interface Lay { x: number; w: number; ys: number[] }
const TEN = [0, 10] as const;
/** What a row's crowd leaves for the words under it, and the least it can be read in. */
const UNDER = 40;
const LEAST = 76;

/** Whose page it is and whoever is pointed at, through every row. Only this is drawn again as the pointer goes from one to the next. */
function Lines({ p, board, lay, both }: { p: Ranked; board: Board; lay: Lay; /** Whoever is pointed at is drawn as well. */ both: boolean }) {
  const lit = useHot();
  const hot = both ? lit : null;
  const byKey = useMemo(() => new Map(board.map((r) => [r.key, r])), [board]);
  const them = hot && hot !== p.key ? byKey.get(hot) : undefined;
  const x = useMemo(() => along(lay.w), [lay.w]);
  const stops = (r: Ranked) => SKILLS.flatMap((l, k) => {
    const v = scoreOn[l.i](r);
    return Number.isFinite(v) ? [{ i: l.i, x: lay.x + x(v), y: lay.ys[k], v }] : [];
  });
  const mine = useMemo(() => stops(p), [p, lay]); // eslint-disable-line react-hooks/exhaustive-deps
  const theirs = useMemo(() => (them ? stops(them) : null), [them, lay]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <svg className="sl-lines" aria-hidden="true">
      <Thread who={p.key} stops={mine} tone="a" draws={false} under={!them} />
      {them && theirs && <Thread who={them.key} stops={theirs} tone="hot" />}
    </svg>
  );
}

/** The two next above them on a score and the two next below, nearest first. */
function besides(board: Board, p: Ranked, i: number) {
  const get = scoreOn[i];
  const v = get(p);
  if (!Number.isFinite(v)) return null;
  const others = board.filter((r) => r.key !== p.key && Number.isFinite(get(r))).sort((a, b) => get(a) - get(b));
  const cut = others.filter((r) => get(r) <= v).length;
  return { over: others.slice(cut, cut + 2), under: others.slice(Math.max(0, cut - 2), cut).reverse() };
}
function Beside({ b, i }: { b: NonNullable<ReturnType<typeof besides>>; i: number }) {
  const say = (rs: readonly Ranked[]) => rs.map((r) => `${r.name} ${one(scoreOn[i](r))}`).join(', ');
  return (
    <div className="sl-near">
      <p>{b.over.length ? `Next above: ${say(b.over)}` : 'Nobody above'}</p>
      <p>{b.under.length ? `Next below: ${say(b.under)}` : 'Nobody below'}</p>
    </div>
  );
}

function Line({ p, board, l, by, setBy, onSelect, open, back, press }: {
  p: Ranked; board: Board; l: Skill; by: LensId; setBy: (l: LensId) => void; onSelect: (key: string) => void;
  /** Spread out, and how high there is room for. */
  open: number | null;
  /** Another one is. */
  back: boolean;
  press: () => void;
}) {
  const v = scoreOn[l.i](p);
  const pct = pctOn(board, p, l.i);
  const b = useMemo(() => (open === null ? null : besides(board, p, l.i)), [open, board, p, l.i]);
  const kin = useMemo(() => (b ? new Set([...b.over, ...b.under].map((r) => r.key)) : undefined), [b]);
  const focus = { onFocus: (e: React.FocusEvent) => { if (cards('player-scores') && e.currentTarget.matches(':focus-visible')) peek.now({ kind: 'score', key: l.id, from: 'line', el: e.currentTarget.closest('li')!, keyed: true }); }, onBlur: leave };
  return (
    <li data-flip={l.id} data-line="" className={`${by === l.id ? 'on' : ''}${open === null ? '' : ' sl-open'}${back ? ' sl-waits' : ''}`.trim() || undefined}>
      <div className="sl-name" {...(cards('player-scores') && askScore(l.id, 'line'))}>
        <h4><button type="button" aria-expanded={open !== null} onClick={press} {...focus}>{l.name}</button></h4>
        {by === l.id ? <span className="sl-by">the score chosen above</span> : <button type="button" className="link sl-by" onClick={() => setBy(l.id)} aria-label={`Rank everyone by ${l.name.toLowerCase()}`}>Rank by this</button>}
      </div>
      <p className="sl-v num">{one(v)}</p>
      <div className="sl-strip">
        <Measure>{(w) => <Strip w={w} board={board} get={scoreOn[l.i]} f={one} label={l.name} p={p} dom={TEN} skill={l.i} open={open} near={kin} onSelect={onSelect} />}</Measure>
        {b && <Beside b={b} i={l.i} />}
      </div>
      <p className="sl-p num">{Number.isFinite(pct) ? ord(Math.round(pct)) : '—'}<span className="sr"> percentile</span></p>
      <div className="sl-parts"><Parts p={p} i={l.i} /></div>
    </li>
  );
}

export function Against({ p, board, by, setBy, onSelect }: { p: Ranked; board: Board; by: LensId; setBy: (l: LensId) => void; onSelect: (key: string) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [lay, setLay] = useState<Lay | null>(null);
  const [open, setOpen] = useState<{ i: number; h: number } | null>(null);
  // measured when something changes size, and never while the pointer moves
  useLayoutEffect(() => {
    const el = list.current!;
    const read = () => {
      const at = [...el.querySelectorAll<HTMLElement>('.strip-line')];
      if (at.length !== SKILLS.length) return;
      // from each row's own place, so a row still gliding is read where it comes to rest
      const row = (s: HTMLElement) => s.closest('li')!;
      const next = { x: row(at[0]).offsetLeft + at[0].offsetLeft, w: at[0].offsetWidth, ys: at.map((s) => row(s).offsetTop + s.offsetTop + s.offsetHeight / 2) };
      setLay((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    const seen = new ResizeObserver(read);
    seen.observe(el);
    el.querySelectorAll('.sl-strip').forEach((s) => seen.observe(s));
    return () => seen.disconnect();
  }, []);
  const press = (i: number, k: number) => {
    // the room the row already has: its parts are taller than its line, so nothing under it has to move
    const li = list.current!.children[k] as HTMLElement;
    const pad = getComputedStyle(li);
    setOpen((o) => (o?.i === i ? null : { i, h: Math.max(LEAST, Math.floor(li.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom)) - UNDER) }));
  };
  return (
    <div className="sl-box">
      <Glide of={list} on={open ? String(open.i) : ''}>
        <ul ref={list} className="scorelines">
          {SKILLS.map((l, k) => <Line key={l.id} p={p} board={board} l={l} by={by} setBy={setBy} onSelect={onSelect} open={open?.i === l.i ? open.h : null} back={!!open && open.i !== l.i} press={() => press(l.i, k)} />)}
        </ul>
      </Glide>
      {lay && <Lines p={p} board={board} lay={lay} both={!!open || cards('player-crowd')} />}
    </div>
  );
}
