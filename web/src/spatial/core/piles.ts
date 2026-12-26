/**
 * A crowd that stands up off the page. Lying down it is rows of dots, each
 * person at their own value. Standing, the dots of a row gather into piles of
 * blocks on a shelf, one pile for each step of the value, with a top and a side.
 *
 * It is drawn square to the page: the front of every pile is flat, so left to
 * right is the value and up is how many people, at every moment. Only the backs
 * are shifted, up and to the right. No camera, no turning, no library.
 *
 * A mark stands in each row at one person's value. Whoever that person is level
 * with or past is in the accent, up to the very block; the rest are grey. Those
 * left out of a selection go to the top of their pile, and fade.
 *
 * Everything here is worked out from numbers handed in, so a picture halfway
 * between two states is only those numbers halfway (components/Piles.tsx).
 */

/** How a width is cut into piles of whole pixels. */
export interface Fit { /** How much of the value one pile covers. */ step: number; col: number; left: number; /** How many piles. */ n: number }
/** A pile for each tenth, fifth or quarter of a point on a scale of 0 to 10: whichever fills the width best with piles at least four pixels wide. */
export function fit(from: number, to: number, ratio = 1): Fit {
  let best: Fit = { step: 0.25, col: 0, left: from, n: 41 };
  for (const step of [0.1, 0.2, 0.25]) {
    const n = Math.round(10 / step) + 1;
    const col = Math.floor(((to - from) / n) * ratio) / ratio;
    if ((col >= 4 || step === 0.25) && col * n > best.col * best.n + 6) best = { step, col, left: from, n };
  }
  return best;
}
/** Where a value is, left to right. */
export const along = (f: Fit, v: number) => f.left + (v / f.step + 0.5) * f.col;
/** Which pile a value belongs to. */
export const pileOf = (f: Fit, v: number) => Math.max(0, Math.min(f.n - 1, Math.round(v / f.step)));

/** One person in one row. `x` and `dy` are where their dot lies when it lies down, `dy` from the middle of the row. */
export interface One { id: number; v: number; out: boolean; x: number; dy: number }
export interface Row { piles: One[][]; /** The tallest of them. */ most: number }
export function pileUp(f: Fit, rows: readonly (readonly One[])[]): Row[] {
  return rows.map((row) => {
    const piles: One[][] = Array.from({ length: f.n }, () => []);
    for (const p of row) piles[pileOf(f, p.v)].push(p);
    // from the shelf up: whoever is in, by value, and then whoever is out
    for (const p of piles) p.sort((a, b) => Number(a.out) - Number(b.out) || a.v - b.v);
    return { piles, most: Math.max(1, ...piles.map((p) => p.length)) };
  });
}

/** A row's place: its top, and how high it is. */
export interface Shelf { top: number; h: number }
export interface Stage { w: number; h: number; fit: Fit; /** How high a row is while none is open. */ rest: number; /** An open row is this many times as high. */ wide: number }
/** What its people stand on. */
export const foot = (s: Shelf) => s.top + s.h - Math.min(9, s.h * 0.16);
/** Where the mark's post ends. */
export const postTop = (s: Shelf) => foot(s) - s.h * 0.7;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const soft = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
/** How far open a row is, by its height. */
export const openness = (g: Stage, s: Shelf) => clamp((s.h / g.rest - 1) / (g.wide - 1));
/** How far it has stepped back while another is open. */
const aside = (g: Stage, s: Shelf, rows: number) => clamp((1 - s.h / g.rest) / (1 - (rows - g.wide) / (rows - 1)));
/** How high one person stands: the same in every row, and more in the open one, which is measured by its own tallest pile. */
export const rise = (g: Stage, s: Shelf, row: Row, most: number) => ((foot(s) - s.top) * 0.88) / (most + (row.most - most) * openness(g, s));

/** Where one person is: the middle of their block, from the left and from the top. */
export const blockOf = (g: Stage, s: Shelf, row: Row, most: number, pile: number, n: number): [x: number, y: number] => [g.fit.left + (pile + 0.5) * g.fit.col, foot(s) - (n + 0.5) * rise(g, s, row, most)];
/** Who is at a place in a row: which pile, and how many up. The whole height of the row counts, since a block can be a pixel high; sideways, up to three piles and a half away. */
export function blockAt(g: Stage, s: Shelf, row: Row, most: number, x: number, y: number): [pile: number, n: number] | null {
  const { fit: f } = g;
  const u = rise(g, s, row, most);
  const up = (foot(s) - y) / u;
  let best = 3.5;
  let at: [number, number] | null = null;
  row.piles.forEach((pile, k) => {
    if (!pile.length) return;
    const far = Math.abs(f.left + (k + 0.5) * f.col - x) / f.col + (Math.max(0, up - pile.length) * u) / f.col;
    // straight over a pile is that pile, however low it is
    const d = Math.min(far, Math.abs(f.left + (k + 0.5) * f.col - x) <= f.col / 2 ? 3.4 : Infinity);
    if (d < best) {
      best = d;
      at = [k, Math.max(0, Math.min(pile.length - 1, Math.floor(up)))];
    }
  });
  return at;
}

