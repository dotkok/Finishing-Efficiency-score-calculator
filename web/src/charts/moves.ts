/**
 * A goal's move, turned into something that can be drawn (2026-12-15).
 * ====================================================================
 * Pure geometry, no React: what the ball did between touches, where each
 * touch sits on screen once close ones are spread apart, and where the names
 * fit. charts/MovePitch.tsx draws it.
 *
 * What the feed says, and what it does not (checked on 1,789 goals):
 * - A carry's recorded END is not where the carry ended. It is the end of the
 *   pass that came after it, in every case that has one. So a carry is drawn
 *   to where the same player touched the ball next, which is also how long it
 *   really was. (Until 2026-12-15 the map ran the ball to the wrong spot and
 *   back again.)
 * - Runs with the ball under about 15 m are not recorded: the shortest
 *   carries on record are 14 m, and no gap between a pass and the next touch
 *   is longer. Those gaps are drawn as a thin dashed line and called what
 *   they are, not a carry.
 * - A tackle, an interception, a block or a loose touch has no record of how
 *   the ball reached the next player: the same thin line.
 * - Where a shot crossed the line is not published. A goal runs to the middle
 *   of the goal; a saved shot stops short of it, one off the post stops at the
 *   post, and a missed one goes just wide, on whichever side leaves its mark
 *   in the clear.
 */
import type { Touch } from '../out.ts';

export interface Pt { x: number; y: number }

/** How the ball travelled. Each has a line of its own, so none of them needs its colour. */
export type Way = 'pass' | 'cross' | 'throw' | 'clear' | 'carry' | 'shot' | 'gap';
/** What the line ends in. */
export type End = 'arrow' | 'goal' | 'save' | 'miss' | 'post' | 'none';
/** The shape a touch is drawn in: round, unless the ball was won. */
export type Shape = 'round' | 'tackle' | 'interception' | 'block' | 'touch';

/** One stretch of the ball's way, in the feed's own coordinates (0 to 100 each way). */
export interface Leg {
  /** The touch it leaves from. */
  k: number;
  way: Way; end: End; a: Pt; b: Pt;
  /** The touch it arrives at, if it arrives at one. */
  to: number | null;
  /** When it happens inside its touch, 0 to 1. */
  f0: number; f1: number;
}

const GOAL: Pt = { x: 100, y: 50 };
export const metres = (a: Pt, b: Pt) => Math.hypot((b.x - a.x) * 1.05, (b.y - a.y) * 0.68);
export const spotOf = (t: Touch): Pt => ({ x: t[2], y: t[3] });
const SHOTS: Record<string, End> = { goal: 'goal', save: 'save', 'penalty-save': 'save', miss: 'miss', post: 'post' };
const WAYS: Record<string, Way> = { pass: 'pass', cross: 'cross', 'throw-in': 'throw', clearance: 'clear', 'free-kick': 'pass' };
/** Nearer than this, a pass and the touch that met it are the same place. */
const MET = 2;

export const shapeOf = (t: Touch): Shape => (
  t[4] === 'tackle' ? 'tackle' : t[4] === 'interception' ? 'interception' : t[4] === 'block' ? 'block' : t[4] === 'ball-touch' ? 'touch' : 'round');

