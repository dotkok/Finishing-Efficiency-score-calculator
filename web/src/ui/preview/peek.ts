/**
 * What the pointer is asking about: a player, or a score. One question at a
 * time for the whole page, so one card answers it and moves from place to
 * place (Peek.tsx). Lighting a player up is charts/link.ts and never waits;
 * this does, until the pointer has rested (spatial/core/intent.ts).
 */
import { useSyncExternalStore } from 'react';
import type { LensId } from '../../out.ts';
import { intent } from '../../spatial/core/intent.ts';

export type Peek = {
  /** Where it was asked: a row of the board, a dot, a score's name on the pitch, a column's heading. */
  from: 'row' | 'dot' | 'name' | 'head';
  /** What the card stands beside. */
  el: Element;
  /** Asked with a key, so it is read out with what has the focus. */
  keyed?: boolean;
} & ({ kind: 'player'; key: string; /** The score pointed at, for a dot. */ skill?: number; /** The dot, from the corner of `el`. */ tip?: { x: number; y: number }; /** The pointer was on its way up. */ up?: boolean }
  | { kind: 'score'; key: LensId });

let now: Peek | null = null;
const subs = new Set<() => void>();
export const peek = intent<Peek>(
  (a, b) => a.kind === b.kind && a.key === b.key && a.from === b.from && (a.kind !== 'player' || b.kind !== 'player' || a.skill === b.skill),
  (p) => { now = p; subs.forEach((f) => f()); },
);
export const usePeek = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);

/** A row says most of it already, and a heading is there to be pressed: they wait longer than a dot. */
const WAIT = { row: 260, head: 320, name: 220 };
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
  move: (key: string, e: React.PointerEvent) => { if (mouse(e)) peek.over({ kind: 'player', key, from: 'row', el: e.currentTarget, up }, e.clientX, e.clientY, WAIT.row); },
};
export const askScore = (key: LensId, from: 'name' | 'head') => ({
  onPointerMove: (e: React.PointerEvent) => { if (mouse(e)) peek.over({ kind: 'score', key, from, el: e.currentTarget }, e.clientX, e.clientY, WAIT[from]); },
  onPointerLeave: () => peek.out(),
});
