/**
 * How much may move. The page says it with `data-quality` on <html>:
 *   (absent)   full: everything here moves
 *   reduced    no travel, tilt or drawing; short fades only
 *   still      every state is its final frame
 * A page that says nothing is still governed by the system's own
 * reduced-motion setting, which is read as `still`.
 */
export type Calm = 'full' | 'reduced' | 'still';

export function calm(): Calm {
  if (typeof document === 'undefined') return 'still';
  const v = document.documentElement.getAttribute('data-quality');
  if (v === 'reduced' || v === 'still') return v;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'still' : 'full';
}

/** True only where things may travel. */
export const moves = () => calm() === 'full';