export function legsOf(e: readonly Touch[]): Leg[] {
  const out: Leg[] = [];
  const put = (k: number, legs: Omit<Leg, 'k' | 'f0' | 'f1'>[]) => {
    // the ball spends its time where it was seen to go; a gap passes quicker
    const w = legs.map((l) => Math.max(2, metres(l.a, l.b)) * (l.way === 'gap' ? 0.6 : 1));
    const sum = w.reduce((p, q) => p + q, 0);
    let f = 0;
    legs.forEach((l, i) => {
      const f1 = i === legs.length - 1 ? 1 : f + Math.max(0.15, Math.min(0.85, w[i] / sum));
      out.push({ ...l, k, f0: f, f1 });
      f = f1;
    });
  };
  e.forEach((t, k) => {
    const a = spotOf(t);
    const next = e[k + 1];
    const b = next ? spotOf(next) : null;
    const shot = SHOTS[t[4]];
    if (shot === 'goal') {
      put(k, [{ way: 'shot', end: 'goal', a, b: GOAL, to: null }]);
      return;
    }
    if (shot) {
      const at = { x: a.x + (GOAL.x - a.x) * 0.62, y: a.y + (GOAL.y - a.y) * 0.62 };
      put(k, [{ way: 'shot', end: shot, a, b: at, to: null }, ...(b ? [{ way: 'gap' as const, end: 'none' as const, a: at, b, to: k + 1 }] : [])]);
      return;
    }
    if (t[4] === 'ball-movement') {
      if (b) put(k, [{ way: 'carry', end: 'arrow', a, b, to: k + 1 }]);
      return;
    }
    const way = WAYS[t[4]];
    if (way && t[5] !== undefined && t[6] !== undefined) {
      const z = { x: t[5], y: t[6] };
      if (b && metres(z, b) < MET) put(k, [{ way, end: 'arrow', a, b, to: k + 1 }]);
      else put(k, [{ way, end: 'arrow', a, b: z, to: null }, ...(b ? [{ way: 'gap' as const, end: 'none' as const, a: z, b, to: k + 1 }] : [])]);
      return;
    }
    if (b) put(k, [{ way: 'gap', end: 'none', a, b, to: k + 1 }]);
  });
  return out;
}

// ── in words ────────────────────────────────────────────────────────────

export const WORD: Record<string, string> = {
  pass: 'Pass', cross: 'Cross', 'ball-movement': 'Carry', 'ball-touch': 'Touch', tackle: 'Tackle', save: 'Shot, saved', miss: 'Shot, missed', 'throw-in': 'Throw-in',
  interception: 'Interception', clearance: 'Clearance', post: 'Shot, off the post', goal: 'Goal', block: 'Block', 'free-kick': 'Free kick', 'penalty-save': 'Penalty, saved',
};
/** One touch in words: what it was, how far it went, and whether that was nearer the goal. */
export function read(e: readonly Touch[], k: number): string {
  const t = e[k];
  const w = WORD[t[4]] ?? 'Touch';
  const a = spotOf(t);
  if (SHOTS[t[4]]) return `${w}, from ${Math.max(1, Math.round(metres(a, GOAL)))} m`;
  const leg = legsOf(e).find((l) => l.k === k && l.way !== 'gap');
  if (!leg) return w;
  const d = metres(a, leg.b);
  const on = metres(a, GOAL) - metres(leg.b, GOAL);
  return `${w}, ${Math.round(d)} m${Math.abs(on) >= 3 ? `, ${Math.round(Math.abs(on))} m ${on > 0 ? 'nearer goal' : 'further back'}` : ''}`;
}

// ── on screen ───────────────────────────────────────────────────────────

/** Where the pitch sits in a drawing w by h: s pixels a metre, its corner at ox, oy. */
export interface Frame { w: number; h: number; s: number; ox: number; oy: number; close: boolean }
export const place = (f: Frame, p: Pt): Pt => ({ x: p.x * 1.05 * f.s + f.ox, y: (100 - p.y) * 0.68 * f.s + f.oy });

