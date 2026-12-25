/**
 * Press and hold: how a finger points. A tap goes on doing what it did, and
 * whatever answers a mouse pointing at it answers a held finger, because that
 * is what it is told: hold still for a moment, and the thing under the finger
 * is sent the pointer events of a mouse resting there. Sliding along a chart
 * goes from mark to mark. Lift the finger and the card stays to be read, until
 * the next touch somewhere else, or a scroll. A card that came up on a tap, or
 * as the finger landed, goes the same way.
 *
 * A finger's own coming and going is kept from the page. The browser reports
 * a lifted finger as one that has left, which shut a card as it was opened.
 */
const HOLD = 300;
/** Further than this (px) before the hold is up, and it is a scroll or a swipe. */
const SLIP = 10;

let held = false;
let at: Element | null = null;
/** Where the finger came down. The browser tells this, and nothing else, of every move until it lifts, wherever the finger has got to. */
let first: Element | null = null;
/** A card is up, whatever brought it. */
let up = false;
let answered = false;
/** When a card last came up: some charts answer the touch itself, before the hold is up. */
let spoke = -1;
const heard = new Set<() => void>();

/** A finger is down and pointing. */
export const holding = () => held;
/** What is pointed at was reached by holding, and is still on show. */
export const pointed = () => held || (answered && at !== null);
/** A card has come up. The tap that would follow the hold is dropped only then: a slow press on a plain button still works. */
export function answer() {
  spoke = performance.now();
  up = true;
  if (!held || answered) return;
  answered = true;
  heard.forEach((f) => f());
}
export const onAnswer = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };

/**
 * For a chart in a box that scrolls sideways: a held finger slides from mark to
 * mark over it, and does not drag it along. One that has not held still first
 * scrolls it as ever.
 */
export function slides(el: HTMLElement): () => void {
  const keep = (e: TouchEvent) => { if (held && e.cancelable) e.preventDefault(); };
  el.addEventListener('touchmove', keep, { passive: false });
  return () => el.removeEventListener('touchmove', keep);
}

function tell(type: string, el: Element, x: number, y: number, related: Element | null = null) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, clientX: x, clientY: y, relatedTarget: related }));
}
function leave(x = 0, y = 0, to: Element | null = null) {
  const [was, down] = [at, first];
  at = null;
  first = null;
  up = false;
  answered = false;
  if (was?.isConnected) tell('pointerout', was, x, y, to);
  // it answered the finger's moves after the finger had slid off it, so it has to hear this too
  if (down && down !== was && down.isConnected && !(to && down.contains(to))) tell('pointerout', down, x, y, to);
}
function point(x: number, y: number) {
  const el = document.elementFromPoint(x, y);
  if (!el) return;
  if (el !== at) {
    const was = at?.isConnected ? at : null;
    if (was) tell('pointerout', was, x, y, el);
    at = el;
    tell('pointerover', el, x, y, was);
  }
  tell('pointermove', el, x, y);
}

/** Once for the page. Gives back how to take it off again. */
export function pointByHolding(): () => void {
  let from: { id: number; x: number; y: number; t: number; late?: boolean } | null = null;
  let timer = 0;
  let dropUntil = 0;
  /** The held finger has gone on to another chart. */
  let gone = false;
  const finger = (e: PointerEvent) => e.isTrusted && e.pointerType === 'touch';
  const off = () => { window.clearTimeout(timer); from = null; held = false; };
  const down = (e: PointerEvent) => {
    if (!finger(e)) return;
    off();
    dropUntil = 0;
    gone = false;
    if (!e.isPrimary || !(e.target instanceof Element)) return;
    // the same chart answers for itself; anywhere else, what was pointed at is done with
    if (at && !at.contains(e.target) && !(e.target instanceof SVGSVGElement && e.target.contains(at))) leave(e.clientX, e.clientY, e.target);
    // a tap may open something of its own, and this is where it is left from
    at ??= e.target;
    first = e.target;
    // a slider or a box to type in has its own use for a held finger
    if (e.target.closest('input, select, textarea, [contenteditable]')) return;
    const start: NonNullable<typeof from> = from = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
    // a card still up from the last hold on this same thing counts too
    const [since, before] = [performance.now(), answered];
    const due = performance.now() + HOLD;
    timer = window.setTimeout(function hold() {
      // a busy phone is late with this, and later still with the news that the finger has gone: hear that first
      if (performance.now() - due > 40 && from === start && !start.late) {
        start.late = true;
        timer = window.setTimeout(hold, 40);
        return;
      }
      held = true;
      answered = before || spoke >= since;
      at = null;
      point(start.x, start.y);
    }, HOLD);
  };
  const move = (e: PointerEvent) => {
    if (!finger(e) || !from || e.pointerId !== from.id) return;
    if (held) {
      point(e.clientX, e.clientY);
      const now = at?.closest('svg');
      if (!gone && first && now && now !== first.closest('svg')) {
        gone = true;
        if (first.isConnected) tell('pointerout', first, e.clientX, e.clientY, at);
        first = null;
      }
      // the chart it came down on would go on answering beside this one
      if (gone) e.stopImmediatePropagation();
    } else if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLIP) window.clearTimeout(timer);
  };
  const lift = (e: PointerEvent) => {
    if (!finger(e)) return;
    // by the finger's own clock it was a tap after all, and does what a tap does
    if (held && from && e.timeStamp - from.t < HOLD) leave(e.clientX, e.clientY);
    if (held && answered) dropUntil = performance.now() + 500;
    off();
  };
  const click = (e: MouseEvent) => {
    if (performance.now() > dropUntil) return;
    dropUntil = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  /** The long-press menu, over a card that has just come up. */
  const menu = (e: Event) => { if (held) e.preventDefault(); };
  const hide = (e: PointerEvent) => { if (finger(e)) e.stopImmediatePropagation(); };
  const scrolled = () => { if (!held && up) leave(); };
  const all = { capture: true, passive: true } as const;
  const on: [string, (e: never) => void, AddEventListenerOptions][] = [
    ['pointerdown', down, all], ['pointermove', move, all], ['pointerup', lift, all], ['pointercancel', off, all],
    ['pointerover', hide, all], ['pointerout', hide, all], ['scroll', scrolled, all],
    ['click', click, { capture: true }], ['contextmenu', menu, { capture: true }],
  ];
  for (const [t, f, o] of on) window.addEventListener(t, f as EventListener, o);
  return () => {
    off();
    leave();
    for (const [t, f, o] of on) window.removeEventListener(t, f as EventListener, o);
  };
}
