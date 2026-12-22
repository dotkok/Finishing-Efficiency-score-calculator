/**
 * The lower parts of a long page, on a phone: the top is drawn and answers
 * first, and the rest follows as it nears the screen, or once the phone has a
 * moment. Everything is there within a second or two either way.
 */
import { startTransition, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export function Later({ now, turn = 1, tall = 320, children }: {
  /** Draw it with the rest of the page: anywhere but on a phone. */
  now?: boolean;
  /** Its place in the queue. */
  turn?: number;
  /** About how tall it will be, so that the page does not jump. */
  tall?: number;
  children: ReactNode;
}) {
  const [on, setOn] = useState(!!now);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (on) return;
    const go = () => startTransition(() => setOn(true));
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) go(); }, { rootMargin: '250px 0px' });
    if (box.current) io.observe(box.current);
    const id = window.setTimeout(go, 500 + turn * 220);
    return () => { io.disconnect(); window.clearTimeout(id); };
  }, [on, turn]);
  return on || now ? <>{children}</> : <div ref={box} style={{ minHeight: tall }} aria-hidden="true" />;
}
