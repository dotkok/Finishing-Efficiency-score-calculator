/**
 * Where a line drawn with curveMonotoneX is at `px` across. Its curves have
 * their handles a third of the way along, so across goes evenly from end to
 * end and the height is the plain cubic: the same as asking the drawn path
 * (getPointAtLength), without making the browser walk it, which took a phone
 * a third of a second.
 */
/** From x0 to x1, and the four heights that shape it. */
export type Piece = readonly [x0: number, x1: number, y0: number, h0: number, h1: number, y1: number];

export function piecesOf(d: string): Piece[] {
  const out: Piece[] = [];
  let [x, y] = [0, 0];
  for (const [, how, rest] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    if (how === 'M') [x, y] = n;
    else if (how === 'C') for (let i = 0; i + 5 < n.length; i += 6) { out.push([x, n[i + 4], y, n[i + 1], n[i + 3], n[i + 5]]); [x, y] = [n[i + 4], n[i + 5]]; }
    else for (let i = 0; i + 1 < n.length; i += 2) { const to = n[i + 1]; out.push([x, n[i], y, y + (to - y) / 3, y + ((to - y) * 2) / 3, to]); [x, y] = [n[i], to]; }
  }
  return out;
}

export function heightOn(at: readonly Piece[], px: number): number {
  const p = at.find((q) => px <= q[1]) ?? at[at.length - 1];
  if (!p) return NaN;
  const [x0, x1, y0, h0, h1, y1] = p;
  const t = Math.max(0, Math.min(1, (px - x0) / (x1 - x0 || 1)));
  const u = 1 - t;
  return u * u * u * y0 + 3 * u * u * t * h0 + 3 * u * t * t * h1 + t * t * t * y1;
}