export type RGB = readonly [number, number, number];
export interface Inks { /** What the page is made of here. */ paper: RGB; ink: RGB; accent: RGB }
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgb(${c.map(Math.round).join(' ')}${a < 1 ? ` / ${a}` : ''})`;

/** One person's mark in every row: where it is, how much it is there (0 to 1), and how fast it is going, in points a second. */
export interface Mark { at: number; on: number; speed: number }
export interface Now { /** 0 lying down, 1 standing. */ up: number; shelves: readonly Shelf[]; /** By row. The first person's colour the crowd; a second's only stand in it. */ first: readonly Mark[]; second: readonly Mark[] }

type Pen = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'fill' | 'rect' | 'clearRect' | 'fillRect' | 'fillStyle' | 'globalAlpha'>;

/** `ratio`: device pixels to one of ours, for lines that must stay thin. */
export function paintPiles(g: Pen, stage: Stage, rows: readonly Row[], now: Now, inks: Inks, ratio = 1) {
  const { fit: f, w, h: high } = stage;
  const { up } = now;
  const { paper: P, ink: I, accent: A } = inks;
  const sum = (c: RGB) => c[0] + c[1] + c[2];
  const dark = sum(P) < sum(I);
  const lit: RGB = dark ? mix(I, [255, 255, 255], 0.4) : [255, 255, 255];
  const deep: RGB = dark ? [0, 0, 0] : I;
  const px = 1 / ratio;
  const dx = Math.round(Math.max(6, Math.min(9, f.col * 1.3)) * ratio) / ratio;
  const dy = Math.round(dx * 0.7 * ratio) / ratio;
  const [L, R] = [f.left, f.left + f.n * f.col];
  const most = mostOf(rows);
  const four = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, ex: number, ey: number) => {
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.lineTo(ex, ey); g.fill();
  };
  g.clearRect(0, 0, w, high);

  rows.forEach((row, r) => {
    const s = now.shelves[r];
    const m = now.first[r];
    const y = foot(s);
    const u = rise(stage, s, row, most);
    const back = 1 - 0.62 * aside(stage, s, rows.length);
    if (up > 0.004) {
      // the shelf
      const here = soft(up * 1.6);
      const e = 6;
      g.globalAlpha = here * back;
      g.fillStyle = css(mix(P, I, dark ? 0.13 : 0.075));
      four(L - e, y, R + e, y, R + e + dx, y - dy, L - e + dx, y - dy);
      g.fillStyle = css(mix(P, I, dark ? 0.24 : 0.2));
      g.fillRect(L - e, y, R - L + 2 * e, 3);
      g.fillStyle = css(mix(P, I, dark ? 0.18 : 0.28));
      four(R + e, y, R + e + dx, y - dy, R + e + dx, y - dy + 3, R + e, y + 3);

      // how high each pile is by now: they rise from the left, and lift a little as the mark goes by
      const going = Math.min(1, m.speed / 14) * up;
      const hs: number[] = [];
      const lifts: number[] = [];
      row.piles.forEach((pile, k) => {
        const v = k * f.step;
        hs[k] = pile.length * u * soft((up * 1.5 - (v / 10) * 0.42 - 0.04) / 1.02);
        lifts[k] = pile.length ? going * 4 * Math.exp(-(((v - m.at) / 0.7) ** 2)) : 0;
      });
      // their shadow, on the page behind
      g.globalAlpha = (dark ? 0.55 : 0.13) * here * back;
      g.fillStyle = css(deep);
      g.beginPath();
      hs.forEach((h, k) => { if (h > 0.3) g.rect(L + k * f.col + dx + 4, y - dy - h + 3, f.col + px, h - 3); });
      g.fill();
      g.globalAlpha = back;

      const grey = mix(P, I, dark ? 0.27 : 0.2);
      const won = mix(grey, mix(P, A, dark ? 0.8 : 0.86), m.on);
      const gone = mix(P, I, dark ? 0.09 : 0.06);
      const [shade, shine] = [dark ? 0.52 : 0.32, dark ? 0.34 : 0.55];
      // front, side, top and joint: for those the mark is past, those ahead of it, and those left out
      const bases = [won, grey, gone];
      const coats = bases.map((c, n) => [css(c), css(mix(c, deep, n === 2 ? shade * 0.4 : shade)), css(mix(c, lit, n === 2 ? shine * 0.3 : shine)), css(mix(c, deep, dark ? 0.5 : 0.3), n === 2 ? 0.25 : 0.75)]);
      const cuts: [number, number, number, number][] = [];
      row.piles.forEach((pile, k) => {
        const h = hs[k];
        if (h < 0.3) return;
        const v = k * f.step;
        const [x, x1] = [L + k * f.col, L + (k + 1) * f.col];
        const t = y - lifts[k];
        const next = (hs[k + 1] ?? 0) - 0.5;
        const n = pile.length;
        const inside = pile[n - 1].out ? pile.findIndex((p) => p.out) : n;
        // only the pile the mark stands in is part one, part the other
        const past = Math.abs(v - m.at) <= f.step ? pile.reduce((c, p) => c + Number(!p.out && p.v <= m.at + 1e-6), 0) : v < m.at ? inside : 0;
        const cut: [number, number, number, number] = [0, (h * past) / n, (h * inside) / n, h];
        cuts[k] = cut;
        const near = going * Math.exp(-(((v - m.at) / 0.5) ** 2));
        for (let c = 0; c < 3; c++) {
          const [lo, hi] = [cut[c], cut[c + 1]];
          if (hi - lo < 0.2) continue;
          const seen = Math.max(lo, next);
          if (hi > seen) {
            g.fillStyle = coats[c][1];
            four(x1, t - hi, x1 + dx, t - hi - dy, x1 + dx, t - seen - dy, x1, t - seen);
          }
          if (hi > h - 0.3) {
            g.fillStyle = near > 0.02 && c < 2 ? css(mix(bases[c], lit, shine + 0.25 * near)) : coats[c][2];
            four(x, t - hi, x1, t - hi, x1 + dx, t - hi - dy, x + dx, t - hi - dy);
          }
          g.fillStyle = coats[c][0];
          g.fillRect(x, t - hi, f.col, hi - lo);
        }
      });
      // the joints: a line for every ten people, or for each of them once there is room. Neighbours of a kind share one line
      const gap = (u > 2.4 ? 1 : 10) * u;
      const thin = px * (ratio > 1 ? 1.5 : 1);
      for (let c = 0; c < 3; c++) {
        g.fillStyle = coats[c][3];
        for (let q = gap; q < row.most * u; q += gap) {
          let from = -1;
          for (let k = 0; k <= f.n; k++) {
            const cut = cuts[k];
            const has = !!cut && q > cut[c] && q <= cut[c + 1] && q < cut[3] - 0.8;
            if (from >= 0 && (!has || Math.abs(lifts[k] - lifts[from]) > 0.05)) {
              g.fillRect(L + from * f.col, y - lifts[from] - q, (k - from) * f.col, thin);
              from = -1;
            }
            if (has && from < 0) from = k;
          }
        }
        cuts.forEach((cut, k) => { if (cut[c + 1] - cut[c] > 0.3) g.fillRect(L + k * f.col, y - lifts[k] - cut[c + 1], px, cut[c + 1] - cut[c]); });
      }
      g.globalAlpha = 1;
    }
    // the posts. The line from one to the next is the page's own, and lies over this
    const standing = soft(up * 1.6 - 0.3);
    if (standing > 0.01) for (const [q, wide] of [[now.second[r], 2], [m, 3]] as const) {
      if (!q || q.on < 0.01) continue;
      const x = along(f, q.at);
      const mid = s.top + s.h / 2;
      const top = mid + (postTop(s) - mid) * up;
      g.globalAlpha = standing * q.on * back;
      g.fillStyle = css(deep, dark ? 0.6 : 0.2);
      g.fillRect(x + 2, top + 4, wide + 1, y - top - 4);
      g.fillStyle = css(mix(I, P, dark ? 0.45 : 0.35));
      four(x + wide / 2, top, x + wide / 2 + 2, top - 1.5, x + wide / 2 + 2, y - 1.5, x + wide / 2, y);
      g.fillStyle = css(I);
      g.fillRect(x - wide / 2, top, wide, y - top + 1);
      g.globalAlpha = 1;
    }
  });
}

/** The dots on their way into the piles, or out of them. `rad` is theirs when they lie down. */
export function paintFlight(g: Pen, stage: Stage, rows: readonly Row[], now: Now, inks: Inks, rad: number) {
  const { fit: f } = stage;
  const { up } = now;
  if (up >= 0.72) return;
  const most = mostOf(rows);
  const span = f.n * f.col;
  const seen = 1 - soft((up - 0.3) / 0.4);
  g.fillStyle = css(inks.ink);
  for (const out of [true, false]) {
    g.globalAlpha = seen * (out ? 0.1 : 0.5);
    rows.forEach((row, r) => {
      const s = now.shelves[r];
      const [y, u, mid] = [foot(s), rise(stage, s, row, most), s.top + s.h / 2];
      row.piles.forEach((pile, k) => pile.forEach((p, n) => {
        if (p.out !== out) return;
        const t = soft((up * 1.9 - ((p.x - f.left) / span) * 0.42) / 0.95);
        g.fillRect(p.x + (f.left + (k + 0.5) * f.col - p.x) * t - rad, mid + p.dy + (y - (n + 0.5) * u - mid - p.dy) * t - rad, rad * 2, rad * 2);
      }));
    });
  }
  g.globalAlpha = 1;
}
/** The tallest pile there is: every row is measured by it, so that a pile twice as high is twice as many people, whichever row it is in. */
export const mostOf = (rows: readonly Row[]) => Math.max(1, ...rows.map((r) => r.most));
