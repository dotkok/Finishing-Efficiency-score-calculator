/**
 * The whole pitch: a row for each score, from defending at the bottom to
 * finishing at the top, and a dot for every player in the position. Point at
 * anyone to follow them through every row; press a score's name to rank by
 * it; drag along a row to keep only the players in that stretch.
 *
 * With `pins` (the board page, 2026-12-22) it has depth: the crowd is a sheet of
 * its own that steps back while someone is pointed at, their line is drawn over
 * it (Thread.tsx), their card opens beside the chart (ui/preview/Peek.tsx), and
 * pressing pins them. The arrow keys do all of it too.
 *
 * Press a score's name and its row opens: the crowd in it gets the room to
 * spread out, and the other six close up and step back until it is pressed again.
 *
 * On the board page it can also stand up (pitch-way.ts): the dots gather into
 * piles of blocks on seven shelves (spatial/core/piles.ts), or the pitch folds
 * up into a stand (stand/PitchStand.tsx). The blocks are only another picture
 * of the same dots, so pointing, pinning, dragging and the keys are the ones
 * here. Whoever is pinned colours the crowd, and stays while others are pointed
 * at: the colour going through seven thousand blocks is for a change of player.
 */
import type { ComponentType } from 'react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { SKILLS } from '../out.ts';
import { Piles } from '../spatial/components/Piles.tsx';
import { useFollow } from '../spatial/components/useFollow.ts';
import type { Now, Stage } from '../spatial/core/piles.ts';
import { along, blockAt, blockOf, fit, mostOf, pileUp, postTop, rise } from '../spatial/core/piles.ts';
import { useTier } from '../theme/quality.ts';
import { Tip } from './kit.tsx';
import { cards } from '../ui/cards.ts';
import { Segmented } from '../ui/primitives.tsx';
import { askPlayer, askScore, leave, peek } from '../ui/preview/peek.ts';
import type { Spot } from './link.ts';
import { easeHot, setHot, useHot, useSpot } from './link.ts';
import { above, and, best, justAhead, ladder, nth, scoreOf, standing, strongest, USUAL } from './pitch.ts';
import { noStand, SAID, setWay, useWay } from './pitch-way.ts';
import type { StandProps } from './stand/PitchStand.tsx';
import type { Stop } from './Thread.tsx';
import { OPENS, Thread } from './Thread.tsx';
import './whole.css';

export type Keep = Partial<Record<number, [number, number]>>;
export const kept = (r: Ranked, k: Keep) => Object.entries(k).every(([i, q]) => {
  const v = r.o?.s[Number(i)];
  return !q || (v !== null && v !== undefined && v >= q[0] && v <= q[1]);
});

interface Dot { r: Ranked; i: number; x: number; y: number; /** From the middle of its row. */ dy: number }

/** The crowds placed lately, from left to right. Seven crowds, each at rest and open, and some to spare. */
const placed: { rad: number; xs: number[]; ys: number[] }[] = [];

/**
 * How far each dot moves off the line so that none covers another. Placing a thousand takes a phone a tenth of a second,
 * and opening a row only sorts the same dots another way: where they lie depends on their places alone, so it is remembered.
 */
export function dodge(xs: number[], rad: number): number[] {
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const along = order.map((i) => xs[i]);
  let known = placed.find((p) => p.rad === rad && p.xs.length === along.length && p.xs.every((x, k) => x === along[k]));
  if (!known) {
    placed.unshift(known = { rad, xs: along, ys: place(along, rad) });
    if (placed.length > 24) placed.pop();
  }
  const ys = xs.map(() => 0);
  order.forEach((i, k) => { ys[i] = known.ys[k]; });
  return ys;
}

/** The same for dots already in order, from left to right. */
function place(xs: readonly number[], rad: number): number[] {
  const ys: number[] = [];
  const d = rad * 2 + 0.5;
  xs.forEach((x, i) => {
    const near: number[] = [];
    for (let j = Math.max(0, i - 60); j < i; j++) if (x - xs[j] < d) near.push(j);
    const c = [0];
    near.forEach((j) => {
      const y = Math.sqrt(Math.max(0, d * d - (x - xs[j]) ** 2));
      c.push(ys[j] + y, ys[j] - y);
    });
    c.sort((m, n) => Math.abs(m) - Math.abs(n));
    ys.push(c.find((y) => near.every((j) => (x - xs[j]) ** 2 + (y - ys[j]) ** 2 >= (d - 1e-6) ** 2)) ?? 0);
  });
  return ys;
}

/** This many dots and more are drawn as a few strokes: a page cannot carry eight thousand circles. */
const MANY = 3500;
/** Dots as one line: each is a stroke too short to see, with round ends. */
const run = (ds: Dot[]) => ds.map((p) => `M${p.x.toFixed(1)} ${p.dy.toFixed(1)}h.01`).join('');
/** A row that is open is this many times as tall as it was. */
const OPEN = 2.6;
/** And in blocks, where the others only have to show their shape; less with a second player, whose numbers they still have to hold. */
const [WIDE, WIDE2] = [5, 3];

