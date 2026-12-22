/**
 * A pitch lying on the page, seen from the stand (Team.tsx draws it). Points
 * are the feed's: `along` 0-100 to the goal attacked, `across` 0-100 with the
 * left wing at 100, `up` in metres. Everything is worked out here and drawn as
 * plain lines, so they stay as fine as every other line on the page, words
 * stay flat and sharp, and nothing standing on it is made larger for being
 * near: a player's size says minutes, wherever they stand.
 */
export interface Look { /** How far it lies back, in degrees: 0 is seen from above. */ lie: number; /** Turned about its middle. */ turn: number }
export type Place = readonly [along: number, across: number];

/** How far away the eye is, in metres: near enough to be a pitch, far enough not to bend it. */
const EYE = 165;
const rad = (d: number) => (d * Math.PI) / 180;

export interface Ground {
  H: number;
  at: (along: number, across: number, up?: number) => [x: number, y: number];
  /** Where on the pitch a point of the drawing is (for a pitch that is not turned). */
  back: (x: number, y: number) => Place;
  /** How flat a circle lying on it looks: 1 from above. */
  flat: number;
}
/** `room`: what stands over the far line and hangs under the near one, in pixels. */
export function ground(w: number, tall: boolean, { lie, turn }: Look, room: { top: number; foot: number; side: number }): Ground {
  const [U, V] = tall ? [34, 52.5] : [52.5, 34];
  const [c, s, ct, st] = [Math.cos(rad(lie)), Math.sin(rad(lie)), Math.cos(rad(turn)), Math.sin(rad(turn))];
  const shrink = (away: number) => EYE / (EYE + away);
  // the near line is the widest thing there is, so it sets the scale
  const k = (w - 2 * room.side) / (2 * U * shrink(-V * s));
  const over = k * V * c * shrink(V * s);
  const cy = room.top + over;
  const H = Math.round(cy + k * V * c * shrink(-V * s) + room.foot);
  return {
    H, flat: c,
    at(along, across, up = 0) {
      const [a, b] = [((along - 50) / 100) * 105, ((across - 50) / 100) * 68];
      const [u, v] = tall ? [-b, a] : [a, b];
      const [x, y] = [u * ct - v * st, u * st + v * ct];
      const q = shrink(y * s - up * c);
      return [w / 2 + k * x * q, cy - k * (y * c + up * s) * q];
    },
    back(x, y) {
      const e = (cy - y) / k;
      const v = (e * EYE) / (EYE * c - e * s);
      const u = (x - w / 2) / (k * shrink(v * s));
      const [a, b] = tall ? [v, -u] : [u, v];
      return [(a / 105) * 100 + 50, (b / 68) * 100 + 50];
    },
  };
}

/** A box round its own point: how far it reaches each way. */
export interface Boxed { x: number; y: number; l: number; r: number; t: number; b: number }
/** Boxes that overlap are eased apart, each as little as it takes and the shorter way, and kept inside the drawing. */
export function part<T extends Boxed>(items: readonly T[], w: number, h: number, gap = 3, rounds = 240): T[] {
  const d = items.map((q) => ({ ...q }));
  const inside = (q: T) => { q.x = Math.max(q.l, Math.min(w - q.r, q.x)); q.y = Math.max(q.t, Math.min(h - q.b, q.y)); };
  d.forEach(inside);
  for (let k = 0; k < rounds; k++) {
    let moved = false;
    for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
      const [a, b] = [d[i], d[j]];
      const ox = Math.min(a.x + a.r, b.x + b.r) - Math.max(a.x - a.l, b.x - b.l) + gap;
      const oy = Math.min(a.y + a.b, b.y + b.b) - Math.max(a.y - a.t, b.y - b.t) + gap;
      if (ox <= 0.01 || oy <= 0.01) continue;
      const flat = ox < oy;
      const push = ((flat ? ox : oy) / 2) * ((flat ? b.x >= a.x : b.y >= a.y) ? 1 : -1);
      if (flat) { a.x -= push; b.x += push; } else { a.y -= push; b.y += push; }
      inside(a); inside(b);
      moved = true;
    }
    if (!moved) break;
  }
  return d;
}

// ── its lines ───────────────────────────────────────────────────────────

type At = Ground['at'];
const p1 = ([x, y]: [number, number]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const run = (at: At, pts: readonly Place[], shut = false) => `M${pts.map((p) => p1(at(p[0], p[1]))).join('L')}${shut ? 'Z' : ''}`;
const m = (metres: number, long: boolean) => (metres / (long ? 105 : 68)) * 100;
const ring = (at: At, along: number, r: number, from: number, to: number) =>
  run(at, Array.from({ length: 41 }, (_, i): Place => { const t = rad(from + ((to - from) * i) / 40); return [along + m(r * Math.cos(t), true), 50 + m(r * Math.sin(t), false)]; }));
const box = (at: At, deep: number, wide: number, far: boolean) => {
  const [a, b, d] = [50 - m(wide / 2, false), 50 + m(wide / 2, false), m(deep, true)];
  return run(at, far ? [[100, a], [100 - d, a], [100 - d, b], [100, b]] : [[0, a], [d, a], [d, b], [0, b]]);
};
/** Every line on it. The arcs outside the boxes are theirs too, which the flat pitches of the app leave out. */
export const lines = (at: At) => [
  run(at, [[0, 0], [100, 0], [100, 100], [0, 100]], true), run(at, [[50, 0], [50, 100]]), ring(at, 50, 9.15, 0, 360),
  ...[false, true].flatMap((far) => [box(at, 16.5, 40.3, far), box(at, 5.5, 18.3, far)]),
  ring(at, m(11, true), 9.15, -53, 53), ring(at, 100 - m(11, true), 9.15, 127, 233),
].join('');
/** Every other strip of the grass, as it is mown. */
export const strips = (at: At, n = 10) => Array.from({ length: n / 2 }, (_, i) => { const [a, b] = [(200 * i) / n, (200 * i + 100) / n]; return run(at, [[a, 0], [b, 0], [b, 100], [a, 100]], true); }).join('');
export const face = (at: At) => run(at, [[0, 0], [100, 0], [100, 100], [0, 100]], true);
/** The two goals, standing: posts and bar, and the net behind them. */
export function goal(at: At, far: boolean) {
  const [x, back] = far ? [100, 100 + m(2, true)] : [0, -m(2, true)];
  const [a, b] = [50 - m(3.66, false), 50 + m(3.66, false)];
  const q = (al: number, ac: number, up: number) => p1(at(al, ac, up));
  return { frame: `M${q(x, a, 0)}L${q(x, a, 2.44)}L${q(x, b, 2.44)}L${q(x, b, 0)}`, net: `M${q(x, a, 2.44)}L${q(back, a, 0)}L${q(back, b, 0)}L${q(x, b, 2.44)}M${q(x, a, 0)}L${q(back, a, 0)}M${q(x, b, 0)}L${q(back, b, 0)}` };
}
/** How thick the sheet it is drawn on is: its near edge, and whichever side is turned to us. */
export const edge = (at: At, tall: boolean, thick: number) => {
  const low = (a: number, c: number): string => { const [x, y] = at(a, c); return `${x.toFixed(1)} ${(y + thick).toFixed(1)}`; };
  const [p, q]: Place[] = tall ? [[0, 100], [0, 0]] : [[0, 0], [100, 0]];
  return `M${p1(at(...p))}L${p1(at(...q))}L${low(...q)}L${low(...p)}Z`;
};