/** The whole pitch, with room behind the goal for the net. */
export function wholeFrame(w: number): Frame {
  const right = w < 520 ? 12 : 22;
  const s = (w - 3 - right) / 105;
  return { w, h: Math.round(68 * s + 8), s, ox: 3, oy: 4, close: false };
}
/** Only the part of the pitch the move used, as large as it will go; null when that is most of it anyway. */
export function closeFrame(w: number, e: readonly Touch[]): Frame | null {
  const whole = wholeFrame(w);
  const pts = [GOAL, { x: 100, y: 56 }, { x: 100, y: 44 }, ...legsOf(e).flatMap((l) => [l.a, l.b])];
  const X = pts.map((p) => p.x * 1.05);
  const Y = pts.map((p) => (100 - p.y) * 0.68);
  const [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
  const pad = { l: w < 520 ? 22 : 40, r: w < 520 ? 22 : 40, t: 34, b: 30 };
  const h = Math.round(w < 520 ? w * 0.86 : w * 0.62);
  const s = Math.min((w - pad.l - pad.r) / Math.max(1, x1 - x0), (h - pad.t - pad.b) / Math.max(1, y1 - y0), w / 30);
  if (s < whole.s * 1.15) return null;
  // the goal stays against the right-hand edge, and the move in the middle of the height
  return { w, h, s, ox: w - pad.r - 105 * s, oy: pad.t + (h - pad.t - pad.b) / 2 - ((y0 + y1) / 2) * s, close: true };
}

export interface Node {
  k: number; x: number; y: number;
  /** Where the touch really was, when its number had to step aside. */
  ax: number; ay: number; off: boolean; shape: Shape;
}
export interface Line extends Leg {
  /** What is drawn, trimmed to the edges of the touches it joins. */
  pts: Pt[];
  /** The way the ball itself goes (a carry is drawn as a wave; the ball runs straight). */
  base: Pt[];
  tip: Pt; angle: number;
}
export interface Layout { f: Frame; r: number; nodes: Node[]; lines: Line[]; goal: Pt }

const BEND: Partial<Record<Way, number>> = { pass: 0.12, cross: 0.26, clear: 0.2 };
const N = 40;
const hypot = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** A bent or a straight line as points. Always bent to the same side, so a pass there and a pass back stay apart. */
function run(a: Pt, b: Pt, bend: number): Pt[] {
  const c = { x: (a.x + b.x) / 2 - (b.y - a.y) * bend, y: (a.y + b.y) / 2 + (b.x - a.x) * bend };
  return Array.from({ length: N + 1 }, (_, i) => {
    const f = i / N;
    return bend ? { x: (1 - f) ** 2 * a.x + 2 * (1 - f) * f * c.x + f * f * b.x, y: (1 - f) ** 2 * a.y + 2 * (1 - f) * f * c.y + f * f * b.y }
      : { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  });
}
/** Cut back to where it leaves one circle and reaches another. */
function trim(pts: Pt[], a: Pt | null, ra: number, b: Pt | null, rb: number): Pt[] {
  let i = 0;
  let j = pts.length - 1;
  if (a) while (i < j && hypot(pts[i], a) < ra) i++;
  if (b) while (j > i && hypot(pts[j], b) < rb) j--;
  return j > i ? pts.slice(i, j + 1) : [];
}
/** A line turned into a ripple: the mark coaches use for running with the ball. */
export function wave(a: Pt, b: Pt, amp = 3.6, len = 13): Pt[] {
  const d = hypot(a, b);
  if (d < 12) return [a, b];
  const [ux, uy] = [(b.x - a.x) / d, (b.y - a.y) / d];
  const flat = 9; // the last of it runs straight into the arrow
  const turns = Math.max(1, Math.round((d - flat) / len));
  const n = turns * 10;
  const out = Array.from({ length: n + 1 }, (_, i) => {
    const along = ((d - flat) * i) / n;
    const side = amp * Math.sin((i / 10) * 2 * Math.PI);
    return { x: a.x + ux * along - uy * side, y: a.y + uy * along + ux * side };
  });
  out.push(b);
  return out;
}

/** The part of a line up to a share of its length. */
export function upTo(pts: readonly Pt[], f: number): Pt[] {
  if (f >= 1 || pts.length < 2) return [...pts];
  const d = pts.slice(1).map((p, i) => hypot(pts[i], p));
  let left = d.reduce((p, q) => p + q, 0) * Math.max(0, f);
  const out = [pts[0]];
  for (let i = 0; i < d.length; i++) {
    if (left <= d[i]) {
      const g = d[i] ? left / d[i] : 0;
      out.push({ x: pts[i].x + (pts[i + 1].x - pts[i].x) * g, y: pts[i].y + (pts[i + 1].y - pts[i].y) * g });
      return out;
    }
    left -= d[i];
    out.push(pts[i + 1]);
  }
  return out;
}
export const dOf = (pts: readonly Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');

/**
 * Touches pushed apart until every number can be read and every line between
 * two of them can be seen, each as near its true spot as that allows.
 */
function spread(e: readonly Touch[], f: Frame, r: number, legs: readonly Leg[]): Node[] {
  const nodes: Node[] = e.map((t, k) => {
    const p = place(f, spotOf(t));
    return { k, x: p.x, y: p.y, ax: p.x, ay: p.y, off: false, shape: shapeOf(t) };
  });
  const goal = place(f, GOAL);
  const joined = new Map(legs.filter((l) => l.to !== null && l.a.x === e[l.k][2] && l.a.y === e[l.k][3]).map((l) => [l.k, l.way]));
  const need = (i: number, j: number) => 2 * r + (j !== i + 1 ? 4 : joined.get(i) === 'gap' ? 10 : joined.has(i) ? 18 : 6);
  const m = r + 1;
  for (let turn = 0; turn < 240; turn++) {
    let moved = 0;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const [p, q] = [nodes[i], nodes[j]];
        const want = need(i, j);
        let [dx, dy] = [q.x - p.x, q.y - p.y];
        let d = Math.hypot(dx, dy);
        if (d >= want) continue;
        if (d < 0.5) {
          // two touches on one spot: the later one steps off towards the goal, or round the clock
          const a = Math.atan2(goal.y - p.y, goal.x - p.x) + (j - i - 1) * 2.1;
          [dx, dy, d] = [Math.cos(a), Math.sin(a), 1];
        }
        const push = (want - Math.min(d, want)) / 2 * 0.6;
        p.x -= (dx / d) * push;
        p.y -= (dy / d) * push;
        q.x += (dx / d) * push;
        q.y += (dy / d) * push;
        moved += push;
      }
    }
    for (const p of nodes) {
      // a shot needs to be seen too, so nobody stands in the goal mouth
      const d = Math.hypot(p.x - goal.x, p.y - goal.y);
      if (d < r + 20) {
        const [ux, uy] = d < 0.5 ? [-1, 0] : [(p.x - goal.x) / d, (p.y - goal.y) / d];
        p.x += ux * (r + 20 - d) * 0.6;
        p.y += uy * (r + 20 - d) * 0.6;
        moved += r + 20 - d;
      }
      p.x = Math.max(m, Math.min(f.w - m, p.x));
      p.y = Math.max(m, Math.min(f.h - m, p.y));
    }
    if (moved < 0.2) break;
    // and back a little towards the truth
    if (turn < 200) for (const p of nodes) {
      p.x += (p.ax - p.x) * 0.04;
      p.y += (p.ay - p.y) * 0.04;
    }
  }
  for (const p of nodes) {
    p.off = Math.hypot(p.x - p.ax, p.y - p.ay) > 5;
    if (!p.off) [p.ax, p.ay] = [p.x, p.y];
  }
  return nodes;
}

export function layout(e: readonly Touch[], f: Frame): Layout {
  const r = f.w < 520 ? 9.5 : 10.5;
  const legs = legsOf(e);
  const nodes = spread(e, f, r, legs);
  const goal = place(f, GOAL);
  const lines: Line[] = [];
  legs.forEach((l) => {
    const prev = lines[lines.length - 1];
    // a second stretch (a gap) starts where the first one ended, not at the touch
    const on = prev && prev.k === l.k ? prev : null;
    const from = nodes[l.k];
    const a = on ? on.tip : from;
    const to = l.to !== null ? nodes[l.to] : null;
    let b: Pt = to ?? place(f, l.b);
    if (l.way === 'shot' && l.end !== 'goal') b = stopOf(l.end, a, goal, f, r, nodes);
    else if (!to && l.way !== 'shot') {
      // a pass whose end is on top of the touch it left still needs a length
      const d = hypot(a, b);
      if (d < r + 16) b = d < 1 ? { x: a.x + r + 16, y: a.y } : { x: a.x + ((b.x - a.x) / d) * (r + 16), y: a.y + ((b.y - a.y) / d) * (r + 16) };
    }
    let base = run(a, b, BEND[l.way] ?? 0);
    base = trim(base, on ? null : from, r + 1, to, l.way === 'gap' ? r + 2 : r + 3);
    if (base.length < 2) base = [a, b];
    const end = base[base.length - 1];
    const back = base[Math.max(0, base.length - 5)];
    const angle = (Math.atan2(end.y - back.y, end.x - back.x) * 180) / Math.PI;
    lines.push({ ...l, base, pts: l.way === 'carry' ? wave(base[0], end) : base, tip: end, angle });
  });
  return { f, r, nodes, lines, goal };
}

/** Where the mark of a shot that did not go in stands: clear of the touches, and of the goal that followed. */
function stopOf(end: End, a: Pt, goal: Pt, f: Frame, r: number, nodes: readonly Pt[]): Pt {
  const near = a.y <= goal.y ? -1 : 1;
  const wide = end === 'miss' ? Math.max(5.2 * f.s, 18) : end === 'post' ? 3.66 * f.s : 2 * f.s;
  const spots = [near, -near].flatMap((s) => {
    const to = { x: goal.x, y: goal.y + s * wide };
    const d = Math.max(1, hypot(a, to));
    return (end === 'save' ? [0.62, 0.75, 0.5] : [1, 0.8]).map((u) => {
      const at = Math.max(d * u, r + 16);
      return { x: a.x + ((to.x - a.x) / d) * at, y: a.y + ((to.y - a.y) / d) * at };
    });
  });
  const room = (p: Pt) => Math.min(hypot(p, goal) - 14, ...nodes.map((n) => hypot(p, n) - r - 8));
  return spots.find((p) => room(p) >= 0) ?? spots.reduce((x, y) => (room(y) > room(x) ? y : x));
}

/** Where the ball is at t: touch k at t = k, the goal at t = the number of touches. */
export function ballAt(L: Layout, t: number): Pt {
  const n = L.nodes.length;
  if (t >= n) return L.lines.length ? L.lines[L.lines.length - 1].tip : L.goal;
  if (t <= 0) return L.nodes[0];
  const k = Math.floor(t);
  const f = t - k;
  if (f < 1e-6) return L.nodes[k];
  const own = L.lines.filter((l) => l.k === k);
  const l = own.find((q) => f <= q.f1) ?? own[own.length - 1];
  if (!l) return L.nodes[k];
  const cut = upTo(l.base, (f - l.f0) / Math.max(1e-6, l.f1 - l.f0));
  return cut[cut.length - 1];
}

/** True where two touches would cover each other on a pitch drawn at this scale. */
export function crowded(e: readonly Touch[], f: Frame): boolean {
  const r = f.w < 520 ? 9.5 : 10.5;
  const p = e.map((t) => place(f, spotOf(t)));
  return p.some((a, i) => p.some((b, j) => j > i && hypot(a, b) < 2 * r + (j === i + 1 ? 8 : 0)));
}

// ── names ───────────────────────────────────────────────────────────────

export interface Label { k: number; x: number; y: number; text: string; anchor: 'start' | 'end' | 'middle' }
interface Box { x0: number; y0: number; x1: number; y1: number }
const hits = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Names that fit: beside their touch, over no other touch and no other name,
 * and off the lines where there is a choice. Each player once, the ones in
 * `first` before the rest, then again at a later touch if there is room. A name
 * that fits nowhere is left to the numbered list under the map.
 */
export function labelsOf(L: Layout, e: readonly Touch[], first: (pid: number) => number): Label[] {
  const { nodes, r, f } = L;
  const out: Label[] = [];
  const taken: Box[] = [];
  const discs = nodes.map((n) => ({ x0: n.x - r - 1, y0: n.y - r - 1, x1: n.x + r + 1, y1: n.y + r + 1 }));
  const inkd = L.lines.flatMap((l) => l.base.filter((_, i) => i % 3 === 0));
  const tips = L.lines.filter((l) => l.way !== 'gap').map((l) => l.tip);
  const ends = L.lines.filter((l) => l.way === 'shot').map((l) => ({ x0: l.tip.x - 9, y0: l.tip.y - 9, x1: l.tip.x + 9, y1: l.tip.y + 9 }));
  const order = nodes.map((n) => n.k).sort((a, b) => {
    const fresh = (k: number) => (e.findIndex((t) => t[0] === e[k][0]) === k ? 0 : 1);
    return fresh(a) - fresh(b) || first(e[a][0]) - first(e[b][0]) || a - b;
  });
  for (const k of order) {
    const again = e.findIndex((t) => t[0] === e[k][0]) !== k;
    const n = nodes[k];
    const text = e[k][1];
    const wd = text.length * 6.7 + 4;
    const side = r + 5;
    const spots: { x: number; y: number; anchor: Label['anchor'] }[] = [
      { x: n.x + side, y: n.y + 4, anchor: 'start' }, { x: n.x - side, y: n.y + 4, anchor: 'end' },
      { x: n.x, y: n.y - side, anchor: 'middle' }, { x: n.x, y: n.y + side + 9, anchor: 'middle' },
      { x: n.x + r, y: n.y - r - 1, anchor: 'start' }, { x: n.x + r, y: n.y + r + 10, anchor: 'start' },
      { x: n.x - r, y: n.y - r - 1, anchor: 'end' }, { x: n.x - r, y: n.y + r + 10, anchor: 'end' },
    ];
    let best: { l: Label; b: Box; s: number } | null = null;
    spots.forEach((q, i) => {
      const x0 = q.anchor === 'start' ? q.x : q.anchor === 'end' ? q.x - wd : q.x - wd / 2;
      const b = { x0, y0: q.y - 11, x1: x0 + wd, y1: q.y + 4 };
      if (b.x0 < 1 || b.x1 > f.w - 1 || b.y0 < 1 || b.y1 > f.h - 1) return;
      if (taken.some((z) => hits(z, b)) || discs.some((z) => hits(z, b)) || ends.some((z) => hits(z, b))) return;
      const under = (p: Pt, m: number) => p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m;
      // an arrowhead says which way and what kind, so a name covers one last of all
      const s = inkd.filter((p) => under(p, 1.5)).length + 4 * tips.filter((p) => under(p, 4)).length + i * 0.15;
      if (!best || s < best.s) best = { l: { k, text, ...q }, b, s };
    });
    const got = best as { l: Label; b: Box; s: number } | null;
    if (!got || (again && got.s >= 2)) continue;
    out.push(got.l);
    taken.push(got.b);
  }
  return out;
}

// ── many goals at once ──────────────────────────────────────────────────

/** A whole goal as one line, bent as its passes are, without the numbers. */
export function trail(e: readonly Touch[], f: Frame): Pt[] {
  return legsOf(e).flatMap((l, i) => run(place(f, l.a), place(f, l.b), BEND[l.way] ?? 0).filter((_, j) => j % 4 === 0 && (i === 0 || j > 0)));
}
const METRES: Frame = { w: 105, h: 68, s: 1, ox: 0, oy: 0, close: false };
/** Whether the ball was ever in this box: anywhere along its way, not only where it was touched. */
export function throughZone(e: readonly Touch[], z: readonly [number, number, number, number]): boolean {
  const pts = trail(e, METRES);
  const inside = (p: Pt) => p.x >= z[0] * 1.05 && p.x <= z[1] * 1.05 && p.y >= (100 - z[3]) * 0.68 && p.y <= (100 - z[2]) * 0.68;
  return pts.some((p, i) => inside(p) || (i > 0 && [0.25, 0.5, 0.75].some((g) => inside({ x: pts[i - 1].x + (p.x - pts[i - 1].x) * g, y: pts[i - 1].y + (p.y - pts[i - 1].y) * g }))));
}
