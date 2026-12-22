/**
 * The timing ladder, the easings, and one way to animate that can always be
 * cut off. The numbers are the portfolio's own (site/lib/motion.ts), so a
 * card here and a plate there move alike.
 */
import { calm } from './calm.ts';

/** Milliseconds. */
export const MS = { press: 120, quick: 180, state: 300, settle: 420, exit: 160 } as const;

export type Curve = readonly [number, number, number, number];
export const EASE = {
  /** arrivals */
  ink: [0.22, 1, 0.36, 1],
  /** departures: quick off the paper */
  lift: [0.5, 0, 0.75, 0],
  /** a pen drawing a line */
  pen: [0.45, 0.05, 0.4, 1],
} as const satisfies Record<string, Curve>;
export const css = (c: Curve) => `cubic-bezier(${c.join(', ')})`;

const axis = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
/** Solve axis(a, b, t) = v for t; both of a curve's axes only ever rise. */
function solve(a: number, b: number, v: number): number {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (axis(a, b, t) < v) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}
/** How far along something is at time `t` (both 0 to 1). */
export const reached = (c: Curve, t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : axis(c[1], c[3], solve(c[0], c[2], t)));
/** The other way round: when it gets `far` along. It is how a mark knows when the pen arrives. */
export const when = (c: Curve, far: number) => (far <= 0 ? 0 : far >= 1 ? 1 : axis(c[0], c[2], solve(c[1], c[3], far)));

export interface Frame { transform?: string; opacity?: number }
export interface PlayOptions { ms?: number; ease?: Curve; delay?: number }

const running = new WeakMap<Element, Animation>();
/**
 * Bring an element to rest from `from`. "Rest" is whatever its styles say, so
 * nothing needs clearing up afterwards. Play it again before it has finished
 * and the new one starts from where the element is on screen, not from `from`:
 * nothing ever jumps, and nothing ever queues.
 */
export function play(el: HTMLElement | SVGElement, from: Frame, o: PlayOptions = {}): Animation | null {
  const level = calm();
  const was = running.get(el);
  let start = from;
  if (was && was.playState === 'running') {
    const now = getComputedStyle(el);
    start = { ...(from.transform !== undefined && { transform: now.transform }), ...(from.opacity !== undefined && { opacity: Number(now.opacity) }) };
  }
  was?.cancel();
  running.delete(el);
  if (level === 'still' || typeof el.animate !== 'function') return null;
  if (level === 'reduced') {
    if (from.opacity === undefined) return null;
    start = { opacity: start.opacity };
  }
  const a = el.animate([{ ...start, offset: 0 } as Keyframe], {
    duration: level === 'reduced' ? MS.press : o.ms ?? MS.state, delay: level === 'reduced' ? 0 : o.delay ?? 0, easing: css(o.ease ?? EASE.ink), fill: 'backwards',
  });
  running.set(el, a);
  return a;
}
