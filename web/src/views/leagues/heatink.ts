/**
 * The colours of the site's heatmaps (charts/ramp.ts), for a map that is drawn
 * as shapes: the strip for this theme's accent on this paper, and a new one
 * when the theme changes. The accent is chosen as charts/Heat.tsx chooses it:
 * whichever of the two stands out more.
 */
import { useEffect, useState } from 'react';
import type { RGB } from '../../charts/ramp.ts';
import { ramp } from '../../charts/ramp.ts';

function strip(): Uint8Array {
  const css = getComputedStyle(document.documentElement);
  const pen = document.createElement('canvas').getContext('2d')!;
  const rgb = (name: string): RGB => {
    pen.fillStyle = '#808080';
    pen.fillStyle = css.getPropertyValue(name).trim();
    const n = parseInt(String(pen.fillStyle).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const light = (c: RGB) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const paper = light(rgb('--paper'));
  const apart = (c: RGB) => (Math.max(light(c), paper) + 0.05) / (Math.min(light(c), paper) + 0.05);
  const [a, b] = [rgb('--gold'), rgb('--gold-2')];
  return ramp(apart(b) >= apart(a) ? b : a, paper < 0.25);
}

export function useHeatInk(): Uint8Array {
  const [now, set] = useState(strip);
  useEffect(() => {
    const mo = new MutationObserver(() => set((was) => { const next = strip(); return next.every((v, i) => v === was[i]) ? was : next; }));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-skin', 'data-themes'] });
    return () => mo.disconnect();
  }, []);
  return now;
}
/** A colour of the strip, 0 the faintest and 1 the hottest. */
export const inkAt = (s: Uint8Array, t: number) => { const i = Math.round(Math.max(0, Math.min(1, t)) * 255) * 4; return `rgb(${s[i]} ${s[i + 1]} ${s[i + 2]})`; };
