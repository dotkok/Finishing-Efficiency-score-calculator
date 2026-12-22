/**
 * Boxes seen from an angle, in parallel projection: nothing gets smaller with
 * distance, so equal things look equal wherever they are. This is where a
 * point lands, for setting flat words beside a turned shape.
 * The same turn in CSS is `rotateX(x) rotateY(y)` with no perspective.
 */
export interface Turn { x: number; y: number }
export type Point = readonly [x: number, y: number, z: number];

export function lands([x, y, z]: Point, t: Turn): [x: number, y: number] {
  const [a, b] = [(t.x * Math.PI) / 180, (t.y * Math.PI) / 180];
  const deep = -x * Math.sin(b) + z * Math.cos(b);
  return [x * Math.cos(b) + z * Math.sin(b), y * Math.cos(a) - deep * Math.sin(a)];
}

/** Slabs piled up, first at the top: how tall each is and where it starts. A thin one keeps `min`, and the rest give way. */
export function piled(weights: readonly number[], tall: number, min = 0): { top: number; h: number }[] {
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const small = weights.map((w) => (w / total) * tall < min);
  const left = tall - min * small.filter(Boolean).length;
  const rest = weights.reduce((t, w, i) => t + (small[i] ? 0 : w), 0) || 1;
  let y = 0;
  return weights.map((w, i) => {
    const h = small[i] ? min : (w / rest) * left;
    const top = y;
    y += h;
    return { top, h };
  });
}

/** Labels that want a place each, kept at least `gap` apart and as near to it as they can be. In and out in the same order, top down. */
export function spaced(want: readonly number[], gap: number, lo: number, hi: number): number[] {
  const y = [...want];
  for (let i = 0; i < y.length; i++) y[i] = Math.max(i ? y[i - 1] + gap : lo, y[i]);
  for (let i = y.length - 1; i >= 0; i--) y[i] = Math.min(i < y.length - 1 ? y[i + 1] - gap : hi, y[i]);
  return y;
}
