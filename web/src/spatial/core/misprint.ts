/**
 * The site's glitch, for a drawing: it splits into two inks as if printed
 * slightly off, changes while they are furthest apart, and comes back together.
 * It marks a change and then stops. With less motion asked for, there is only
 * the change.
 */
import { calm } from './calm.ts';

/** How long until the inks are back together, and when the change lands (ms). The same shape as the site's own (globals.css `shift-aberrate`). */
const MS = 1500;
const LANDS = 140;

export function misprint(el: HTMLElement, [a, b]: readonly [string, string], change: () => void, apart = 11) {
  if (calm() !== 'full' || typeof el.animate !== 'function') {
    change();
    return;
  }
  const at = (k: number) => [[a, 1], [b, -1]].map(([ink, s]) => `drop-shadow(${(Number(s) * apart * k).toFixed(1)}px ${(Number(s) * apart * k * -0.35).toFixed(1)}px 0 color-mix(in srgb, ${ink} ${Math.round(40 + 45 * k)}%, transparent))`).join(' ');
  // whatever is only there to keep words clear of a drawing steps aside while the inks are apart
  el.dataset.misprint = '';
  const run = el.animate([{ filter: at(0.7) }, { filter: at(1), offset: 0.1 }, { filter: at(0.42), offset: 0.5 }, { filter: at(0) }], { duration: MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  run.onfinish = run.oncancel = () => { delete el.dataset.misprint; };
  window.setTimeout(change, LANDS);
}
