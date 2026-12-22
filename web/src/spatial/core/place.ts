/**
 * Where a card goes: beside what it is about, inside the window, and off
 * whatever must stay readable. Plain sums, so it can be tested without a page.
 */
export interface Box { x: number; y: number; w: number; h: number }
export type Side = 'left' | 'right' | 'above' | 'below';
export interface Place { x: number; y: number; side: Side }

export const boxOf = (r: { left: number; top: number; width: number; height: number }): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });
const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));

export function place({ by, size, view, sides = ['above', 'below', 'right', 'left'], align = 'middle', gap = 12, margin = 10, clear = [] }: {
  /** What the card is about. */
  by: Box;
  size: { w: number; h: number };
  /** The window, less anything stuck to its edges. */
  view: Box;
  /** Sides in order of preference. */
  sides?: readonly Side[];
  /** How it lines up along the side. */
  align?: 'start' | 'middle' | 'end';
  gap?: number; margin?: number;
  /** Areas the card should leave uncovered. */
  clear?: readonly Box[];
}): Place {
  const along = (a: number, len: number, own: number) => (align === 'start' ? a : align === 'end' ? a + len - own : a + (len - own) / 2);
  let best: Place | null = null;
  let least = Infinity;
  for (const side of sides) {
    const flat = side === 'left' || side === 'right';
    const raw = {
      x: side === 'left' ? by.x - gap - size.w : side === 'right' ? by.x + by.w + gap : along(by.x, by.w, size.w),
      y: side === 'above' ? by.y - gap - size.h : side === 'below' ? by.y + by.h + gap : along(by.y, by.h, size.h),
    };
    const x = clamp(raw.x, view.x + margin, view.x + view.w - margin - size.w);
    const y = clamp(raw.y, view.y + margin, view.y + view.h - margin - size.h);
    const me = { x, y, ...size };
    // sliding along a side is free; being pushed back over what it is about is not
    const cost = (flat ? Math.abs(x - raw.x) * size.h : Math.abs(y - raw.y) * size.w) + clear.reduce((t, b) => t + over(me, b), 0);
    if (cost < least - 0.5) {
      least = cost;
      best = { x, y, side };
    }
  }
  return best!;
}
