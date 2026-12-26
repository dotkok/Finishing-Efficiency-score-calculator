/**
 * Pointing at a mark on the Leagues page, in one place: what a mark listens
 * for, and the card that answers. Every chart here goes through `on` and
 * `tip`; the card, how it travels and when it means to come are the shared
 * layer's (src/spatial). What lights up under the pointer never waits for it.
 * A finger has no hover: the first tap names the mark, the second opens it.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import type { Spot } from '../../spatial/components/Popup.tsx';
import { Popup } from '../../spatial/components/Popup.tsx';
import { intent } from '../../spatial/core/intent.ts';
import type { Box } from '../../spatial/core/place.ts';
import { boxOf } from '../../spatial/core/place.ts';
import { view } from '../../ui/preview/view.ts';

interface Now<T> {
  id: string; item: T;
  /** The mark, or a point of the chart when the chart is read as a whole. */
  el: Element; at?: { x: number; y: number };
  /** Asked with a key: it stays with the mark when the page scrolls. */
  keyed?: boolean;
}
/** A mark's place on screen; one that is only a point (a player on the pitch) is as big as what stands on it. */
function boxAt(el: Element): Box {
  const own = el.getBoundingClientRect();
  if (own.width && own.height) return boxOf(own);
  const all = [...el.children].map((c) => c.getBoundingClientRect());
  const [x, y] = [Math.min(...all.map((r) => r.left)), Math.min(...all.map((r) => r.top))];
  return { x, y, w: Math.max(...all.map((r) => r.right)) - x, h: Math.max(...all.map((r) => r.bottom)) - y };
}
interface Where {
  /** Where the card goes first, for a chart with something to read over it. */
  sides?: Spot['sides'];
  /** What it keeps clear of, when that is more than the mark; and how close it comes. */
  by?: (mark: Box, chart: Box) => Box; gap?: number;
}
function spotOf(n: Now<unknown>, chart: Element | null, { sides, by, gap }: Where): Spot {
  const b = boxAt(n.el);
  if (n.at) return { by: { x: b.x + n.at.x - 8, y: b.y + n.at.y - 8, w: 16, h: 16 } };
  // a mark as tall as its chart is read from beside it
  return b.h > 150 && !by ? { by: b, sides: ['right', 'left'], gap: 6 } : { by: by && chart ? by(b, boxOf(chart.getBoundingClientRect())) : b, sides, gap };
}

export function usePoint<T>(where: Where = {}) {
  /** The card's own id, for the mark it describes. */
  const pop = useId();
  const box = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<Now<T> | null>(null);
  const hover = useMemo(() => intent<Now<T>>((a, b) => a.id === b.id, setNow), []);
  const [moved, setMoved] = useState(0);
  const finger = useRef(false);
  const was = useRef(false);
  useEffect(() => {
    // the pointer has moved on when the page scrolls under it; a key brings its mark into view, and the card goes along
    const scrolled = () => (hover.open()?.keyed ? setMoved((n) => n + 1) : hover.cancel());
    window.addEventListener('scroll', scrolled, { passive: true, capture: true });
    window.addEventListener('resize', hover.cancel);
    return () => {
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.removeEventListener('resize', hover.cancel);
      hover.cancel();
    };
  }, [hover]);
  const over = (id: string, item: T) => (e: PointerEvent<Element>) => { if (e.pointerType !== 'touch') hover.over({ id, item, el: e.currentTarget }, e.clientX, e.clientY); };
  /** Everything a mark needs: its card on hover, focus or a first tap, and what pressing it does. */
  const on = (id: string, item: T, go?: () => void) => ({
    onPointerDown: (e: PointerEvent<Element>) => { finger.current = e.pointerType === 'touch'; was.current = hover.open()?.id === id; },
    onPointerEnter: over(id, item),
    onPointerMove: over(id, item),
    onPointerLeave: (e: PointerEvent<Element>) => { if (e.pointerType !== 'touch') hover.out(); },
    onFocus: (e: { currentTarget: Element }) => { if (e.currentTarget.matches(':focus-visible')) hover.now({ id, item, el: e.currentTarget, keyed: true }); },
    onBlur: () => hover.cancel(),
    onClick: (e: { currentTarget: Element }) => {
      if (finger.current && !was.current) hover.now({ id, item, el: e.currentTarget });
      else { hover.cancel(); go?.(); }
    },
  });
  /** Read as a whole: the nearest point of the chart to the pointer, at once. */
  const show = (id: string, item: T, x: number, y: number) => { if (box.current) hover.now({ id: `${id}`, item, el: box.current, at: { x, y } }); };
  const spot = useMemo(() => (now ? spotOf(now, box.current, where) : null), [now, moved]); // eslint-disable-line react-hooks/exhaustive-deps
  /** `bare`: what is given is a card already. */
  const tip = (render: (item: T) => ReactNode, bare = false) => <Popup spot={spot} view={view} id={pop}>{now && (bare ? render(now.item) : <DepthCard className="lx-card" sheets={1}><div className="sp-z" style={z(10)}>{render(now.item)}</div></DepthCard>)}</Popup>;
  return { box, on, tip, show, pop, hide: hover.cancel, id: now?.id ?? null, item: now?.item ?? null };
}

/** One stop on the Tab key for a whole set of marks; the arrows walk along them. In a table `across` marks wide, up and down go by the row. */
export function walk(e: KeyboardEvent<Element>, across = 1) {
  const table = across > 1;
  const step = ({ ArrowRight: 1, ArrowDown: across, ArrowLeft: -1, ArrowUp: -across } as Record<string, number>)[e.key];
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-mark]')];
  const i = all.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  if ((e.key === 'Enter' || e.key === ' ') && (table || all[i] instanceof SVGElement)) {
    e.preventDefault();
    all[i].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  } else if (step || e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    // the edge of a table is an edge
    if (table && step && (!all[i + step] || (Math.abs(step) === 1 && Math.floor((i + step) / across) !== Math.floor(i / across)))) return;
    all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + step))]?.focus();
  }
}
