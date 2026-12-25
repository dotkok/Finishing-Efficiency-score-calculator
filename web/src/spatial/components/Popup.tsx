/**
 * One card that comes, travels and goes. Change `spot` while it is open and
 * the same card slides to the new place, on the side it is already on if there
 * is room; set it to null and it leaves. It never takes the pointer, so nothing
 * under it is blocked.
 * What it says is the children's business.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { calm } from '../core/calm.ts';
import { answer, pointed } from '../core/hold.ts';
import { css, EASE, MS, play } from '../core/motion.ts';
import type { Box, Side } from '../core/place.ts';
import { place } from '../core/place.ts';
import type { Follower } from '../core/spring.ts';
import { ALONG, follow } from '../core/spring.ts';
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

export function Popup({ spot, id, view, tilts, children, boxRef }: {
  spot: Spot | null;
  /** For aria-describedby. */
  id?: string;
  /** The part of the window it may use; all of it otherwise. */
  view?: () => Box;
  /** Stand at a slight angle, turn to face the reader as it comes and lean into a move. Square to the page without it. */
  tilts?: boolean;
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
  // what is followed is the edge of the card nearest to what it is about: a taller card grows away from it
  const edge = useRef<{ side: Side; dx: number; dy: number } | null>(null);
  const tied = useRef<{ tip: NonNullable<Spot['tip']>; side: Side; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (!spot) {
      const level = calm();
      const done = () => { setOn(false); to.current?.stop(); to.current = null; };
      if (level === 'still') return done();
      const a = el.animate([{ opacity: 0 }], { duration: MS.press, easing: css(EASE.lift), fill: 'forwards' });
      leaving.current = a;
      a.finished.then(done, () => undefined);
      return;
    }
    leaving.current?.cancel();
    leaving.current = null;
    answer();
    const size = { w: el.offsetWidth, h: el.offsetHeight };
    const was = to.current ? edge.current : null;
    const asked = spot.sides ?? ['above', 'below', 'right', 'left'];
    // the hand is under the finger, and covers whatever is there
    const all: readonly Side[] = pointed() ? ['above', ...asked.filter((s) => s !== 'above')] : asked;
    const sides = was && all.includes(was.side) ? [was.side, ...all.filter((s) => s !== was.side)] : all;
    const p = place({ ...spot, sides, size, view: view?.() ?? { x: 0, y: 0, w: document.documentElement.clientWidth, h: window.innerHeight } });
    // between two pixels its words would blur
    [p.x, p.y] = [Math.round(p.x), Math.round(p.y)];
    tied.current = spot.tip ? { tip: spot.tip, side: p.side, ...size } : null;
    el.dataset.side = p.side;
    const fresh = !to.current;
    const off = { side: p.side, dx: p.side === 'left' ? size.w : 0, dy: p.side === 'above' ? size.h : 0 };
    edge.current = off;
    to.current ??= follow([p.x + off.dx, p.y + off.dy], ([ex, ey], [vx, vy]) => {
      const [x, y] = [ex - edge.current!.dx, ey - edge.current!.dy];
      const lean = (v: number) => Math.max(-3, Math.min(3, v / 500)).toFixed(2);
      el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      if (tilts) {
        el.style.setProperty('--ry', `${lean(vx)}deg`);
        el.style.setProperty('--rx', `${lean(-vy)}deg`);
      }
      thread(tie.current, tied.current, x, y);
    }, { pace: ALONG });
    if (was && was.side !== p.side) {
      // the other side after all: from where it is on screen
      const [ex, ey] = to.current.now();
      to.current.to([ex - was.dx + off.dx, ey - was.dy + off.dy], true);
    }
    to.current.to([p.x + off.dx, p.y + off.dy], fresh);
    if (!fresh) return;
    setOn(true);
    // it comes up off the page
    const stage = el.querySelector<HTMLElement>('.sp-stage');
    const card = el.querySelector<HTMLElement>('.sp-card');
    if (stage) play(stage, { opacity: 0 }, { ms: MS.press });
    if (card) play(card, { transform: `translateZ(-50px)${tilts ? ` rotateX(${p.side === 'above' ? 12 : -12}deg) rotateY(${p.side === 'left' ? 12 : p.side === 'right' ? -12 : 0}deg)` : ''}` }, { ms: MS.state });
    if (tie.current) play(tie.current, { opacity: 0 }, { ms: MS.quick });
  }, [spot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { to.current?.stop(); to.current = null; }, []);

  if ((!spot && !on) || !last.current) return null;
  return createPortal(
    <>
      <i ref={tie} className="sp-tether" aria-hidden="true" />
      <div ref={(el) => { box.current = el; boxRef?.(el); }} id={id} role="tooltip" className="sp-pop" translate="no" data-tilts={tilts ? '' : undefined}>{last.current.children}</div>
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
