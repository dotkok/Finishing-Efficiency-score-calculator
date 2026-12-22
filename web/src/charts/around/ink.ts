/**
 * Strokes after the site's own glyph sheet (references/glyph-sheet.png, in the
 * portfolio): lines that swell and taper as if from a nib, and stars with
 * hollow sides and sharp points. Points in, path data out.
 */
export type XY = readonly [number, number];
const n = (v: number) => v.toFixed(1);
export const line = (pts: readonly XY[]) => `M${pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`;

const on = (a: XY, b: XY, c: XY, d: XY, t: number): XY => {
  const [p, q, r, s] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
  return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]];
};
/** A curve drawn with a nib: `from` wide where it begins, `to` where it ends, and only as much of it as has been drawn yet. */
export function stroke(a: XY, b: XY, c: XY, d: XY, from: number, to: number, drawn = 1): string {
  if (drawn <= 0.01) return '';
  const N = 22;
  const mid = Array.from({ length: N + 1 }, (_, i) => on(a, b, c, d, (i / N) * drawn));
  const [l, r]: [XY[], XY[]] = [[], []];
  mid.forEach((p, i) => {
    const [q, s] = [mid[Math.max(0, i - 1)], mid[Math.min(N, i + 1)]];
    const [dx, dy] = [s[0] - q[0], s[1] - q[1]];
    const far = Math.hypot(dx, dy) || 1;
    const u = i / N;
    // it thins quickly at first and slowly after, and ends in a point while it is still being drawn
    const wide = ((to + (from - to) * (1 - u * drawn) ** 1.7) / 2) * (drawn < 1 ? Math.min(1, (1 - u) * 6) : 1);
    l.push([p[0] - (dy / far) * wide, p[1] + (dx / far) * wide]);
    r.push([p[0] + (dy / far) * wide, p[1] - (dx / far) * wide]);
  });
  return `${line([...l, ...r.reverse()])}Z`;
}
/** A star with hollow sides: from tip to tip, each side drawn in towards the middle. `hollow` is how far out the sides bottom, `x` across and `y` down. */
export function star(tips: readonly XY[], hollow: XY, deep = 0.2): string {
  const vale = (a: XY, b: XY): XY => {
    // halfway round between the two, as they stand on a circle
    const [p, q] = [a, b].map(([x, y]) => { const r = Math.hypot(x / hollow[0], y / hollow[1]) || 1; return [x / hollow[0] / r, y / hollow[1] / r] as const; });
    let [x, y] = [p[0] + q[0], p[1] + q[1]];
    // two that stand opposite each other: a quarter turn from the first
    if (Math.hypot(x, y) < 0.05) [x, y] = [-p[1], p[0]];
    const r = Math.hypot(x, y);
    // the wide way round, where the two are more than half a turn apart
    const s = p[0] * q[1] - p[1] * q[0] < 0 ? -1 : 1;
    return [(s * x * hollow[0]) / r, (s * y * hollow[1]) / r];
  };
  return `M${n(tips[0][0])} ${n(tips[0][1])}${tips.map((a, i) => {
    const b = tips[(i + 1) % tips.length];
    const v = vale(a, b);
    const c = (t: XY) => `${n(v[0] + (t[0] - v[0]) * deep)} ${n(v[1] + (t[1] - v[1]) * deep)}`;
    return `C${c(a)} ${c(b)} ${n(b[0])} ${n(b[1])}`;
  }).join('')}Z`;
}
/** The four-pointed star of the sheet, `r` from its middle to a tip. */
export const spark = (r: number) => star([[0, -r], [r, 0], [0, r], [-r, 0]], [r * 0.3, r * 0.3], 0.3);
