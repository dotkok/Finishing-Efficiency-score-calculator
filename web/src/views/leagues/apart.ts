/**
 * Players standing close together on a pitch (charts/stand/ground.ts), and
 * their names: each eased clear of the others, and none taken far from where
 * they played. Team.tsx draws them.
 */
/** A box round its own point: how far it reaches each way. */
export interface Boxed { x: number; y: number; l: number; r: number; t: number; b: number }
/**
 * Boxes that overlap are eased apart, each as little as it takes and the
 * shorter way, inside the drawing and never further than `most` from where
 * they belong. Where they stand is what the chart says, so past that they
 * overlap instead: on a pitch that lies down, the nearer is in front.
 */
export function part<T extends Boxed>(items: readonly T[], w: number, h: number, most: number, gap = 2, rounds = 120): T[] {
  const d = items.map((q) => ({ ...q }));
  const inside = (q: T) => {
    const o = items[d.indexOf(q)];
    const far = Math.hypot(q.x - o.x, q.y - o.y);
    if (far > most) { q.x = o.x + ((q.x - o.x) * most) / far; q.y = o.y + ((q.y - o.y) * most) / far; }
    q.x = Math.max(q.l, Math.min(w - q.r, q.x)); q.y = Math.max(q.t, Math.min(h - q.b, q.y));
  };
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

export interface Named { x: number; y: number; /** The coin, how flat it lies, and the figure over it. */ size: number; ry: number; tall: number; /** Half the width of the name. */ half: number }
/** Half the height of a line of names. */
const LINE = 7.5;
/**
 * Where each name goes, from its player: under the coin, or to a side of it
 * where that is free. A name that would run through another is left out (null)
 * until its player is pointed at. In the order given: the first have the pick.
 */
export function names(all: readonly Named[], w: number, h: number): ([dx: number, dy: number] | null)[] {
  const put: { x: number; y: number; half: number }[] = [];
  const over = (ax: number, ay: number, ah: number, at: number, bx: number, by: number, bh: number, bt: number) =>
    Math.max(0, Math.min(ax + ah, bx + bh) - Math.max(ax - ah, bx - bh)) * Math.max(0, Math.min(ay + at, by + bt) - Math.max(ay - at, by - bt));
  return all.map((p) => {
    const under = p.ry + 5 + LINE;
    const side = p.size + p.half + 3;
    let best: { dx: number; dy: number; cost: number; clash: number } | null = null;
    for (const [dx, dy, far] of [[0, under, 0], [p.half * 0.6, under, 1], [-p.half * 0.6, under, 1], [side, 2, 2], [-side, 2, 2], [side * 0.8, under - 3, 2], [-side * 0.8, under - 3, 2]]) {
      const [x, y] = [p.x + dx, p.y + dy];
      if (x - p.half < 0 || x + p.half > w || y + LINE > h) continue;
      const clash = put.reduce((t, o) => t + over(x, y, p.half + 2, LINE, o.x, o.y, o.half, LINE), 0);
      const faces = all.reduce((t, o) => (o === p ? t : t + over(x, y, p.half, LINE, o.x, o.y - o.tall / 2, o.size * 0.8, o.tall / 2 + o.ry * 0.6)), 0);
      const cost = clash * 4 + faces + far * 40;
      if (!best || cost < best.cost) best = { dx, dy, cost, clash };
    }
    if (!best || best.clash > 12) return null;
    put.push({ x: p.x + best.dx, y: p.y + best.dy, half: p.half });
    return [best.dx, best.dy];
  });
}