/** One row's crowd, about the middle of the row. */
const Dots = memo(function Dots({ dots, rad, many, out }: { dots: Dot[]; rad: number; many: boolean; out: (r: Ranked) => boolean }) {
  if (many) {
    const [dim, lit, top]: Dot[][] = [[], [], []];
    for (const p of dots) (out(p.r) ? dim : p.r.rank <= 10 ? top : lit).push(p);
    // a few found among many are worth a bigger dot
    const up = dim.length > dots.length / 2 ? 0.9 : 0;
    return (
      <g className="pts strokes">
        <path className="dim" d={run(dim)} strokeWidth={rad * 2} />
        <path d={run(lit)} strokeWidth={(rad + up) * 2} />
        <path className="top" d={run(top)} strokeWidth={(rad + 0.8 + up) * 2} />
      </g>
    );
  }
  return (
    <g className="pts">
      {dots.map((p) => (
        <circle key={`${p.i}${p.r.key}`} cx={p.x} cy={p.dy} r={p.r.rank <= 10 ? rad + 0.8 : rad}
          className={`${p.r.rank <= 10 ? 'top' : ''}${out(p.r) ? ' dim' : ''}`.trim() || undefined} />
      ))}
    </g>
  );
});

export interface Pins {
  /** A player is pressed: pinned, or opened if they already are. */
  press: (key: string) => void;
  /** `a` has been pinned, and is not only the leader. */
  held: boolean;
}

/** An open row in words: where they are in it, and who is next. */
export function PitchPlace({ board, r, i }: { board: readonly Ranked[]; r: Ranked; i: number }) {
  const s = standing(board, r, i);
  const name = SKILLS.find((l) => l.i === i)!.name;
  if (!s) return <p className="pitch-place" aria-live="polite">{r.name} has too few shots for a score.</p>;
  const next = justAhead(board, r, i);
  return (
    <p className="pitch-place" aria-live="polite">
      <b>{name} {s.v.toFixed(1)}: {s.level > 0 && 'joint '}{nth(s.ahead + 1)} of {s.of.toLocaleString('en-GB')}{s.level > 0 && `, level with ${s.level === 1 ? 'one other' : `${s.level} others`}`}.</b>
      {next.length ? ` Just ahead: ${and(next.map((x) => x.name))}.` : ' Nobody is ahead.'}
    </p>
  );
}

/** The line over the chart, once it stands: who is in it, and what the colour says. */
export function PitchSays({ board, r, touch }: { board: readonly Ranked[]; r: Ranked; touch: boolean }) {
  const b = best(board, r).map((i) => SKILLS.find((l) => l.i === i)!.name.toLowerCase());
  return (
    <>
      <b>{r.name}</b>, {r.squad}. {b.length ? `Best at ${and(b)}.` : 'No score above the middle of the crowd.'} In grey, everyone ahead.{' '}
      {touch ? 'Press a row to open it, then a block to pin whoever it is.' : 'Point at a block to see who it is, and press to pin them.'}
    </>
  );
}

