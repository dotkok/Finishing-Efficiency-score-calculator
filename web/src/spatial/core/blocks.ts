/**
 * An average, opened into what it is the average of. It begins as one slab
 * between two heights, `base` and `level`. The slab splits into blocks, each
 * as wide as its weight, and each goes to its own height: over the base in the
 * accent, under it in ink. A sheet stays where the slab ended, so what stands
 * over it is as much as what is missing under it.
 *
 * The lens is shifted, not turned: the front of the picture is never
 * foreshortened, so a height there is the value at every moment.
 *
 * The whole picture is a row of numbers, and `paintBlocks` draws any such row.
 * Going from one average to another is walking the numbers from one row to the
 * next (components/useFollow.ts), and there is no other movement in it.
 *
 * A plain 2D canvas is enough. Every face is flat, nothing passes through
 * anything but the two sheets, and those cut the blocks at known heights, so
 * drawing from the bottom up and from left to right hides what is behind.
 */

/** Sizes in CSS pixels. Heights are counted up from the foot of the picture. */
export interface Stage { w: number; h: number; /** Where the blocks begin and end. */ left: number; right: number; /** How far back they go. */ deep: number }
export interface Block {
  /** Its part of the slab, from and to. */
  slab: readonly [number, number];
  /** Its own place, from and to. No width: nothing is drawn, and its place is kept for the next row. */
  at: readonly [number, number];
  /** The height it goes to. */
  top: number;
  /** How many times it is counted: a thin line for each. */
  lines: number;
}

const FAR = 900;
/** Where the eye rests: over the right shoulder of the picture. */
const eyeOf = (s: Stage) => [s.w + 330, s.h + 430] as const;
/** Where a point lands on the canvas. `z` is towards the reader, so the back of a block is at -deep. */
export function seen(s: Stage, x: number, y: number, z = 0): [x: number, y: number] {
  const [ex, ey] = eyeOf(s);
  const q = FAR / (FAR - z);
  return [ex + (x - ex) * q, s.h - (ey + (y - ey) * q)];
}

/** Numbers a block takes in a row, after the base and the level. */
const EACH = 6;
export const HEAD = 2;
export const rowLength = (blocks: number) => HEAD + blocks * EACH;
export const rowOf = (base: number, level: number, blocks: readonly Block[]): number[] =>
  [base, level, ...blocks.flatMap((b) => [...b.slab, ...b.at, b.top, b.lines])];

/** The colours, ready for a canvas. */
export interface Inks { dim: string; dimSide: string; dimTop: string; lit: string; litSide: string; litTop: string; low: string; lowSide: string; lowTop: string; /** The one pointed at, over the base and under it. */ on: string; onSide: string; onTop: string; off: string; offSide: string; offTop: string; line: string; accent: string; mute: string }
export function inksOf(paper: string, ink: string, accent: string): Inks {
  // `a` of the ink laid on the paper, then `b` of the accent over that
  const on = (a: number, b: number) => `color-mix(in srgb, ${accent} ${b * 100}%, color-mix(in srgb, ${ink} ${a * 100}%, ${paper}))`;
  return {
    dim: on(0.02, 0.07), dimSide: on(0.05, 0.2), dimTop: on(0, 0.06),
    lit: on(0.02, 0.34), litSide: on(0.05, 0.56), litTop: on(0, 0.16),
    low: on(0.06, 0), lowSide: on(0.18, 0), lowTop: on(0.04, 0),
    on: on(0.02, 0.66), onSide: on(0.08, 0.84), onTop: on(0, 0.42), off: on(0.34, 0), offSide: on(0.5, 0), offTop: on(0.22, 0),
    line: ink, accent, mute: `color-mix(in srgb, ${ink} 62%, ${paper})`,
  };
}

/** How long it takes to open, in seconds. */
export const OPENS = 0.95;
const part = (from: number, to: number, t: number) => Math.max(0, Math.min(1, (t - from) / (to - from)));
const out = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The words wait until the blocks have their heights. */
export const wordsAt = (t: number) => { const x = part(0.42, 0.62, t); return x * x * (3 - 2 * x); };

type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'stroke' | 'clearRect' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'globalAlpha' | 'lineJoin' | 'lineCap'>;

/** The edge of a block as it is seen once open, all the way round: face, side and top. What stands to its right is in front of it. */
export function outline(s: Stage, base: number, { at: [x0, x1], top }: Block): [x: number, y: number][] {
  const back = -s.deep;
  const [lo, hi] = [Math.min(base, top), Math.max(base, top)];
  return [seen(s, x0, lo), seen(s, x1, lo), seen(s, x1, lo, back), seen(s, x1, hi, back), seen(s, x0, hi, back), seen(s, x0, hi)];
}

