/**
 * The sums behind a heatmap (charts/Heat.tsx draws it). Each point is spread
 * into a soft round hill in metres, the hills are added up, and the total is
 * measured against its own highest spot: 1 is the hottest place on this map,
 * so a map says where, never how many. No drawing and no page in here, so
 * web/tests/heat.test.ts can check it alone.
 */

/** A point on a pitch in metres: `x` along it, `y` across it, `w` how much it counts. */
export interface Spot { x: number; y: number; w: number }

/** The part of the pitch a map covers, in metres, and how finely it is worked out. */
export interface Plan { x0: number; x1: number; y0: number; y1: number; cols: number; rows: number }

export const PITCH = { long: 105, wide: 68 };

/** A grid about 1.2 m to a cell: fine enough for smooth rings, small enough to redraw many times a second. */
export const planOf = (x0: number, x1: number, y0: number, y1: number, cell = 1.2): Plan =>
  ({ x0, x1, y0, y1, cols: Math.round((x1 - x0) / cell) + 1, rows: Math.round((y1 - y0) / cell) + 1 });

/**
 * How far each point spreads, in metres: the fewer there are, the less is known
 * and the blurrier the map (the n^-0.2 every textbook starts from).
 */
export const spreadOf = (n: number, base: number, min: number, max: number) => Math.max(min, Math.min(max, base * Math.max(1, n) ** -0.2));

/** Each point's hill on the grid, once: what is summed, whatever share of it has arrived. */
export function hills(spots: readonly Spot[], p: Plan, spread: number): { gx: Float32Array; gy: Float32Array; w: number }[] {
  const at = (n: number, a: number, b: number, c: number) => {
    const g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = Math.exp(-(((a + ((b - a) * i) / (n - 1) - c) / spread) ** 2) / 2);
    return g;
  };
  return spots.map((s) => ({ gx: at(p.cols, p.x0, p.x1, s.x), gy: at(p.rows, p.y0, p.y1, s.y), w: s.w }));
}

/** The hills added up into `into`; `share(i)` is how much of point i has arrived (0 to 1). */
export function pile(hs: ReturnType<typeof hills>, p: Plan, into: Float32Array, share?: (i: number) => number): Float32Array {
  into.fill(0);
  hs.forEach((h, i) => {
    const k = h.w * (share ? share(i) : 1);
    if (k <= 0) return;
    for (let r = 0; r < p.rows; r++) {
      const v = k * h.gy[r];
      if (v < 1e-6) continue;
      const o = r * p.cols;
      for (let c = 0; c < p.cols; c++) into[o + c] += v * h.gx[c];
    }
  });
  return into;
}

/** The highest spot on the grid, in metres. */
export function peakOf(f: Float32Array, p: Plan): { x: number; y: number; v: number } {
  let at = 0;
  for (let i = 1; i < f.length; i++) if (f[i] > f[at]) at = i;
  const c = at % p.cols;
  const r = (at - c) / p.cols;
  return { x: p.x0 + ((p.x1 - p.x0) * c) / (p.cols - 1), y: p.y0 + ((p.y1 - p.y0) * r) / (p.rows - 1), v: f[at] };
}

/**
 * The height, as a share of `top`, inside which half of everything lies: the
 * map's firmer line. One sort of the grid, only when the numbers change.
 */
export function halfway(f: Float32Array, top: number): number {
  let total = 0;
  for (let i = 0; i < f.length; i++) total += f[i];
  if (!total) return 0;
  const sorted = Float32Array.from(f).sort();
  let sum = 0;
  for (let i = sorted.length - 1; i >= 0; i--) {
    sum += sorted[i];
    if (sum >= total / 2) return sorted[i] / top;
  }
  return 0;
}

/** Which of the first `upto` points lie within `reach` metres of a place, nearest first: what the lens sees there. */
export function within(spots: readonly Spot[], at: { x: number; y: number }, reach: number, upto = spots.length): number[] {
  const off = (i: number) => Math.hypot(spots[i].x - at.x, spots[i].y - at.y);
  const found: number[] = [];
  for (let i = 0; i < Math.min(upto, spots.length); i++) if (off(i) <= reach) found.push(i);
  return found.sort((a, b) => off(a) - off(b));
}

// ── the sentence under the map ───────────────────────────────────────────

/** Along the pitch, as a share of it; x 0 is their own goal. */
const third = (x: number) => (x < PITCH.long / 3 ? 'in their own third' : x < (2 * PITCH.long) / 3 ? 'in the middle third' : 'in the attacking third');
/** Across it, attacking to the right: y 0 is the attacker's right touchline, 68 the left. */
export const sideOf = (y: number) => (y > PITCH.wide * 0.64 ? 'left' : y < PITCH.wide * 0.36 ? 'right' : 'middle');
const sideText = (y: number) => ({ left: 'on the left', right: 'on the right', middle: 'through the middle' })[sideOf(y)];

/** "Hottest on the right, in the attacking third, 74 m up the pitch." */
export const playedAt = (pk: { x: number; y: number }) => `Hottest ${sideText(pk.y)}, ${third(pk.x)}, ${Math.round(pk.x)} m up the pitch.`;

/** Is a spot in their box? (16.5 m deep, 40.3 m wide.) */
export const inBox = (s: Pick<Spot, 'x' | 'y'>) => s.x >= PITCH.long - 16.5 && Math.abs(s.y - PITCH.wide / 2) <= 20.15;
/** "Hottest 9 m out, left of the goal. 84% of their expected goals came from inside the box." */
export function chancesAt(pk: { x: number; y: number }, spots: readonly Spot[]): string {
  const off = pk.y - PITCH.wide / 2;
  const out = Math.hypot(PITCH.long - pk.x, off);
  const where = Math.abs(off) < 2.5 ? 'straight in front of goal' : `${off > 0 ? 'left' : 'right'} of centre`;
  const all = spots.reduce((t, s) => t + s.w, 0);
  const box = spots.filter(inBox).reduce((t, s) => t + s.w, 0);
  const share = all > 0 ? Math.round((100 * box) / all) : 0;
  return `Hottest ${Math.round(out)} m out, ${where}. ${share === 100 ? 'All' : `${share}%`} of the expected goals came from inside the box.`;
}
