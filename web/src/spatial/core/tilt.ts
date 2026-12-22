/**
 * A surface that leans to the pointer. It writes three CSS variables and
 * nothing else: --rx and --ry (degrees) and --near (0 to 1, how much it is
 * being looked at). What they do is up to the stylesheet.
 */
import { moves } from './calm.ts';
import { follow } from './spring.ts';

export function tilt(el: HTMLElement, { max = 6, pace = 16 }: { max?: number; pace?: number } = {}): () => void {
  const f = follow([0, 0, 0], ([rx, ry, near]) => {
    el.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
    el.style.setProperty('--near', near.toFixed(3));
  }, { pace, near: 0.01 });
  // the box is read once on the way in: reading it while it leans would feed the lean back into itself
  let box: DOMRect | null = null;
  const on = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || !moves()) return;
    box ??= el.getBoundingClientRect();
    const x = Math.max(-1, Math.min(1, ((e.clientX - box.left) / box.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((e.clientY - box.top) / box.height) * 2 - 1));
    f.to([-y * max, x * max, 1]);
  };
  const off = () => { box = null; f.to([0, 0, 0]); };
  el.addEventListener('pointermove', on);
  el.addEventListener('pointerleave', off);
  return () => {
    f.stop();
    el.removeEventListener('pointermove', on);
    el.removeEventListener('pointerleave', off);
  };
}
