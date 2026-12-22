/**
 * Two players, drawn (2026-12-09, Compare). Player A is always gold and on the
 * left, player B always ink and on the right; the one ahead on a line is
 * bright and the other steps back, so colour says who and weight says ahead.
 * - DuelBars: a tug of war per measure. A bar is as long as the value is far
 *   along the field's own range, so every line reads on one scale.
 * - FieldStrips: the same measures as dumbbells among every player in view.
 *   Point at anyone and they light up in all the strips; press to bring them
 *   in as player B.
 * - DuelTable: the numbers alone, with each player's place in the field.
 * - Race: the season as two running totals, by date or by shot.
 * Every measure says what kind of number it is (ui/Unit.tsx): per 90, the
 * season's total, a share.
 */
import { useMemo, useRef, useState } from 'react';
import { line, curveStepAfter, scaleLinear, scaleUtc } from 'd3';
import type { Shot } from '../data.ts';
import type { Ranked } from '../model.ts';
import { fmt, ord } from '../ui/primitives.tsx';
import { byDate } from '../ui/ShotMap.tsx';
import { UnitTag } from '../ui/Unit.tsx';
import { median, Tip } from './kit.tsx';
import { setHot, useHot } from './link.ts';
import type { Measure } from './measures.ts';
import { cards } from '../ui/cards.ts';
import { askScore } from '../ui/preview/peek.ts';
import type { LensId } from '../out.ts';

export interface Line {
  m: Measure;
  a: number;
  b: number;
  /** Where each stands in the field, 0 (its lowest) to 1 (its highest). */
  na: number;
  nb: number;
  /** Place in the field on this measure. */
  ra: number;
  rb: number;
  /** Out of how many: each one's own position where the two differ. */
  n: number;
  nOfB: number;
  /** -1 = A ahead, 1 = B ahead, 0 = level or not a contest. */
  lead: -1 | 0 | 1;
  /** Counts towards who leads (minutes played does not). */
  counts: boolean;
}

/** One position's players on a measure; everyone where there are no positions (FES). */
const kin = (board: readonly Ranked[], p: Ranked) => board.filter((r) => r.o?.role === p.o?.role);
/**
 * Both players on each measure, against the field they were scored in. Two
 * from different positions share the field the bars run across, and each has
 * their place among their own.
 */
export function linesFor(ms: readonly Measure[], board: readonly Ranked[], A: Ranked, B: Ranked): Line[] {
  const [ofA, ofB] = [kin(board, A), kin(board, B)];
  const out: Line[] = [];
  for (const m of ms) {
    const [a, b] = [m.get(A), m.get(B)];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    const vals = board.map(m.get).filter(Number.isFinite);
    const lo = m.dom ? m.dom[0] : Math.min(0, ...vals);
    const hi = m.dom ? m.dom[1] : Math.max(...vals);
    const at = (v: number) => (hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0);
    const counts = !['min', 'gt', 'at', 'dt', 'ax', 'exp', 'poss'].includes(m.id);
    // level when they read the same, whatever the unseen decimals say
    const lead = !counts || m.f(a) === m.f(b) ? 0 : (m.low ? a < b : a > b) ? -1 : 1;
    const place = (rs: readonly Ranked[], x: number) => {
      const own = rs.map(m.get).filter(Number.isFinite);
      return [1 + own.filter((v) => (m.low ? v < x : v > x)).length, own.length];
    };
    const [[ra, n], [rb, nOfB]] = [place(ofA, a), place(ofB, b)];
    out.push({ m, a, b, na: at(a), nb: at(b), ra, rb, n, nOfB, lead, counts });
  }
  return out;
}

const side = (l: Line, who: -1 | 1) => (l.lead === who ? ' up' : l.lead === 0 ? '' : ' down');

/** Pressing a score's name shows the numbers behind it, beside the scores. */
export interface PickLine { on: string; set: (id: string) => void }
const Name = ({ l, text, pick }: { l: Line; text: string; pick?: PickLine }) => (pick
  ? <button type="button" className="pickline" aria-pressed={pick.on === l.m.id} aria-label={`${text}: show its numbers`} {...(cards('compare-scores') && askScore(l.m.id.slice(2) as LensId, 'line'))} onClick={() => pick.set(l.m.id)}>{text}</button>
  : <>{text}</>);

