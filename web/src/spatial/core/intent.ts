/**
 * Hover intent: does the pointer mean this, or is it passing? A card opens
 * once the pointer has rested; a fast sweep opens nothing; and while one is
 * open, or has only just closed, the next opens almost at once.
 * What lights up under the pointer should not wait for any of this.
 */
export interface IntentOptions {
  /** How long to rest before the first card (ms). */
  rest?: number;
  /** Faster than this (px a ms) is passing by. */
  speed?: number;
  /** How long after closing the next one is still quick (ms). */
  warm?: number;
  /** The wait between one card and the next (ms). */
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
  const { rest = 110, speed = 0.45, warm = 400, handover = 50, grace = 90 } = o;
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
      if (shown && same(shown, t)) {
        drop();
        keep();
        return;
      }
      if (next && same(next, t) && !fast) return;
      const quick = shown !== null || at - closedAt < warm;
      if (shown) keep();
      drop();
      next = t;
      timer = clock.set(() => put(t), quick && !fast ? handover : quick ? handover * 2 : wait);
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
