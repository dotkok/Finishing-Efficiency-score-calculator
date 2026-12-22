/**
 * Pointing at a mark on the Leagues page, in one place: what a mark listens
 * for, and the label that answers. Every chart here goes through `on` and
 * `tip`, so a richer layer can take over by changing this file alone.
 * A finger has no hover: the first tap names the mark, the second opens it.
 */
import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Tip } from '../../charts/kit.tsx';

interface Now<T> { id: string; item: T; x: number; y: number; w: number }

export function usePoint<T>() {
  const box = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState<Now<T> | null>(null);
  const finger = useRef(false);
  const was = useRef(false);
  const show = (id: string, item: T, x: number, y: number) => setNow({ id, item, x, y, w: box.current?.clientWidth ?? 0 });
  const hide = () => setNow(null);
  const beside = (id: string, item: T, el: Element) => {
    const b = box.current?.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (b) show(id, item, r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top);
  };
  /** Everything a mark needs: its label on hover, focus or a first tap, and what pressing it does. */
  const on = (id: string, item: T, go?: () => void) => ({
    onPointerDown: (e: PointerEvent<Element>) => { finger.current = e.pointerType === 'touch'; was.current = now?.id === id; },
    onPointerEnter: (e: PointerEvent<Element>) => { if (e.pointerType !== 'touch') beside(id, item, e.currentTarget); },
    onPointerLeave: (e: PointerEvent<Element>) => { if (e.pointerType !== 'touch') hide(); },
    onFocus: (e: { currentTarget: Element }) => beside(id, item, e.currentTarget),
    onBlur: hide,
    onClick: (e: { currentTarget: Element }) => {
      if (finger.current && !was.current) beside(id, item, e.currentTarget);
      else go?.();
    },
  });
  const tip = (render: (item: T) => ReactNode) => now && <Tip x={now.x} y={now.y} w={now.w}>{render(now.item)}</Tip>;
  return { box, on, tip, show, hide, id: now?.id ?? null, item: now?.item ?? null };
}

/** One stop on the Tab key for a whole set of marks; the arrows walk along them. */
export function walk(e: KeyboardEvent<Element>) {
  const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-mark]')];
  const i = all.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  if ((e.key === 'Enter' || e.key === ' ') && all[i] instanceof SVGElement) {
    e.preventDefault();
    all[i].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  } else if (step || e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    all[e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + step))]?.focus();
  }
}