export function WholePitch({ w, board, a, b, by, setBy, onSelect, keep, setKeep, tall, pins }: {
  w: number; board: readonly Ranked[]; a: Ranked | null; b?: Ranked | null; by: LensId; setBy?: (l: LensId) => void;
  onSelect: (k: string) => void; keep?: Keep; setKeep?: (k: Keep) => void; tall?: boolean; pins?: Pins;
}) {
  const narrow = w < 420;
  const H = narrow ? 500 : tall ? 520 : 440;
  const L = narrow ? 84 : 98;
  const R = 38;
  const [y0, y1] = [8, H - 28];
  const rh = (y1 - y0) / SKILLS.length;
  const flat = useMemo(() => scaleLinear().domain([0, 10]).range([L + 8, w - R - 8]), [w, L]);
  const { way: asks_, ways } = useWay(useTier() === 'full');
  const way = pins ? asks_ : 'dots';
  const solid = way === 'blocks';
  /** The blocks are in the page: from before they stand up until they have lain down again. */
  const [there, setThere] = useState(solid);
  const [Stand, setStand] = useState<ComponentType<StandProps> | null>(null);
  const stood = way === 'stand' && !!Stand;
  useEffect(() => {
    if (solid) setThere(true);
    else if (stood) setThere(false);
  }, [solid, stood]);
  useEffect(() => {
    if (way !== 'stand' || Stand) return;
    let wanted = true;
    import('./stand/PitchStand.tsx').then((m) => { if (wanted) setStand(() => m.PitchStand); }, noStand);
    return () => { wanted = false; };
  }, [way, Stand]);
  /** Rows from their strongest score down, instead of from finishing to ball-winning. */
  const [sorted, setSorted] = useState(false);
  const order = useMemo(() => (sorted && a && (solid || stood) ? strongest(board, a) : USUAL), [sorted, a, solid, stood, board]);
  const piles = useMemo(() => (solid || there ? fit(L + 4, w - R - 14, Math.min(2, window.devicePixelRatio || 1)) : null), [solid || there, w, L]);
  /** A score's place from left to right, and back again. */
  const X = useMemo(() => (solid && piles
    ? Object.assign((v: number) => along(piles, v), { invert: (x: number) => ((x - piles.left) / piles.col - 0.5) * piles.step })
    : flat), [solid, piles, flat]);
  /** The row that has been opened, by its score. */
  const [open, setOpen] = useState<number | null>(null);
  // ranking by another score, wherever that is asked, opens its row in place of the one that is open
  useEffect(() => setOpen((o) => (o === null ? null : SKILLS.find((l) => l.id === by)?.i ?? null)), [by]);
  useEffect(() => setOpen(null), [way]);
  const wide = solid ? (b ? WIDE2 : WIDE) : OPEN;
  /** Each row's top and height, by its score. Whole pixels: the crowds are pictures laid in place, and half a pixel blurs them. */
  const rows = useMemo(() => {
    const big = Math.round(rh * wide);
    const out: { top: number; h: number }[] = [];
    let at = y0;
    for (let k = order.length - 1; k >= 0; k--) {
      const n = order.length - 1 - k;
      const i = order[n];
      const left = y1 - at;
      const more = open !== null && order.indexOf(open) > n;
      const h = k === 0 ? left : i === open ? big : Math.round(open === null ? left / (k + 1) : (left - (more ? big : 0)) / (k + (more ? 0 : 1)));
      out[i] = { top: at, h };
      at += h;
    }
    return out;
  }, [open, rh, y0, y1, order, wide]);
  const Y = (i: number) => rows[i].top + rows[i].h / 2;
  // small enough that the crowd in the middle of a row still fits inside it
  const rad = useMemo(() => {
    const most = narrow ? 1.5 : 2;
    const thick = (board.length * 0.285) / ((w - L - R - 16) / 10);
    const fit = (h: number, top: number) => Math.max(0.65, Math.min(top, (Math.sqrt((h - 10) / (0.87 * thick)) - 0.5) / 2));
    // an open row is there to show the crowd, so nobody in it is pushed up against its edge
    return { one: board.length > 600 ? fit(rh, most) : most, open: 0.88 * fit(rh * OPEN, most + 1.2) };
  }, [board.length, w, L, rh, narrow]);
  const hot = useHot();
  const spot: Spot = useSpot();
  const svg = useRef<SVGSVGElement>(null);
  const dim = useMemo(() => (r: Ranked) => (!!spot && !spot.has(r.key)) || (!!keep && !kept(r, keep)), [spot, keep]);
  // the crowd in blocks: where each of them lies as a dot, and then the piles they make
  const stage = useMemo<Stage | null>(() => piles && { w, h: H, fit: piles, rest: rh, wide }, [w, H, piles, rh, wide]);
  const lying = useMemo(() => piles && SKILLS.map((_, i) => {
    const rs = board.flatMap((r, id) => { const v = scoreOf(r, i); return v === null ? [] : [{ id, v, x: flat(v) }]; });
    const ys = dodge(rs.map((p) => p.x), rad.one);
    const most = rh / 2 - 5;
    return rs.map((p, k) => ({ ...p, dy: Math.max(-most, Math.min(most, ys[k])) }));
  }), [!piles, board, flat, rad.one, rh]); // eslint-disable-line react-hooks/exhaustive-deps
  const heap = useMemo(() => piles && lying && pileUp(piles, lying.map((row) => row.map((p) => ({ ...p, out: dim(board[p.id]) })))), [piles, lying, dim]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocks = useMemo(() => {
    if (!solid || !heap || !stage) return null;
    const most = mostOf(heap);
    return heap.map((row, i) => row.piles.map((pile, k) => pile.map((p, n): Dot => {
      const [x, y] = blockOf(stage, rows[i], row, most, k, n);
      return { r: board[p.id], i, x, y, dy: y - Y(i) };
    })));
  }, [solid, heap, stage, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const dots = useMemo(() => {
    if (blocks) return blocks.flat(2);
    if (stood) return [];
    const out: Dot[] = [];
    for (const l of SKILLS) {
      const rs = board.filter((r) => r.o!.s[l.i] !== null && r.o!.s[l.i] !== undefined);
      const xs = rs.map((r) => X(r.o!.s[l.i]!));
      const ys = dodge(xs, l.i === open ? rad.open : rad.one);
      // a row that has closed up keeps its shape, pressed flatter
      const lim = rh / 2 - 5;
      const flat = l.i === open ? 1 : Math.min(1, (rows[l.i].h / 2 - 4) / lim);
      const most = l.i === open ? rows[l.i].h / 2 - 5 : lim;
      rs.forEach((r, k) => {
        const dy = flat * Math.max(-most, Math.min(most, ys[k]));
        out.push({ r, i: l.i, x: xs[k], y: Y(l.i) + dy, dy });
      });
    }
    // the top ten last, over the crowd
    return out.sort((p, q) => Number(p.r.rank <= 10) - Number(q.r.rank <= 10));
  }, [board, X, rad, rows, blocks, stood]); // eslint-disable-line react-hooks/exhaustive-deps
  const crowds = useMemo(() => (blocks ? null : SKILLS.map((l) => dots.filter((d) => d.i === l.i))), [dots, blocks]);
  // the rows open and close as one: each crowd is a picture that is stretched on its way, and every name rides with its row
  const layers = useRef<HTMLDivElement>(null);
  const words = useRef<SVGGElement>(null);
  // the last of each three is how much there is a second line under the name, in hundredths
  useFollow(rows.flatMap((r, i) => [r.top, r.h, solid && (open === null || open === i) ? 100 : 0]), (v) => {
    SKILLS.forEach(({ i }, k) => {
      const [top, h, two] = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2] / 100];
      const el = layers.current?.children[k] as SVGElement | undefined;
      if (el) el.style.transform = `translate3d(0, ${top.toFixed(2)}px, 0) scaleY(${(h / rows[i].h).toFixed(4)})`;
      words.current?.querySelector(`[data-i="${i}"]`)?.setAttribute('y', (top + h / 2 + 4 - 8 * two).toFixed(2));
      const count = words.current?.querySelector(`[data-n="${i}"]`);
      count?.setAttribute('y', (top + h / 2 + 4 + 8 * two).toFixed(2));
      count?.setAttribute('opacity', two.toFixed(2));
    });
  }, OPENS); // eslint-disable-line react-hooks/exhaustive-deps
  const del = useMemo(() => (blocks ? null : Delaunay.from(dots, (d: Dot) => d.x, (d: Dot) => d.y)), [dots, blocks]);
  const [asks, setMine] = useState<Dot | null>(null);
  // a dot is pointed at for as long as its player is lit, so the gap to the next one is not a gap
  const mine = asks && hot === asks.r.key ? asks : null;
  useEffect(() => setMine((m) => (m && m.r.key !== hot ? null : m)), [hot]);
  useEffect(() => setMine((m) => (m ? dots.find((d) => d.i === m.i && d.r.key === m.r.key) ?? null : null)), [dots]);
  const [brush, setBrush] = useState<{ i: number; a: number; b: number } | null>(null);
  const from = useRef<{ x: number; i: number } | null>(null);
  const dragged = useRef(false);
  const at = (e: React.PointerEvent | React.MouseEvent): [number, number] => {
    const q = svg.current!.getBoundingClientRect();
    return [e.clientX - q.left, e.clientY - q.top];
  };
  const rowAt = (y: number) => [...order].reverse().find((i) => y >= rows[i].top) ?? order[0];
  /** The last thing to come down on it was a finger. */
  const finger = useRef(false);
  const press = (l: (typeof SKILLS)[number]) => {
    setBy?.(l.id);
    setOpen((o) => (o === l.i ? null : l.i));
  };
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    if (!dots.length) return null;
    const [x, y] = at(e);
    if (blocks && heap && stage) {
      const i = rowAt(y);
      const q = y < y0 || y > y1 ? null : blockAt(stage, rows[i], heap[i], mostOf(heap), x, y);
      return q && blocks[i][q[0]][q[1]];
    }
    const d = dots[del!.find(x, y)];
    return d && Math.hypot(d.x - x, d.y - y) < (pins && mine ? 26 : 18) ? d : null;
  };
  const point = (d: Dot | null) => {
    if (!d && pins) return easeHot();
    setMine((m) => (m?.r === d?.r && m?.i === d?.i ? m : d));
    setHot(d?.r.key ?? null);
  };
  /** What the keys have come to, read out. */
  const [said, setSaid] = useState('');
  /** Ask for a dot's card: when the pointer has rested, or at once for a key. */
  const ask = (d: Dot, e: React.PointerEvent | null) => {
    if (!cards('pitch')) return;
    const el = svg.current!;
    const about = { kind: 'player', key: d.r.key, skill: d.i, from: 'dot', el, tip: { x: d.x, y: d.y } } as const;
    if (e) askPlayer(about, e.clientX, e.clientY);
    else peek.now({ ...about, keyed: true });
  };
  // left and right walk a row from score to score; up and down follow the same player to the next row
  const walk = (e: React.KeyboardEvent) => {
    if (!pins || !dots.length) return;
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if ((e.key === 'Enter' || e.key === ' ') && mine) {
      e.preventDefault();
      return pins.press(mine.r.key);
    }
    if ((e.key === 'o' || e.key === 'O') && mine) {
      e.preventDefault();
      return press(SKILLS.find((l) => l.i === mine.i)!);
    }
    if (e.key === 'Escape' && open !== null) return setOpen(null);
    if (!go) return;
    e.preventDefault();
    const home = SKILLS.find((l) => l.id === by)?.i ?? SKILLS[SKILLS.length - 1].i;
    let d = mine ?? null;
    if (!d) d = dots.find((p) => p.i === home && p.r.key === a?.key) ?? dots.find((p) => p.i === home) ?? dots[0];
    else if (go[0]) {
      const row = dots.filter((p) => p.i === d!.i).sort((p, q) => p.r.o!.s[p.i]! - q.r.o!.s[q.i]! || (p.r.key < q.r.key ? -1 : 1));
      d = row[Math.max(0, Math.min(row.length - 1, row.indexOf(d) + go[0]))];
    } else {
      for (let n = order.indexOf(d.i) - go[1]; n >= 0 && n < order.length; n -= go[1]) {
        const p = dots.find((q) => q.i === order[n] && q.r === d!.r);
        if (p) { d = p; break; }
      }
    }
    point(d);
    ask(d, null);
    setSaid(`${d.r.name}, ${SKILLS.find((l) => l.i === d!.i)!.name} ${d.r.o!.s[d.i]!.toFixed(1)}`);
  };
  const line = (r: Ranked) => SKILLS.filter((l) => r.o!.s[l.i] !== null && r.o!.s[l.i] !== undefined)
    .map((l, k) => `${k ? 'L' : 'M'} ${X(r.o!.s[l.i]!).toFixed(1)} ${Y(l.i).toFixed(1)}`).join(' ');
  const held = !!pins?.held;
  const own = hot && (hot === a?.key ? a : hot === b?.key ? b : null);
  // with depth, whoever is pointed at has the one line, whoever they are: it is never taken away between two players
  const follow = own ? (pins ? own : null) : hot ? board.find((r) => r.key === hot) : null;
  // over somebody pinned it lies on the line they have, unseen, and goes on from there
  const under = held && !!own;
  const marks: [Ranked, string][] = [...(b ? [[b, 'b'] as [Ranked, string]] : []), ...(a ? [[a, 'a'] as [Ranked, string]] : [])];
  const seatsOf = (r: Ranked): Stop[] => dots.filter((d) => d.r === r).map((d) => ({ i: d.i, x: d.x, y: d.y, v: scoreOf(r, d.i)! })).sort((p, q) => rows[q.i].top - rows[p.i].top);
  const stopsOf = (r: Ranked): Stop[] => SKILLS.filter((l) => r.o!.s[l.i] !== null && r.o!.s[l.i] !== undefined).map((l) => ({ i: l.i, x: X(r.o!.s[l.i]!), y: Y(l.i), v: r.o!.s[l.i]! }));
  const lines = useMemo(() => (pins ? { a: a && stopsOf(a), b: b && stopsOf(b), hot: follow && (blocks ? seatsOf(follow) : stopsOf(follow)) } : null), [!pins, a, b, follow, X, rows, blocks]); // eslint-disable-line react-hooks/exhaustive-deps
  // whoever was being followed when they were pinned has their line there already: it is not drawn twice
  const asked = useRef<string | null>(null);
  useEffect(() => { if (follow) asked.current = follow.key; else if (there && a) asked.current = a.key; }, [follow, there, a]);
  // in blocks the lines, the numbers and the counts are the picture's: each time it is drawn they are put where its posts are
  const strings = useRef<SVGGElement>(null);
  const seen = useRef<Now | null>(null);
  const two = !!b || (!!follow && !under);
  const ride = (now: Now) => {
    seen.current = now;
    if (!piles) return;
    for (const [r, t, marks] of [[a, 'a', now.first], [b, 'b', now.second]] as const) {
      const g = strings.current?.querySelector(`.thread.${t}`);
      if (!r || !g) continue;
      const pts = SKILLS.flatMap((_, i) => {
        if (scoreOf(r, i) === null) return [];
        const s = now.shelves[i];
        const mid = s.top + s.h / 2;
        const x = flat(marks[i].at) + (along(piles, marks[i].at) - flat(marks[i].at)) * now.up;
        const y = mid + (postTop(s) - mid) * now.up;
        const c = g.querySelector(`circle[data-i="${i}"]`);
        c?.setAttribute('cx', x.toFixed(1));
        c?.setAttribute('cy', y.toFixed(1));
        const v = g.querySelector(`text[data-i="${i}"]`);
        v?.setAttribute('y', (mid + (t === 'b' ? 13 : two ? -3 : 4)).toFixed(1));
        if (v) v.textContent = marks[i].at.toFixed(1);
        return [[x, y]];
      }).sort((p, q) => q[1] - p[1]);
      const d = pts.map((p, k) => `${k ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
      g.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
    }
    if (a) SKILLS.forEach((_, i) => {
      const el = words.current?.querySelector(`[data-n="${i}"]`);
      const v = scoreOf(a, i);
      if (!el) return;
      const n = above(ladder(board)[i], now.first[i].at);
      const text = v === null ? 'too few shots' : n ? `${n.toLocaleString('en-GB')} ahead` : Math.abs(now.first[i].at - v) < 0.005 && standing(board, a, i)!.level ? 'joint top' : 'top';
      if (el.textContent !== text) el.textContent = text;
    });
  };
  useLayoutEffect(() => { if (there && seen.current) ride(seen.current); });
  const top3 = useMemo(() => new Set(a && (solid || stood) ? best(board, a) : []), [a, board, solid, stood]);
  const values = (r: Ranked | null | undefined) => SKILLS.map((_, i) => (r ? scoreOf(r, i) : null));
  const [va, vb] = useMemo(() => [values(a), values(b)], [a, b]);
  const box = blocks && stage && heap && mine && Math.max(3, rise(stage, rows[mine.i], heap[mine.i], mostOf(heap)) + 1);
  const pw = w - L - R;
  const cx = L + pw / 2;
  const ph = y1 - y0;
  return (
    <div className={`fchart pchart${pins ? ' deep' : ''}${pins && follow ? ' asked' : ''}${open !== null ? ' open' : ''}${solid ? ' solid' : ''}`}>
      {pins && ways.length > 1 && (
        <div className="pitch-ways">
          <Segmented label="How the pitch is shown" value={way} options={(['dots', 'blocks', 'stand'] as const).filter((v) => ways.includes(v)).map((v) => ({ value: v, label: SAID[v] }))} onChange={setWay} />
          {way !== 'dots' && a && <button type="button" className="chip" aria-pressed={sorted} onClick={() => setSorted((s) => !s)}>Strongest first</button>}
        </div>
      )}
      {stood && Stand && a ? (
        <Stand w={w} board={board} a={a} b={b ?? null} order={order} open={open} setOpen={setOpen} name={(i) => press(SKILLS.find((l) => l.i === i)!)} by={by} out={dim} press={pins!.press} />
      ) : <>
      <div className="sheets">
      <svg width={w} height={H} aria-hidden="true">
        <g className="pbg">
          <rect x={L} y={y0} width={pw} height={ph} />
          <path d={`M${L} ${y0 + ph / 2}H${L + pw}`} />
          <circle cx={cx} cy={y0 + ph / 2} r={ph * 0.1} />
          {[0, 1].map((e) => (
            <g key={e}>
              <rect x={cx - pw * 0.296} y={e ? y1 - ph * 0.157 : y0} width={pw * 0.592} height={ph * 0.157} />
              <rect x={cx - pw * 0.135} y={e ? y1 - ph * 0.052 : y0} width={pw * 0.27} height={ph * 0.052} />
              <path className="goal" d={`M${cx - pw * 0.055} ${e ? y1 : y0}h${pw * 0.11}`} />
            </g>
          ))}
        </g>
        <line className="parity" x1={X(5)} x2={X(5)} y1={y0} y2={y1} />
        {SKILLS.map((l) => {
          const q = brush?.i === l.i ? [brush.a, brush.b] : keep?.[l.i] ? keep[l.i]!.map((v) => X(v)) : null;
          return q && <rect key={l.id} className="zoombox" x={q[0]} y={rows[l.i].top + 3} width={Math.max(1, q[1] - q[0])} height={rows[l.i].h - 6} />;
        })}
      </svg>
      {there && stage && heap && <Piles stage={stage} rows={heap} shelves={rows} up={solid} first={va} second={vb} rad={rad.one} pace={OPENS} onFrame={ride} onDown={() => setThere(false)} />}
      <div ref={layers} className="crowds" aria-hidden="true">
        {!there && crowds && SKILLS.map((l, k) => (
          <svg key={l.id} className={`crowd${open === l.i ? ' on' : ''}`} width={w} height={rows[l.i].h} viewBox={`0 ${-rows[l.i].h / 2} ${w} ${rows[l.i].h}`}><Dots dots={crowds[k]} rad={open === l.i ? rad.open : rad.one} many={dots.length >= MANY} out={dim} /></svg>
        ))}
      </div>
      <svg ref={svg} width={w} height={H} role={pins ? 'application' : 'img'} tabIndex={pins ? 0 : undefined} onKeyDown={pins && walk} onBlur={pins && (() => { point(null); peek.out(); })}
        aria-label={`Every score for ${board.length} players, from ball-winning at the bottom to finishing at the top.${a ? ` ${a.name}: ${SKILLS.map((l) => `${l.name} ${a.o!.s[l.i]?.toFixed(1) ?? 'none'}`).join(', ')}.` : ''}${pins ? ' The left and right arrows walk a row from player to player, up and down follow one to the next score, and Enter pins them.' : ''}`}
        onPointerDown={(e) => {
          dragged.current = false;
          finger.current = e.pointerType === 'touch';
          const [x, y] = at(e);
          if (setKeep && e.pointerType !== 'touch' && x > L) from.current = { x, i: rowAt(y) };
        }}
        onPointerMove={(e) => {
          const [x] = at(e);
          if (from.current) {
            if (!dragged.current && Math.abs(x - from.current.x) < 7) return;
            if (!dragged.current) svg.current?.setPointerCapture(e.pointerId);
            dragged.current = true;
            point(null);
            setBrush({ i: from.current.i, a: Math.min(x, from.current.x), b: Math.max(x, from.current.x) });
          } else {
            const d = pins && x < L ? null : near(e);
            point(d);
            if (!pins || e.pointerType === 'touch') return;
            if (d) ask(d, e);
            else if (x >= L || !(e.target as Element).classList.contains('rowname')) leave();
          }
        }}
        onPointerUp={() => {
          if (brush && setKeep) setKeep({ ...keep, [brush.i]: [Math.max(0, X.invert(brush.a)), Math.min(10, X.invert(brush.b))] });
          from.current = null;
          setBrush(null);
        }}
        onPointerLeave={() => { if (!from.current) { point(null); leave(); } }}
        onClick={(e) => {
          if (dragged.current) {
            dragged.current = false;
            return;
          }
          // a block in a closed row is too small for a finger: it opens the row, where they are five times as high
          if (blocks && finger.current && open === null) {
            const [x, y] = at(e);
            if (x >= L && y <= y1) setOpen(rowAt(y));
            return;
          }
          // a block can be a pixel high: whoever the label names is the one pressed
          const d = (blocks && !finger.current && mine) || near(e);
          if (d) (pins?.press ?? onSelect)(d.r.key);
        }}>
        <g ref={words}>
        {SKILLS.map((l) => (
          <text key={l.id} data-i={l.i} className={`rowname press${by === l.id ? ' on' : ''}${open === l.i ? ' opened' : ''}${pins && mine?.i === l.i ? ' asked' : ''}${top3.has(l.i) ? ' best' : ''}`} x={L - 10} textAnchor="end" aria-hidden="true" {...(pins && cards('pitch') && askScore(l.id, 'name'))}
            onClick={(e) => { e.stopPropagation(); press(l); }}>{l.name}</text>
        ))}
        {solid && a && SKILLS.map((l) => <text key={l.id} data-n={l.i} className={`ahead${top3.has(l.i) ? ' best' : ''}`} x={L - 10} textAnchor="end" opacity={0} aria-hidden="true" />)}
        </g>
        {there && (
          <g ref={strings} aria-hidden="true">
            {([[b, 'b'], [a, 'a']] as const).map(([r, t]) => r && (
              <g key={t} className={`thread ${t}`}>
                <g className="under" transform="translate(0 3)"><path /></g>
                <path className="line" />
                {SKILLS.map((l) => scoreOf(r, l.i) !== null && <circle key={l.id} data-i={l.i} className="mk" r={4.5} />)}
                {SKILLS.map((l) => scoreOf(r, l.i) !== null && <text key={l.id} data-i={l.i} className={`v${t === 'a' && top3.has(l.i) && !two ? ' best' : ''}`} x={w - R + 6} />)}
              </g>
            ))}
            {follow && !under && !b && SKILLS.map((l) => scoreOf(follow, l.i) !== null && (open === null || open === l.i) && <text key={l.id} className="v b" x={w - R + 6} y={Y(l.i) + 13}>{scoreOf(follow, l.i)!.toFixed(1)}</text>)}
          </g>
        )}
        {there && follow && lines?.hot && <Thread key="passing" who={follow.key} stops={lines.hot} tone="hot" under={under} on={mine?.r.key === follow.key ? mine.i : null} />}
        {pins && lines && !there && (
          <>
            {a && lines.a && <Thread key={held ? 'a' : 'lead'} who={a.key} stops={lines.a} tone="a" draws={held && asked.current !== a.key} back={!held && !!follow} on={mine?.r.key === a.key ? mine.i : null}
              words={!held && follow ? undefined : { x: w - R + 6, dy: b || follow ? -3 : 4 }} />}
            {b && lines.b && <Thread key="b" who={b.key} stops={lines.b} tone="b" draws={asked.current !== b.key} on={mine?.r.key === b.key ? mine.i : null} words={{ x: w - R + 6, dy: 13 }} />}
            {follow && lines.hot && <Thread key={held ? 'passing' : 'asked'} who={follow.key} stops={lines.hot} tone={held ? 'hot' : 'a'} under={under} on={mine?.r.key === follow.key ? mine.i : null}
              words={b || under ? undefined : { x: w - R + 6, dy: held ? 13 : 4 }} />}
          </>
        )}
        {!pins && follow && <path className="run hot" d={line(follow)} />}
        {!pins && marks.map(([r, t]) => <path key={t} className={`run ${t}`} d={line(r)} />)}
        {!pins && marks.map(([r, t], k) => SKILLS.map((l) => {
          const v = r.o!.s[l.i];
          if (v === null || v === undefined) return null;
          const two = marks.length > 1;
          return (
            <g key={`${t}${l.i}`} aria-hidden="true">
              <circle className={`mk ${t}`} cx={X(v)} cy={Y(l.i)} r={5.5} />
              <text className={`v ${t}`} x={w - R + 6} y={Y(l.i) + (two ? (k ? -3 : 13) : 4)}>{v.toFixed(1)}</text>
            </g>
          );
        }))}
        {mine && (box
          ? <rect className="hover block" x={mine.x - piles!.col / 2 - 1.5} y={mine.y - box / 2 - 1} width={piles!.col + 3} height={box + 2} />
          : <circle className="hover" cx={mine.x} cy={mine.y} r={6} />)}
        <g className="axis" aria-hidden="true">
          <text x={X(0)} y={H - 8}>lowest</text>
          <text x={X(5)} y={H - 8} textAnchor="middle">average</text>
          <text x={X(10)} y={H - 8} textAnchor="end">highest</text>
        </g>
      </svg>
      </div>
      {pins && <p className="sr" role="status">{said}</p>}
      {mine && !(pins && cards('pitch')) && (
        <Tip x={mine.x} y={mine.y} w={w}>
          <p className="tip-name">{mine.r.name}</p>
          <p className="tip-sub">{mine.r.squad} · {mine.r.league}</p>
          <p className="tip-nums num">{SKILLS.find((l) => l.i === mine.i)!.name} {mine.r.o!.s[mine.i]!.toFixed(1)} · overall {mine.r.all?.toFixed(1)}</p>
        </Tip>
      )}
      </>}
      {(solid || stood) && a && open !== null && <PitchPlace board={board} r={a} i={open} />}
      {setKeep && (Object.keys(keep ?? {}).length > 0 ? (
        <div className="namechips keepchips">
          {SKILLS.filter((l) => keep![l.i]).map((l) => (
            <button key={l.id} type="button" className="chip" aria-pressed="true" aria-label={`${l.name} from ${keep![l.i]![0].toFixed(1)} to ${keep![l.i]![1].toFixed(1)}. Remove`}
              onClick={() => {
                const n = { ...keep };
                delete n[l.i];
                setKeep(n);
              }}>{l.name} {keep![l.i]![0].toFixed(1)}–{keep![l.i]![1].toFixed(1)} <span aria-hidden="true">×</span></button>
          ))}
          <button type="button" className="chip" onClick={() => setKeep({})}>Clear</button>
        </div>
      ) : stood ? <p className="hint">Drag it to turn it. Press a score’s name to rank by it and open its row; press it again to close the row. To keep only the players in a stretch, drag along a row in {ways.includes('blocks') ? 'Blocks' : 'Dots'}.</p>
        : <p className="hint">Drag along a row to keep only the players in that stretch. Press a score’s name to rank by it and open its row; press it again to close the row{pins && !narrow && cards('pitch') ? ', or point at it to see what it is made of' : ''}.</p>)}
    </div>
  );
}

type Shape = { id: string; label: string; values: number[]; tone: 'gold' | 'ink' | 'median' };
/** The scores as a shape: FES's radar, a corner for each. */
export function Hex({ series, size = 280, guest, asks }: {
  series: Shape[]; size?: number;
  /** Somebody passing through, laid over the others: their seven scores, by score. */
  guest?: readonly number[] | null;
  /** The page has cards: pointing at a score brings what it is made of. */
  asks?: boolean;
}) {
  const S = 46;
  const c = size / 2;
  const Rr = c - 36;
  const n = SKILLS.length;
  const pt = (k: number, v: number) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / n;
    const r = Rr * Math.max(0, Math.min(1, (Number.isFinite(v) ? v : 0) / 10));
    return [c + Math.cos(a) * r, c + Math.sin(a) * r] as const;
  };
  const [part, setPart] = useState<number | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const shown = series.filter((s) => !off.has(s.id));
  const wedge = (k: number) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / n;
    const far = Rr + 34;
    const p = [a - Math.PI / n, a + Math.PI / n].map((q) => `${c + Math.cos(q) * far} ${c + Math.sin(q) * far}`);
    return `M ${c} ${c} L ${p[0]} L ${p[1]} Z`;
  };
  const num = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const over = useRef<SVGPolygonElement>(null);
  // it goes from one player's shape to the next. A score they do not have is left on the straight line between its neighbours, as it is for everybody else
  const corners = guest && SKILLS.map((l, k) => {
    const [i, j] = [guest[l.i], [guest[SKILLS[(k + n - 1) % n].i], guest[SKILLS[(k + 1) % n].i]]];
    if (Number.isFinite(i)) return pt(k, i);
    const [p, q] = [pt((k + n - 1) % n, j[0]), pt((k + 1) % n, j[1])];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
  });
  useFollow(corners ? corners.flat() : null, (at) => over.current?.setAttribute('points', at.map((v) => v.toFixed(1)).join(' ')));
  return (
    <figure className="radar" data-line={asks ? '' : undefined}>
      <svg width={size + 2 * S} viewBox={`${-S} 0 ${size + 2 * S} ${size}`} role="img" onPointerLeave={() => setPart(null)}
        aria-label={series.map((s) => `${s.label}: ${SKILLS.map((l) => `${l.name} ${num(s.values[l.i])}`).join(', ')}`).join('. ')}>
        <g className="rings" aria-hidden="true">
          {[2.5, 5, 7.5, 10].map((f) => <polygon key={f} points={SKILLS.map((_, k) => pt(k, f).join(',')).join(' ')} />)}
          {SKILLS.map((_, k) => <line key={k} className={part === k ? 'on' : undefined} x1={c} y1={c} x2={pt(k, 10)[0]} y2={pt(k, 10)[1]} />)}
        </g>
        {shown.map((s, i) => <polygon key={s.id} className={`shape ${s.tone}`} points={SKILLS.map((l, k) => (Number.isFinite(s.values[l.i]) ? pt(k, s.values[l.i]).join(',') : '')).filter(Boolean).join(' ')} style={{ animationDelay: `${i * 140}ms` }} />)}
        {shown.filter((s) => s.tone !== 'median').map((s) => SKILLS.map((l, k) => Number.isFinite(s.values[l.i]) && <circle key={`${s.id}${k}`} className={`vtx ${s.tone}`} cx={pt(k, s.values[l.i])[0]} cy={pt(k, s.values[l.i])[1]} r={part === k ? 5 : 2.6} />))}
        {corners && <polygon ref={over} className="guest" aria-hidden="true" />}
        <g className="axis" aria-hidden="true">
          {SKILLS.map((l, k) => {
            const [x, y] = pt(k, 10);
            const side = k === 0 || k === n / 2 ? 'middle' : k < n / 2 ? 'start' : 'end';
            return <text key={l.id} x={x + (side === 'start' ? 8 : side === 'end' ? -8 : 0)} y={k === 0 ? y - 10 : k === n / 2 ? y + 18 : y + 4} textAnchor={side} className={part === k ? 'on' : undefined}>{l.name}</text>;
          })}
        </g>
        <g aria-hidden="true">{SKILLS.map((l, k) => <path key={l.id} className="wedge" d={wedge(k)} onPointerEnter={() => setPart(k)} onClick={() => setPart(k)} {...(asks && askScore(l.id, 'line'))} />)}</g>
      </svg>
      <p className="radar-read num" aria-live="polite">
        {part === null ? <span className="muted">Point at a score to read it</span>
          : <><b>{SKILLS[part].name}</b>{shown.map((s) => <span key={s.id}><i className={`k-${s.tone}`} />{num(s.values[SKILLS[part].i])}</span>)}</>}
      </p>
      <div className="chart-key keys" role="group" aria-label="Show or hide a shape">
        {series.map((s) => (
          <button key={s.id} type="button" aria-pressed={!off.has(s.id)} className={off.has(s.id) ? 'off' : undefined}
            onClick={() => setOff((o) => {
              const q = new Set(o);
              if (q.has(s.id)) q.delete(s.id);
              else if (q.size < series.length - 1) q.add(s.id);
              return q;
            })}><i className={`k-${s.tone}`} />{s.label}</button>
        ))}
      </div>
    </figure>
  );
}
