/**
 * Lists that change order. `read` before the change, `play` after it, and
 * each item glides from where it was seen to where it now is. Read again in
 * the middle of a glide and it carries on from there: the boxes read are the
 * ones on screen, mid-flight or not.
 */
import { MS, play } from './motion.ts';

export interface Flip { read: () => void; play: (ms?: number, step?: number) => void }

/** `name` is the data attribute that tells the items apart: 'flip' for [data-flip]. */
export function flip(root: () => HTMLElement | null, name = 'flip'): Flip {
  let was = new Map<string, DOMRect>();
  const each = (f: (el: HTMLElement, k: string) => void) => root()?.querySelectorAll<HTMLElement>(`[data-${name}]`).forEach((el) => f(el, el.getAttribute(`data-${name}`)!));
  return {
    read() {
      was = new Map();
      each((el, k) => was.set(k, el.getBoundingClientRect()));
    },
    play(ms = MS.settle, step = 0) {
      const go: (() => void)[] = [];
      let nth = -1;
      each((el, k) => {
        nth += 1;
        el.style.zIndex = '';
        const a = was.get(k);
        if (!a) return;
        // where it comes to rest, with any glide still running taken off
        el.getAnimations().forEach((x) => x.cancel());
        const b = el.getBoundingClientRect();
        const [dx, dy] = [a.left - b.left, a.top - b.top];
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) go.push(() => {
          const run = play(el, { transform: `translate(${dx}px, ${dy}px)` }, { ms, delay: step * Math.min(8, nth) });
          // whoever climbs passes in front
          if (!run || dy <= 0) return;
          el.style.zIndex = '1';
          run.finished.then(() => { el.style.zIndex = ''; }, () => undefined);
        });
      });
      go.forEach((f) => f());
      was = new Map();
    },
  };
}
