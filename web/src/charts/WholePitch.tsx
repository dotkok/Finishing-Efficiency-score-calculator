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
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import type { LensId } from '../out.ts';
import { SKILLS } from '../out.ts';
import { useFollow } from '../spatial/components/useFollow.ts';
import { Tip } from './kit.tsx';
import { cards } from '../ui/cards.ts';
import { askPlayer, askScore, leave, peek } from '../ui/preview/peek.ts';
import type { Spot } from './link.ts';
import { easeHot, setHot, useHot, useSpot } from './link.ts';
import type { Stop } from './Thread.tsx';
import { OPENS, Thread } from './Thread.tsx';
import './whole.css';

export type Keep = Partial<Record<number, [number, number]>>;
export const kept = (r: Ranked, k: Keep) => Object.entries(k).every(([i, q]) => {
  const v = r.o?.s[Number(i)];
  return !q || (v !== null && v !== undefined && v >= q[0] && v <= q[1]);
});

interface Dot { r: Ranked; i: number; x: number; y: number; /** From the middle of its row. */ dy: number }

export function dodge(xs: number[], rad: number): number[] {
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const ys = xs.map(() => 0);
  const put: number[] = [];
  const d = rad * 2 + 0.5;
  for (const i of order) {
    const near = put.filter((j) => xs[i] - xs[j] < d);
    const c = [0];
    near.forEach((j) => {
      const y = Math.sqrt(Math.max(0, d * d - (xs[i] - xs[j]) ** 2));
      c.push(ys[j] + y, ys[j] - y);
    });
    c.sort((m, n) => Math.abs(m) - Math.abs(n));
    ys[i] = c.find((y) => near.every((j) => (xs[i] - xs[j]) ** 2 + (y - ys[j]) ** 2 >= (d - 1e-6) ** 2)) ?? 0;
    put.push(i);
    if (put.length > 60) put.shift();
  }
  return ys;
}

