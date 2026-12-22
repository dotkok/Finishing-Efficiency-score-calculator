/**
 * Followers: values that chase a target and never overshoot it (critically
 * damped). Give one a new target at any moment and it bends towards it with
 * the speed it already has. All of them share one frame loop, which stops
 * when the last one is at rest.
 */
import { moves } from './calm.ts';

/**
 * The pace of anything that goes along with the pointer: nearly there in 80 ms,
 * at rest in 140. Things that answer the same movement share it, or they come
 * in one after another and the whole feels slow.
 */
export const ALONG = 48;

/** One step of `dt` seconds. `pace` is how eager it is: about 4.7 / pace seconds to arrive. */
export function step(x: number, v: number, to: number, pace: number, dt: number): [x: number, v: number] {
  const d = x - to;
  const j = (v + pace * d) * dt;
  const e = Math.exp(-pace * dt);
  return [to + (d + j) * e, (v - pace * j) * e];
}

export interface Follower {
  /** Chase this; `jump` puts it there at once. */
  to: (target: readonly number[], jump?: boolean) => void;
  now: () => readonly number[];
  /** Let go: no more frames, and it stays where it is. */
  stop: () => void;
}

const awake = new Set<(dt: number) => boolean>();
let id = 0;
let last = 0;
function loop(t: number) {
  // the time that has really passed, however long the frame took: a slow page shows fewer frames, never slow motion
  const dt = Math.min(0.25, Math.max(0.001, (t - last) / 1000));
  last = t;
  for (const f of awake) if (!f(dt)) awake.delete(f);
  id = awake.size ? requestAnimationFrame(loop) : 0;
}
function wake(f: (dt: number) => boolean) {
  awake.add(f);
  if (id) return;
  last = performance.now();
  id = requestAnimationFrame(loop);
}

/**
 * `each` gets the values, and their speeds (units a second), once a frame
 * while they change. `near` is how close counts as there.
 */
export function follow(start: readonly number[], each: (x: readonly number[], v: readonly number[]) => void, { pace = 22, near = 0.05 }: { pace?: number; near?: number } = {}): Follower {
  let x = [...start];
  let v = start.map(() => 0);
  let goal = [...start];
  const tick = (dt: number) => {
    let busy = false;
    for (let i = 0; i < x.length; i++) {
      [x[i], v[i]] = step(x[i], v[i], goal[i], pace, dt);
      if (Math.abs(x[i] - goal[i]) > near || Math.abs(v[i]) > near * 20) busy = true;
    }
    if (!busy) {
      x = [...goal];
      v = goal.map(() => 0);
    }
    each(x, v);
    return busy;
  };
  return {
    to(target, jump) {
      goal = [...target];
      if (jump || !moves()) {
        awake.delete(tick);
        x = [...goal];
        v = goal.map(() => 0);
        each(x, v);
      } else wake(tick);
    },
    now: () => x,
    stop: () => { awake.delete(tick); },
  };
}
