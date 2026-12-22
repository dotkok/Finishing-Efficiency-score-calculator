/**
 * Numbers that go along with the page's state: `paint` is handed them on every
 * frame until they get there, and React draws nothing in between. Null lets go,
 * and the next numbers start where they are. Always give it the same count.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Follower } from '../core/spring.ts';
import { ALONG, follow } from '../core/spring.ts';

export function useFollow(to: readonly number[] | null, paint: (x: readonly number[]) => void, pace = ALONG) {
  const at = useRef<Follower | null>(null);
  const draw = useRef(paint);
  draw.current = paint;
  useLayoutEffect(() => {
    if (!to) {
      at.current?.stop();
      at.current = null;
      return;
    }
    const first = !at.current;
    at.current ??= follow(to, (x) => draw.current(x), { pace });
    at.current.to(to, first);
  });
  useEffect(() => () => at.current?.stop(), []);
}
