/**
 * One surface turning into the next. Before the old one goes, `pickUp` notes
 * where its parts are on screen; once the new one is there, `putDown` starts
 * each of its parts from that place. No copies are made and nothing is locked:
 * the new surface is the real one from its first frame, and can be used.
 */
import { calm } from './calm.ts';
import { css, EASE, MS, play } from './motion.ts';

type Parts = Record<string, Element | null | undefined>;
interface Held { box: DOMRect; font: number }
const held = new Map<string, { parts: Map<string, Held>; at: number }>();
/** What is picked up and not put down is forgotten after this long (ms). */
const LAPSE = 900;

export function pickUp(id: string, parts: Parts): void {
  const m = new Map<string, Held>();
  for (const [k, el] of Object.entries(parts)) if (el) m.set(k, { box: el.getBoundingClientRect(), font: parseFloat(getComputedStyle(el).fontSize) || 16 });
  held.set(id, { parts: m, at: performance.now() });
}
export const isHeld = (id: string) => {
  const h = held.get(id);
  return !!h && performance.now() - h.at < LAPSE;
};

/**
 * `words` are parts to size by their type, not their box: a name can wrap
 * differently in its new place. `surface` is the part that is the card itself:
 * a sheet of paper grows from the old one to the new and gives way to it.
 */
export function putDown(id: string, parts: Parts, { words = [], surface, ms = MS.settle }: { words?: readonly string[]; surface?: string; ms?: number } = {}): boolean {
  const h = held.get(id);
  held.delete(id);
  if (!h || performance.now() - h.at > LAPSE || calm() !== 'full') return false;
  for (const [k, el] of Object.entries(parts)) {
    const a = h.parts.get(k);
    if (!el || !a) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if (k === surface) {
      sheet(a.box, b, el as HTMLElement, Object.values(parts).filter((x): x is Element => !!x && x !== el), ms);
      continue;
    }
    const s = words.includes(k) ? a.font / (parseFloat(getComputedStyle(el).fontSize) || 16) : a.box.width / b.width;
    (el as HTMLElement).style.transformOrigin = '0 0';
    play(el as HTMLElement, { transform: `translate(${a.box.left - b.left}px, ${a.box.top - b.top}px) scale(${s})` }, { ms });
  }
  return true;
}

/** The sheet lies inside the new surface, under everything on it, so the parts that travel are seen the whole way. */
function sheet(a: DOMRect, b: DOMRect, el: HTMLElement, moved: readonly Element[], ms: number) {
  const g = document.createElement('i');
  g.className = 'sp-sheet-grow';
  g.setAttribute('aria-hidden', 'true');
  const loose = getComputedStyle(el).position === 'static';
  if (loose) el.style.position = 'relative';
  el.style.isolation = 'isolate';
  el.append(g);
  const done = () => {
    g.remove();
    el.style.isolation = '';
    if (loose) el.style.position = '';
  };
  const small = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`;
  g.animate([{ transform: small }, { transform: 'none' }], { duration: ms, easing: css(EASE.ink), fill: 'both' }).finished.then(done, done);
  el.animate([{ backgroundColor: 'transparent', borderColor: 'transparent' }, { backgroundColor: 'transparent', borderColor: 'transparent' }], { duration: ms });
  // what was not on the old card comes up once there is paper under it
  const rest = (n: Element) => {
    for (const c of n.children) {
      if (c === g || moved.includes(c)) continue;
      if (moved.some((m) => c.contains(m))) rest(c);
      else play(c as HTMLElement, { opacity: 0 }, { ms: MS.state, delay: ms * 0.3 });
    }
  };
  rest(el);
}