/** This many dots and more are drawn as a few strokes: a page cannot carry eight thousand circles. */
const MANY = 3500;
/** Dots as one line: each is a stroke too short to see, with round ends. */
const run = (ds: Dot[]) => ds.map((p) => `M${p.x.toFixed(1)} ${p.dy.toFixed(1)}h.01`).join('');
/** A row that is open is this many times as tall as it was. */
const OPEN = 2.6;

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
  const X = useMemo(() => scaleLinear().domain([0, 10]).range([L + 8, w - R - 8]), [w, L]);
  /** The row that has been opened, by its score. */
  const [open, setOpen] = useState<number | null>(null);
  // ranking by another score, wherever that is asked, opens its row in place of the one that is open
  useEffect(() => setOpen((o) => (o === null ? null : SKILLS.find((l) => l.id === by)?.i ?? null)), [by]);
  /** Each row's top and height, by its score. Whole pixels: the crowds are pictures laid in place, and half a pixel blurs them. */
  const rows = useMemo(() => {
    const big = Math.round(rh * OPEN);
    const out: { top: number; h: number }[] = [];
    let at = y0;
    for (let k = SKILLS.length - 1; k >= 0; k--) {
      const i = SKILLS[k].i;
      const left = y1 - at;
      const more = open !== null && open < i;
      const h = k === 0 ? left : i === open ? big : Math.round(open === null ? left / (k + 1) : (left - (more ? big : 0)) / (k + (more ? 0 : 1)));
      out[i] = { top: at, h };
      at += h;
    }
    return out;
  }, [open, rh, y0, y1]);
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
  const dots = useMemo(() => {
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
  }, [board, X, rad, rows]);
  const crowds = useMemo(() => SKILLS.map((l) => dots.filter((d) => d.i === l.i)), [dots]);
  // the rows open and close as one: each crowd is a picture that is stretched on its way, and every name rides with its row
  const layers = useRef<HTMLDivElement>(null);
  const words = useRef<SVGGElement>(null);
  useFollow(rows.map((r) => r.h), (hs) => {
    let at = y0;
    for (let k = SKILLS.length - 1; k >= 0; k--) {
      const { i } = SKILLS[k];
      const el = layers.current?.children[k] as SVGElement | undefined;
      if (el) el.style.transform = `translate3d(0, ${at.toFixed(2)}px, 0) scaleY(${(hs[i] / rows[i].h).toFixed(4)})`;
      words.current?.querySelector(`[data-i="${i}"]`)?.setAttribute('y', (at + hs[i] / 2 + 4).toFixed(2));
      at += hs[i];
    }
  }, OPENS); // eslint-disable-line react-hooks/exhaustive-deps
  const del = useMemo(() => Delaunay.from(dots, (d: Dot) => d.x, (d: Dot) => d.y), [dots]);
  const dim = useMemo(() => (r: Ranked) => (!!spot && !spot.has(r.key)) || (!!keep && !kept(r, keep)), [spot, keep]);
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
  const rowAt = (y: number) => SKILLS.find((l) => y >= rows[l.i].top)?.i ?? SKILLS[0].i;
  const press = (l: (typeof SKILLS)[number]) => {
    setBy?.(l.id);
    setOpen((o) => (o === l.i ? null : l.i));
  };
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    if (!dots.length) return null;
    const [x, y] = at(e);
    const d = dots[del.find(x, y)];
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
      for (let i = d.i + go[1]; i >= 0 && i < SKILLS.length; i += go[1]) {
        const p = dots.find((q) => q.i === i && q.r === d!.r);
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
  const stopsOf = (r: Ranked): Stop[] => SKILLS.filter((l) => r.o!.s[l.i] !== null && r.o!.s[l.i] !== undefined).map((l) => ({ i: l.i, x: X(r.o!.s[l.i]!), y: Y(l.i), v: r.o!.s[l.i]! }));
  const lines = useMemo(() => (pins ? { a: a && stopsOf(a), b: b && stopsOf(b), hot: follow && stopsOf(follow) } : null), [!pins, a, b, follow, X, rows]); // eslint-disable-line react-hooks/exhaustive-deps
  // whoever was being followed when they were pinned has their line there already: it is not drawn twice
  const asked = useRef<string | null>(null);
  useEffect(() => { if (follow) asked.current = follow.key; }, [follow]);
  const pw = w - L - R;
  const cx = L + pw / 2;
  const ph = y1 - y0;
  return (
    <div className={`fchart pchart${pins ? ' deep' : ''}${pins && follow ? ' asked' : ''}${open !== null ? ' open' : ''}`}>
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
      <div ref={layers} className="crowds" aria-hidden="true">
        {SKILLS.map((l, k) => (
          <svg key={l.id} className={`crowd${open === l.i ? ' on' : ''}`} width={w} height={rows[l.i].h} viewBox={`0 ${-rows[l.i].h / 2} ${w} ${rows[l.i].h}`}><Dots dots={crowds[k]} rad={open === l.i ? rad.open : rad.one} many={dots.length >= MANY} out={dim} /></svg>
        ))}
      </div>
      <svg ref={svg} width={w} height={H} role={pins ? 'application' : 'img'} tabIndex={pins ? 0 : undefined} onKeyDown={pins && walk} onBlur={pins && (() => { point(null); peek.out(); })}
        aria-label={`Every score for ${board.length} players, from ball-winning at the bottom to finishing at the top.${a ? ` ${a.name}: ${SKILLS.map((l) => `${l.name} ${a.o!.s[l.i]?.toFixed(1) ?? 'none'}`).join(', ')}.` : ''}${pins ? ' The left and right arrows walk a row from player to player, up and down follow one to the next score, and Enter pins them.' : ''}`}
        onPointerDown={(e) => {
          dragged.current = false;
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
          const d = near(e);
          if (d) (pins?.press ?? onSelect)(d.r.key);
        }}>
        <g ref={words}>
        {SKILLS.map((l) => (
          <text key={l.id} data-i={l.i} className={`rowname press${by === l.id ? ' on' : ''}${open === l.i ? ' opened' : ''}${pins && mine?.i === l.i ? ' asked' : ''}`} x={L - 10} textAnchor="end" aria-hidden="true" {...(pins && cards('pitch') && askScore(l.id, 'name'))}
            onClick={(e) => { e.stopPropagation(); press(l); }}>{l.name}</text>
        ))}
        </g>
        {pins && lines && (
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
        {mine && <circle className="hover" cx={mine.x} cy={mine.y} r={6} />}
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
      ) : <p className="hint">Drag along a row to keep only the players in that stretch. Press a score’s name to rank by it and open its row; press it again to close the row{pins && !narrow && cards('pitch') ? ', or point at it to see what it is made of' : ''}.</p>)}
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
