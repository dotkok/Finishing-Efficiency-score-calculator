/** A line from the score pressed to its numbers in the next column. Where the columns stand one under the other there is no line. */
import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useFollow } from '../spatial/components/useFollow.ts';

/** Where something rests inside `home`, whatever it is doing on the way there. */
function rests(el: HTMLElement, home: HTMLElement) {
  let [x, y] = [0, 0];
  for (let at: HTMLElement | null = el; at && at !== home; at = at.offsetParent as HTMLElement | null) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

export function Tie({ of, on }: { of: RefObject<HTMLElement>; on: string }) {
  const line = useRef<SVGPathElement>(null);
  const [ends, setEnds] = useState<readonly number[] | null>(null);
  useLayoutEffect(() => {
    const home = of.current;
    if (!home) return;
    const look = () => {
      const from = home.querySelector<HTMLElement>('.pickline[aria-pressed="true"]')?.closest<HTMLElement>('[data-line]');
      const to = home.querySelector<HTMLElement>('#cmp-nums .cmp-h');
      if (!from || !to) return setEnds(null);
      const [a, b] = [rests(from, home), rests(to, home)];
      setEnds(b.x > a.x + a.w ? [a.x + a.w + 5, a.y + a.h / 2, b.x - 7, b.y + b.h / 2] : null);
    };
    look();
    const seen = new ResizeObserver(look);
    seen.observe(home);
    return () => seen.disconnect();
  }, [of, on]);
  useFollow(ends, ([ax, ay, bx, by]) => {
    const mid = (ax + bx) / 2;
    line.current?.setAttribute('d', `M${ax.toFixed(1)} ${ay.toFixed(1)}C${mid.toFixed(1)} ${ay.toFixed(1)} ${mid.toFixed(1)} ${by.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
  }, 18);
  return ends && <svg className="tie" aria-hidden="true"><path ref={line} /><circle cx={ends[2]} cy={ends[3]} r={2.5} /></svg>;
}
