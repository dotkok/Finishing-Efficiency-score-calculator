/**
 * Hover intent: does the pointer mean this, or is it passing? A card opens
 * once the pointer has rested, and a fast sweep opens nothing. From then on it
 * goes along: while one is open the next takes its place at once.
 * What lights up under the pointer should not wait for any of this.
 */
import { holding } from './hold.ts';

export interface IntentOptions {
  /** How long to rest before the first card (ms). */
  rest?: number;
  /** Faster than this (px a ms) is passing by. */
  speed?: number;
  /** How long after closing the next one is still quick (ms). */
  warm?: number;
  /** The wait when one has only just closed (ms). */
  handover?: number;
  /** How long a card stays when the pointer leaves, so a gap between two marks does not blink (ms). */
  grace?: number;
}
export interface Clock { now: () => number; set: (f: () => void, ms: number) => unknown; clear: (id: unknown) => void }
const real: Clock = { now: () => performance.now(), set: (f, ms) => setTimeout(f, ms), clear: (id) => clearTimeout(id as number) };

export interface Intent<T> {
  /** The pointer is over this, here. Call it on enter and on every move. */
  over: (t: T, x: number, y: number, rest?: number) => void;
  /** The pointer has left. */
  out: () => void;
  /** Meant without a doubt (a key, a tap): now. */
  now: (t: T) => void;
  /** Close and forget. */
  cancel: () => void;
  open: () => T | null;
}

export function intent<T>(same: (a: T, b: T) => boolean, show: (t: T | null) => void, o: IntentOptions = {}, clock: Clock = real): Intent<T> {
  const { rest = 300, speed = 0.45, warm = 500, handover = 30, grace = 140 } = o;
  let shown: T | null = null;
  let next: T | null = null;
  let timer: unknown = null;
  let closing: unknown = null;
  let closedAt = -Infinity;
  let from: { x: number; y: number; t: number } | null = null;
  const drop = () => {
    if (timer !== null) clock.clear(timer);
    timer = null;
    next = null;
  };
  const keep = () => {
    if (closing !== null) clock.clear(closing);
    closing = null;
  };
  const put = (t: T | null) => {
    drop();
    keep();
    if (!t && !shown) return;
    if (!t) closedAt = clock.now();
    shown = t;
    show(t);
  };
  return {
    over(t, x, y, wait = rest) {
      const at = clock.now();
      const fast = !!from && at > from.t && Math.hypot(x - from.x, y - from.y) / (at - from.t) > speed;
      from = { x, y, t: at };
      // a held finger has done its waiting
      if (holding() && !(shown && same(shown, t))) return put(t);
      if (shown && same(shown, t)) {
        drop();
        keep();
        return;
      }
      if (shown) return put(t);
      if (next && same(next, t) && !fast) return;
      drop();
      next = t;
      timer = clock.set(() => put(t), at - closedAt < warm ? handover : wait);
    },
    out() {
      drop();
      from = null;
      if (shown && closing === null) closing = clock.set(() => put(null), grace);
    },
    now: (t) => put(t),
    cancel: () => put(null),
    open: () => shown,
  };
}
