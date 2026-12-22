/**
 * One card that comes, travels and goes. Change `spot` while it is open and
 * the same card slides to the new place, leaning into the move; set it to null
 * and it leaves. It never takes the pointer, so nothing under it is blocked.
 * What it says is the children's business.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { calm } from '../core/calm.ts';
import { css, EASE, MS, play } from '../core/motion.ts';
import type { Box, Side } from '../core/place.ts';
import { place } from '../core/place.ts';
import type { Follower } from '../core/spring.ts';
import { follow } from '../core/spring.ts';
import '../styles/spatial.css';

export interface Spot {
  /** What the card is about, on screen. */
  by: Box;
  sides?: readonly Side[]; align?: 'start' | 'middle' | 'end'; gap?: number;
  /** Areas to leave uncovered. */
  clear?: readonly Box[];
  /** A point to tie the card to with a hairline, and how far from it to stop. */
  tip?: { x: number; y: number; off?: number };
}

export function Popup({ spot, id, view, children, boxRef }: {
  spot: Spot | null;
  /** For aria-describedby. */
  id?: string;
  /** The part of the window it may use; all of it otherwise. */
  view?: () => Box;
  children: ReactNode;
  boxRef?: (el: HTMLDivElement | null) => void;
}) {
  const [on, setOn] = useState(false);
  const last = useRef<{ spot: Spot; children: ReactNode } | null>(null);
  if (spot) last.current = { spot, children };
  const box = useRef<HTMLDivElement | null>(null);
  const tie = useRef<HTMLElement>(null);
  const leaving = useRef<Animation | null>(null);
  const to = useRef<Follower | null>(null);
  const tied = useRef<{ tip: NonNullable<Spot['tip']>; side: Side; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!spot) {
      const level = calm();
      const done = () => { setOn(false); to.current?.stop(); to.current = null; };
      if (level === 'still') return done();
      const a = el.animate([{ opacity: 0 }], { duration: MS.exit, easing: css(EASE.lift), fill: 'forwards' });
      leaving.current = a;
      a.finished.then(done, () => undefined);
      return;
    }
    leaving.current?.cancel();
    leaving.current = null;
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    const p = place({ ...spot, size, view: view?.() ?? { x: 0, y: 0, w: document.documentElement.clientWidth, h: window.innerHeight } });
    tied.current = spot.tip ? { tip: spot.tip, side: p.side, ...size } : null;
    el.dataset.side = p.side;
    const fresh = !to.current;
    to.current ??= follow([p.x, p.y], ([x, y], [vx, vy]) => {
      const lean = (v: number) => Math.max(-9, Math.min(9, v / 130)).toFixed(2);
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      el.style.setProperty('--ry', `${lean(vx)}deg`);
      el.style.setProperty('--rx', `${lean(-vy)}deg`);
      thread(tie.current, tied.current, x, y);
    }, { pace: 20 });
    to.current.to([p.x, p.y], fresh);
    if (!fresh) return;
    setOn(true);
    // it comes up off the page and turns to face the reader
    const stage = el.querySelector<HTMLElement>('.sp-stage');
    const card = el.querySelector<HTMLElement>('.sp-card');
    if (stage) play(stage, { opacity: 0 }, { ms: MS.quick });
    if (card) play(card, { transform: `translateZ(-70px) rotateX(${p.side === 'above' ? 18 : -18}deg) rotateY(${p.side === 'left' ? 16 : p.side === 'right' ? -16 : 0}deg)` }, { ms: MS.settle });
    if (tie.current) play(tie.current, { opacity: 0 }, { ms: MS.state });
  }, [spot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { to.current?.stop(); to.current = null; }, []);

  if ((!spot && !on) || !last.current) return null;
  return createPortal(
    <>
      <i ref={tie} className="sp-tether" aria-hidden="true" />
      <div ref={(el) => { box.current = el; boxRef?.(el); }} id={id} role="tooltip" className="sp-pop">{last.current.children}</div>
    </>, document.body);
}

/** The hairline from the card's near edge to the point it is about. */
function thread(el: HTMLElement | null, t: { tip: NonNullable<Spot['tip']>; side: Side; w: number; h: number } | null, x: number, y: number) {
  if (!el) return;
  if (!t) {
    el.style.transform = 'scaleX(0)';
    return;
  }
  const inside = (v: number, a: number, len: number) => Math.max(a + 14, Math.min(a + len - 14, v));
  const [ax, ay] = t.side === 'left' ? [x + t.w, inside(t.tip.y, y, t.h)] : t.side === 'right' ? [x, inside(t.tip.y, y, t.h)]
    : [inside(t.tip.x, x, t.w), t.side === 'above' ? y + t.h : y];
  const [dx, dy] = [t.tip.x - ax, t.tip.y - ay];
  const long = Math.max(0, Math.hypot(dx, dy) - (t.tip.off ?? 0));
  el.style.transform = `translate3d(${ax.toFixed(2)}px, ${ay.toFixed(2)}px, 0) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scaleX(${long.toFixed(2)})`;
}
