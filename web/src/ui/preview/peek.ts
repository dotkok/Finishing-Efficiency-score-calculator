/**
 * What the pointer is asking about: a player, or a score. One question at a
 * time for the whole page, so one card answers it and moves from place to
 * place (Peek.tsx). Lighting a player up is charts/link.ts and never waits;
 * this does, until the pointer has rested (spatial/core/intent.ts).
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId } from '../../out.ts';
import { pointed } from '../../spatial/core/hold.ts';
import { intent } from '../../spatial/core/intent.ts';
import { MS } from '../../spatial/core/motion.ts';
import type { CardId } from '../cards.ts';
import { cards } from '../cards.ts';

export type Peek = {
  /** Where it was asked: a row of the board, a dot on the whole pitch, a score's name, a column's heading, a player's mark on any other chart, a score's name on a line of its own, a line of everybody, one of the parts of a score, or a short list to be left uncovered. */
  from: 'row' | 'dot' | 'name' | 'head' | 'mark' | 'line' | 'strip' | 'part' | 'list';
  /** What the card stands beside. */
  el: Element;
  /** Asked with a key, so it is read out with what has the focus. */
  keyed?: boolean;
} & ({ kind: 'player'; key: string; /** The score pointed at, for a dot. */ skill?: number; /** The dot, from the corner of `el`. */ tip?: { x: number; y: number }; /** The pointer was on its way up. */ up?: boolean;
  /** For a mark: what its chart says of them, what pressing does, and whether it is one of a list. */ says?: ReactNode; tap?: ReactNode; rows?: boolean }
  /** `part`: one of the parts it is made of, to be pulled out. `of`: whose numbers it shows, where that is not whoever the page is about. */
  | { kind: 'score'; key: LensId; part?: number; of?: Ranked }
  /** Why they moved, on the reader's own mix: the end of their line, and how far down their row is at the other. */
  | { kind: 'move'; key: string; tip: { x: number; y: number; row: number } });

let now: Peek | null = null;
const subs = new Set<() => void>();
export const peek = intent<Peek>(
  (a, b) => a.kind === b.kind && a.key === b.key && a.from === b.from && ((a.from !== 'mark' && a.from !== 'strip') || a.el === b.el) && (a.kind !== 'player' || b.kind !== 'player' || a.skill === b.skill)
    && (a.kind !== 'score' || b.kind !== 'score' || (a.part === b.part && a.of === b.of)),
  (p) => { now = p; subs.forEach((f) => f()); },
);
export const usePeek = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);

/** A card is for stopping at somebody and not for passing over them (Grace, 2026-12-22). Headings are there to be pressed, and wait longer still. */
const WAIT = { row: MS.state, head: MS.settle, name: MS.settle, line: MS.state, part: MS.state };
/** What has just been pressed: its card has done its work, and does not come straight back. */
let hushed: string | null = null;
export const hush = (key: string) => { peek.cancel(); hushed = key; };
export const leave = () => { hushed = null; peek.out(); };
export function askPlayer(p: Extract<Peek, { kind: 'player' }>, x: number, y: number, rest?: number) {
  if (p.key === hushed) return;
  hushed = null;
  peek.over(p, x, y, rest);
}
/** The page has the card (Peek.tsx is on it), and this is the switch its charts answer to (ui/cards.ts). Without either, a chart names a player on a small slip of its own. */
export const PeekHere = createContext<CardId | null>(null);
/** Whether this part of a page that has the card is one that brings it up. */
export const useCards = (id: CardId) => useContext(PeekHere) !== null && cards(id);
let pen = { x: 0, y: 0, touch: false };
if (typeof window !== 'undefined') {
  const at = (e: PointerEvent) => { pen = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' }; };
  for (const t of ['pointermove', 'pointerdown'] as const) window.addEventListener(t, at, { passive: true, capture: true });
}
export const byTouch = () => pen.touch && !pointed();
/** A player's mark on a chart: asked again as the pointer moves over it, so a card shut by scrolling comes back. */
export function askMark(p: Extract<Peek, { kind: 'player' }>) {
  if (p.keyed) {
    peek.now(p);
    return;
  }
  const go = () => askPlayer(p, pen.x, pen.y);
  go();
  p.el.addEventListener('pointermove', go);
  return () => p.el.removeEventListener('pointermove', go);
}
let lastY = 0;
let up = false;
const mouse = (e: React.PointerEvent) => e.pointerType !== 'touch';
export const askRow = {
  enter: (key: string, e: React.PointerEvent) => {
    if (!mouse(e)) return;
    up = e.clientY < lastY;
    lastY = e.clientY;
    askRow.move(key, e);
  },
  move: (key: string, e: React.PointerEvent) => { if (mouse(e)) askPlayer({ kind: 'player', key, from: 'row', el: e.currentTarget, up }, e.clientX, e.clientY, WAIT.row); },
};
/** Somebody in a short list: the card stands clear of all of it, so the next one down can be read too. */
export const askNear = (key: string, e: React.PointerEvent) => {
  if (mouse(e)) askPlayer({ kind: 'player', key, from: 'list', el: e.currentTarget.closest('ul, ol') ?? e.currentTarget }, e.clientX, e.clientY, WAIT.row);
};
export const askScore = (key: LensId, from: 'name' | 'head' | 'line') => ({
  onPointerMove: (e: React.PointerEvent) => {
    if (!mouse(e) || key === hushed) return;
    // a name in a line of figures: the card stands clear of the whole line
    const el = from === 'line' ? e.currentTarget.closest('[data-line]') ?? e.currentTarget : e.currentTarget;
    peek.over({ kind: 'score', key, from, el }, e.clientX, e.clientY, WAIT[from]);
  },
  onPointerLeave: leave,
});
/** One part of a score, in a list of them: the card stands clear of the whole list, and only what is pulled out changes from part to part. */
export const askPart = (key: LensId, part: number | undefined, of: Ranked) => {
  const about = (e: React.SyntheticEvent) => ({ kind: 'score', key, part, of, from: 'part', el: e.currentTarget.closest('ul') ?? e.currentTarget }) as const;
  return {
    onPointerMove: (e: React.PointerEvent) => { if (mouse(e)) peek.over(about(e), e.clientX, e.clientY, WAIT.part); },
    onPointerLeave: leave,
    // a finger opens it, and puts it away again
    onClick: (e: React.MouseEvent) => {
      const at = peek.open();
      if (byTouch() && at?.kind === 'score' && at.key === key && at.part === part) peek.cancel();
      else peek.now(about(e));
    },
  };
};