export function DuelBars({ lines, A, B, pick }: { lines: readonly Line[]; A: Ranked; B: Ranked; pick?: PickLine }) {
  return (
    <ul className="duel-bars">
      {lines.map((l, k) => (
        <li key={l.m.id} data-flip={l.m.id} data-line style={{ '--k': k } as React.CSSProperties}>
          <span className={`v a${side(l, -1)}`}><b className="num">{l.m.f(l.a)}</b><i className="num" title={`${ord(l.ra)} of ${l.n} in this view`}>{ord(l.ra)}</i></span>
          <span className="label"><Name l={l} text={l.m.short} pick={pick} />{!pick && <UnitTag m={l.m} who={[A, B]} />}</span>
          <span className={`v b${side(l, 1)}`}><i className="num" title={`${ord(l.rb)} of ${l.nOfB} in this view`}>{ord(l.rb)}</i><b className="num">{l.m.f(l.b)}</b></span>
          <span className="track a" aria-hidden="true"><span className={side(l, -1).trim()} style={{ width: `${l.na * 100}%` }} /></span>
          <span className="track b" aria-hidden="true"><span className={side(l, 1).trim()} style={{ width: `${l.nb * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

export function DuelTable({ lines, A, B, caption, pick }: { lines: readonly Line[]; A: Ranked; B: Ranked; caption: string; pick?: PickLine }) {
  return (
    <div className="duel-table">
      <table className="cmp-table">
        <caption className="sr">{caption}</caption>
        <thead>
          <tr><th scope="col" className="r">{A.name}</th><th scope="col"><span className="sr">Measure</span></th><th scope="col" className="l">{B.name}</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.m.id} data-flip={l.m.id} data-line>
              <td className={`r num${l.lead < 0 ? ' win' : ''}`}><i className="pl">{ord(l.ra)}</i>{l.m.f(l.a)}</td>
              <th scope="row"><Name l={l} text={l.m.short} pick={pick} />{!pick && <UnitTag m={l.m} who={[A, B]} />}</th>
              <td className={`l num${l.lead > 0 ? ' win' : ''}`}>{l.m.f(l.b)}<i className="pl">{ord(l.rb)}</i></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── against the field ───────────────────────────────────────────────────

export function FieldStrips({ w, lines, board, A, B, onPick, pick }: {
  w: number; lines: readonly Line[]; board: readonly Ranked[]; A: Ranked; B: Ranked; onPick: (key: string) => void; pick?: PickLine;
}) {
  const narrow = w < 440;
  const sw = narrow ? w : w - 148 - 124;
  return (
    <ul className={`strips${narrow ? ' narrow' : ''}`} onPointerLeave={() => setHot(null)}>
      {lines.map((l) => <Strip key={l.m.id} l={l} w={sw} board={board} A={A} B={B} onPick={onPick} pick={pick} />)}
    </ul>
  );
}

function Strip({ l, w, board, A, B, onPick, pick }: {
  l: Line; w: number; board: readonly Ranked[]; A: Ranked; B: Ranked; onPick: (key: string) => void; pick?: PickLine;
}) {
  const H = 30;
  const { m } = l;
  const field = useMemo(() => board.map((r) => ({ r, v: m.get(r) })).filter((x) => Number.isFinite(x.v)), [board, m]);
  const x = useMemo(() => {
    const vals = field.map((f) => f.v);
    return scaleLinear().domain(m.dom ?? [Math.min(0, ...vals), Math.max(...vals)]).range([7, w - 7]);
  }, [field, m, w]);
  const ticks = useMemo(() => field.map((f) => `M ${x(f.v).toFixed(1)} 9 v 12`).join(' '), [field, x]);
  const med = median(field.map((f) => f.v));
  const hot = useHot();
  const [mine, setMine] = useState(false);
  const h = hot ? field.find((f) => f.r.key === hot) : undefined;
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    const px = e.clientX - (e.currentTarget as SVGElement).getBoundingClientRect().left;
    let best = field[0];
    // a tie goes to the two being compared, then to the better player
    for (const f of field) {
      const d = Math.abs(x(f.v) - px) - (f.r.key === A.key || f.r.key === B.key ? 4 : 0);
      const b = Math.abs(x(best.v) - px) - (best.r.key === A.key || best.r.key === B.key ? 4 : 0);
      if (d < b - 1e-9) best = f;
    }
    return best;
  };
  const other = h && h.r.key !== A.key && h.r.key !== B.key;
  return (
    <li className="strip-row" data-flip={m.id} data-line>
      <span className="l"><Name l={l} text={pick ? m.short : m.label} pick={pick} />{!pick && <UnitTag m={m} who={[A, B]} />}</span>
      <span className="plot">
        <svg width={w} height={H} role="img" onPointerMove={(e) => { setMine(true); setHot(near(e)?.r.key ?? null); }}
          onPointerLeave={() => { setMine(false); setHot(null); }}
          onClick={(e) => { const f = near(e); if (f && f.r.key !== A.key && f.r.key !== B.key) onPick(f.r.key); }}
          aria-label={`${m.label}: ${A.name} ${m.f(l.a)}, ${ord(l.ra)} of ${l.n}; ${B.name} ${m.f(l.b)}, ${ord(l.rb)} of ${l.nOfB}. The middle of the field is ${m.f(med)}.`}>
          <line className="base" x1={7} x2={w - 7} y1={15} y2={15} />
          <path className="ticks" d={ticks} />
          <line className="med" x1={x(med)} x2={x(med)} y1={4} y2={26} />
          <line className="bell" x1={x(l.a)} x2={x(l.b)} y1={15} y2={15} />
          <circle className="b" cx={x(l.b)} cy={15} r={6.5} />
          <circle className="a" cx={x(l.a)} cy={15} r={6.5} />
          {other && <circle className="hot" cx={x(h.v)} cy={15} r={5} />}
        </svg>
        {h && mine && (
          <Tip x={x(h.v)} y={46} w={w}>
            <p className="tip-name">{h.r.name}</p>
            <p className="tip-sub">{h.r.squad} · {h.r.league}</p>
            <p className="tip-nums num">{m.short} {m.f(h.v)} · {ord(1 + field.filter((f) => f.r.o?.role === h.r.o?.role && f.v > h.v).length)} of {field.filter((f) => f.r.o?.role === h.r.o?.role).length}</p>
            {other && <p className="tip-sub">Press to compare with {A.name}</p>}
          </Tip>
        )}
      </span>
      <span className="vs-vals">
        <span className={`num${side(l, -1)}`}><i className="k-a" />{m.f(l.a)}</span>
        <span className={`num${side(l, 1)}`}><i className="k-b" />{m.f(l.b)}</span>
      </span>
    </li>
  );
}

// ── the race ────────────────────────────────────────────────────────────

export type RaceY = 'g' | 'x' | 'd';
export type RaceX = 'date' | 'shots';
interface Step { t: number; n: number; g: number; x: number; d: number; goal: boolean }

const DAY = 86400000;
const dayMs = (s: Shot) => Date.parse(`${s.date.slice(0, 10)}T00:00:00Z`);
const dayText = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function steps(shots: readonly Shot[]): Step[] {
  let g = 0;
  let x = 0;
  return [...shots].sort(byDate).map((s, i) => {
    const goal = s.outcome === 'goal';
    g += goal ? 1 : 0;
    x += Number(s.xG) || 0;
    return { t: dayMs(s), n: i + 1, g, x, d: g - x, goal };
  });
}

const Y_NAME: Record<RaceY, string> = { g: 'Goals', x: 'xG', d: 'Goals − xG' };
const sayY = (y: RaceY, v: number) => (y === 'g' ? String(v) : y === 'x' ? v.toFixed(1) : fmt.signed(v));

export function Race({ w, a, b, names, y, by }: {
  w: number; a: readonly Shot[]; b: readonly Shot[]; names: [string, string]; y: RaceY; by: RaceX;
}) {
  const wide = w >= 560;
  const H = wide ? 300 : 250;
  const m = { t: 16, r: wide ? 128 : 46, b: 32, l: 38 };
  const A = useMemo(() => steps(a), [a]);
  const B = useMemo(() => steps(b), [b]);
  const at = (s: Step) => (by === 'date' ? s.t : s.n);
  const both = [...A, ...B];
  const lo = by === 'date' ? Math.min(...both.map((s) => s.t)) - DAY : 0;
  const hi = by === 'date' ? Math.max(...both.map((s) => s.t)) + DAY : Math.max(1, ...both.map((s) => s.n));
  const sx = by === 'date' ? scaleUtc().domain([lo, hi]).range([m.l, w - m.r]) : scaleLinear().domain([lo, hi]).range([m.l, w - m.r]);
  const ys = both.map((s) => s[y]);
  const sy = scaleLinear().domain([Math.min(0, ...ys), Math.max(1, ...ys)]).nice(5).range([H - m.b, m.t]);
  // every moment either of them shot, for the pointer and the arrow keys to land on
  const stops = useMemo(() => [...new Set(both.map(at))].sort((p, q) => p - q), [A, B, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cur, setCur] = useState<number | null>(null);
  const now = cur !== null && cur < stops.length ? stops[cur] : null;
  const upTo = (s: Step[], t: number) => {
    let hit: Step | null = null;
    for (const p of s) if (at(p) <= t) hit = p;
    return hit;
  };
  const path = (s: Step[]) => {
    const pts: [number, number][] = [[lo, 0], ...s.map((p) => [at(p), p[y]] as [number, number])];
    // by date, the line runs on to the last day anyone played
    if (by === 'date' && s.length) pts.push([hi, s[s.length - 1][y]]);
    return line().x((p: [number, number]) => sx(p[0])).y((p: [number, number]) => sy(p[1])).curve(curveStepAfter)(pts) ?? '';
  };
  const ends = [A, B].map((s) => {
    const l = s[s.length - 1];
    return { v: l ? l[y] : 0, x: sx(by === 'date' ? hi : l ? l.n : 0), y: sy(l ? l[y] : 0) };
  });
  // two names ending at the same height step apart
  const dy = [0, 0];
  if (Math.abs(ends[0].y - ends[1].y) < 15 && (by === 'date' || Math.abs(ends[0].x - ends[1].x) < 90)) {
    const up = ends[0].y <= ends[1].y ? 0 : 1;
    const push = (15 - Math.abs(ends[0].y - ends[1].y)) / 2;
    dy[up] = -push;
    dy[1 - up] = push;
  }
  const svg = useRef<SVGSVGElement>(null);
  const point = (e: React.PointerEvent) => {
    const px = e.clientX - svg.current!.getBoundingClientRect().left;
    let best = 0;
    stops.forEach((s, i) => {
      if (Math.abs(sx(s) - px) < Math.abs(sx(stops[best]) - px)) best = i;
    });
    setCur(best);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setCur(null);
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setCur((c) => (c === null ? (e.key === 'ArrowRight' ? 0 : stops.length - 1) : Math.max(0, Math.min(stops.length - 1, c + (e.key === 'ArrowRight' ? 1 : -1)))));
    }
  };
  const pa = now !== null ? upTo(A, now) : null;
  const pb = now !== null ? upTo(B, now) : null;
  const gap = (pa?.[y] ?? 0) - (pb?.[y] ?? 0);
  const ahead = now === null ? '' : sayY(y, Math.abs(gap)) === sayY(y, 0) || Math.abs(gap) < 0.05 ? 'Level' : `${gap > 0 ? names[0] : names[1]} ahead by ${y === 'g' ? Math.abs(gap) : Math.abs(gap).toFixed(1)}`;
  const scored = (s: Step[]) => (by === 'date' && now !== null ? s.filter((p) => p.t === now && p.goal).length : 0);
  return (
    <figure className="fchart race">
      <svg ref={svg} width={w} height={H} role="application" tabIndex={0} onPointerMove={point} onPointerDown={point}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') setCur(null); }} onKeyDown={key} onBlur={() => setCur(null)}
        aria-label={`${Y_NAME[y]} as the season went, ${by === 'date' ? 'by date' : 'by shot'}. ${names[0]} ends on ${sayY(y, ends[0].v)} from ${A.length} shots, ${names[1]} on ${sayY(y, ends[1].v)} from ${B.length}. The left and right arrow keys read it.`}>
        <g className="grid" aria-hidden="true">{sy.ticks(5).map((t: number) => <line key={t} className={t === 0 && y === 'd' ? 'zero' : undefined} x1={m.l} x2={w - m.r} y1={sy(t)} y2={sy(t)} />)}</g>
        <g className="axis" aria-hidden="true">
          {sy.ticks(5).map((t: number) => <text key={t} x={m.l - 8} y={sy(t) + 4} textAnchor="end">{y === 'd' && t > 0 ? `+${t}` : t}</text>)}
          {by === 'date'
            ? scaleUtc().domain([lo, hi]).ticks(wide ? 6 : 4).map((d: Date) => <text key={+d} x={sx(+d)} y={H - 12} textAnchor="middle">{d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC', ...(d.getUTCDate() > 1 ? { day: 'numeric' } : {}) })}</text>)
            : scaleLinear().domain([lo, hi]).ticks(wide ? 6 : 4).map((t: number) => <text key={t} x={sx(t)} y={H - 12} textAnchor="middle">{t === 0 ? '0 shots' : t}</text>)}
        </g>
        {now !== null && <line className="cursor" x1={sx(now)} x2={sx(now)} y1={m.t} y2={H - m.b} aria-hidden="true" />}
        <path className="run b draw" pathLength={1} d={path(B)} />
        <path className="run a draw" pathLength={1} d={path(A)} />
        {y === 'g' && [B, A].map((s, k) => (
          <g key={k} className={`goals ${k ? 'a' : 'b'}`} aria-hidden="true">
            {s.filter((p) => p.goal).map((p) => <circle key={p.n} cx={sx(at(p))} cy={sy(p.g)} r={2.5} />)}
          </g>
        ))}
        {now === null && ends.map((e, k) => (
          <text key={k} className={`endlabel ${k ? 'b' : 'a'}`} x={e.x + 8} y={e.y + 4 + dy[k]} aria-hidden="true">
            {sayY(y, e.v)}{wide ? ` ${short(names[k])}` : ''}
          </text>
        ))}
        {now !== null && (
          <g aria-hidden="true">
            <circle className="dot b" cx={sx(now)} cy={sy(pb?.[y] ?? 0)} r={5} />
            <circle className="dot a" cx={sx(now)} cy={sy(pa?.[y] ?? 0)} r={5} />
          </g>
        )}
      </svg>
      {now !== null && (
        <Tip x={sx(now)} y={m.t + 76} w={w}>
          <p className="tip-name">{by === 'date' ? dayText(now) : `After ${now} ${now === 1 ? 'shot' : 'shots'}`}</p>
          {([[names[0], pa, A, 'k-a'], [names[1], pb, B, 'k-b']] as const).map(([name, p, s, kc]) => (
            <p key={name} className="tip-row"><i className={kc} /><span>{name}</span><b className="num">{sayY(y, p?.[y] ?? 0)}</b>
              {scored(s) > 0 && <span className="muted">{scored(s) === 1 ? 'scored' : `scored ${scored(s)}`}</span>}</p>
          ))}
          <p className="tip-sub">{ahead}</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-run a" />{names[0]}</span>
        <span><i className="k-run b" />{names[1]}</span>
        {y === 'g' && <span className="muted">A dot is a goal</span>}
      </figcaption>
    </figure>
  );
}

/** "Lamine Yamal" → "Yamal", for the end of a line. */
const short = (n: string) => {
  const p = n.split(' ');
  return p.length > 1 && n.length > 11 ? p[p.length - 1] : n;
};