/** `v` begins with a row (rowOf) of `n` blocks. `t` is seconds since it began to open. `lit` is the block pointed at. */
export function paintBlocks(g: Pen, s: Stage, v: readonly number[], n: number, c: Inks, t: number, lit = -1) {
  const come = out(part(0, 0.7, t));
  const rest = eyeOf(s);
  const [ex, ey] = [rest[0] + 260 * (1 - come), rest[1] + 420 * (1 - come)];
  const [base, level] = v;
  // seen(), for one depth: this runs for every corner of every frame. The front, at 0, is where it is
  const from = (z: number) => { const q = FAR / (FAR - z); return { x: (x: number) => ex + (x - ex) * q, y: (y: number) => s.h - ey - (y - ey) * q }; };
  const y0 = (y: number) => s.h - y;
  const back = from(-s.deep);
  const four = (colour: string, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) => {
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.lineTo(dx, dy);
    g.closePath();
    g.fill();
  };
  const ink = (colour: string, width: number, alpha: number) => { g.strokeStyle = colour; g.lineWidth = width; g.globalAlpha = alpha; g.beginPath(); };
  const done = () => { g.stroke(); g.globalAlpha = 1; };
  g.clearRect(0, 0, s.w, s.h);
  g.lineJoin = 'round';

  const all: { x0: number; x1: number; up: boolean; lo: number; hi: number; lines: number; it: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const k = HEAD + i * EACH;
    // from the left, one just after another
    const wait = 0.12 + (0.14 * v[k + 2]) / s.right;
    const go = out(part(wait, wait + 0.48, t));
    const [x0, x1, y] = [mix(v[k], v[k + 2], go), mix(v[k + 1], v[k + 3], go), mix(level, v[k + 4], go)];
    if (x1 - x0 < 0.6) continue;
    const lo = Math.min(base, y);
    all.push({ x0, x1, up: y >= base, lo, hi: Math.max(base, y, lo + 0.6), lines: v[k + 5], it: i === lit });
  }

  /** The part of every block between two heights. */
  const layer = (under: number, over: number) => {
    for (const { x0, x1, up, lo, hi, lines, it } of all) {
      const [a, b] = [Math.max(lo, under), Math.min(hi, over)];
      if (b - a < 0.05) continue;
      // over the average is the darker part
      const more = up && a >= Math.max(level, base) - 0.01;
      const [front, side, lid] = it ? (up ? [c.on, c.onSide, c.onTop] : [c.off, c.offSide, c.offTop]) : more ? [c.lit, c.litSide, c.litTop] : up ? [c.dim, c.dimSide, c.dimTop] : [c.low, c.lowSide, c.lowTop];
      const top = b >= hi - 0.01;
      const [fa, fb, ba, bb, b0, b1] = [y0(a), y0(b), back.y(a), back.y(b), back.x(x0), back.x(x1)];
      four(front, x0, fa, x1, fa, x1, fb, x0, fb);
      four(side, x1, fa, b1, ba, b1, bb, x1, fb);
      if (top) four(lid, x0, fb, x1, fb, b1, bb, b0, bb);
      if (lines > 1.25) {
        g.lineCap = 'butt';
        ink(up ? c.accent : c.line, 1, more ? 0.6 : 0.28);
        for (let i = 1; i < lines - 0.25; i++) {
          const x = mix(x0, x1, i / lines);
          g.moveTo(x, fa); g.lineTo(x, fb);
          if (top) g.lineTo(back.x(x), bb);
        }
        done();
      }
      g.lineCap = 'round';
      ink(up ? c.accent : c.line, (up ? 1.6 : 1.3) + (it ? 0.9 : 0), up || it ? 1 : 0.85);
      g.moveTo(x0, fa); g.lineTo(x0, fb);
      g.moveTo(x1, fa); g.lineTo(x1, fb);
      g.moveTo(b1, ba); g.lineTo(b1, bb);
      if (a <= lo + 0.01) { g.moveTo(x0, fa); g.lineTo(x1, fa); g.lineTo(b1, ba); }
      if (top) { g.moveTo(x0, fb); g.lineTo(x1, fb); g.lineTo(b1, bb); g.lineTo(b0, bb); g.lineTo(x0, fb); }
      done();
    }
  };
  // a sheet stands a little proud of the blocks all round
  const [near, far] = [from(0.6), from(-s.deep - 6)];
  const [l, r] = [s.left - 7, s.right + 7];
  const sheets = [{ y: base, colour: c.mute, alpha: 0.1, width: 1 }, { y: level, colour: c.accent, alpha: 0.16, width: 1.8 }].sort((a, b) => a.y - b.y);
  const drawn = part(-0.1, 0.2, t);
  let under = -Infinity;
  for (const { y, colour, alpha, width } of sheets) {
    layer(under, y);
    under = y;
    g.globalAlpha = alpha * drawn;
    four(colour, near.x(r), near.y(y), near.x(l), near.y(y), far.x(l), far.y(y), far.x(r), far.y(y));
    ink(colour, width, 0.95 * drawn);
    g.moveTo(near.x(l), near.y(y)); g.lineTo(far.x(l), far.y(y)); g.lineTo(far.x(r), far.y(y));
    done();
  }
  layer(under, Infinity);
  // nothing stands in front of their front and right edges
  for (const { y, colour, width } of sheets) {
    ink(colour, width, 0.95 * drawn);
    g.moveTo(near.x(l), near.y(y)); g.lineTo(near.x(r), near.y(y)); g.lineTo(far.x(r), far.y(y));
    done();
  }
}
