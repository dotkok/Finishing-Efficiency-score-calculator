/**
 * The shot charts (Round R2, plan §5.000 items 9–11 and 20).
 * - Breakdown: shots, goals, conversion, xG per shot and goals − xG for each
 *   category of one dimension (situation, body part, distance …), as a table
 *   with a growing bar: the numbers stay readable, the bar gives the shape.
 * - ZoneMap: where a league's (non-penalty) shots came from, and how they
 *   went, on the same half pitch as the shot maps. One schema for both
 *   seasons (model.ts ZoneDoc), so 2015/16 and 2025/26 can sit side by side.
 * - GoalMouth (2015/16): where on-target shots went, from the shooter's view.
 * - Replay: a player's season shot by shot, with cumulative goals against
 *   cumulative xG on one axis.
 */
import { useEffect, useMemo, useState } from 'react';
import { scaleLinear } from 'd3';
import type { Shot } from '../data.ts';
import type { LeagueAgg, ZoneDoc } from '../model.ts';
import { fmt, Segmented } from '../ui/primitives.tsx';
import { Pitch, pitchHeight, PITCH_W } from '../ui/ShotMap.tsx';
import { ShotNote } from '../ui/shotwords.tsx';
import { goldRamp, Tip } from './kit.tsx';
import { setHotShot, useHotShot } from './link.ts';

type Row = [string, number, number, number];
const pct1 = (v: number) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');

const BCOLS: { k: string; h: string; title?: string; cls?: string; get: (r: Row) => number }[] = [
  { k: 'sh', h: 'Shots', cls: 'l', get: (r) => r[1] },
  { k: 'g', h: 'Goals', cls: 'c-goals', get: (r) => r[2] },
  { k: 'cv', h: 'Conv.', title: 'Goals per shot', get: (r) => r[2] / r[1] },
  { k: 'xs', h: 'xG/sh', title: 'Expected goals per shot', get: (r) => r[3] / r[1] },
  { k: 'gx', h: 'G − xG', title: 'Goals minus expected goals', get: (r) => r[2] - r[3] },
];

/**
 * 2026-12-09: a column heading sorts (most first, least first, back to the
 * order it came in), and where the shots themselves are to hand (a player's
 * season) a row is a filter: press it and everything else on the page shows
 * only those shots; rest on it and the map picks them out.
 */
export function Breakdown({ id, title, rows, note, active, onPick, onPeek }: {
  id: string; title: string; rows: Row[]; note?: string;
  active?: string | null;
  onPick?: (label: string | null) => void;
  onPeek?: (label: string | null) => void;
}) {
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 } | null>(null);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const total = rows.reduce((t, r) => t + r[1], 0);
  const col = sort && BCOLS.find((c) => c.k === sort.k);
  const list = col ? [...rows].sort((a, b) => (col.get(a) - col.get(b)) * sort!.dir) : rows;
  return (
    <div className="bdown">
      <table aria-labelledby={`${id}-h`}>
        <caption id={`${id}-h`} className="kicker">{title}</caption>
        <thead>
          <tr><th scope="col" className="l">Kind</th>
            {BCOLS.map((c) => (
              <th key={c.k} scope="col" className={c.cls} aria-sort={sort?.k === c.k ? (sort.dir < 0 ? 'descending' : 'ascending') : undefined}>
                <button type="button" title={c.title} onClick={() => setSort((s) => (s?.k !== c.k ? { k: c.k, dir: -1 } : s.dir < 0 ? { k: c.k, dir: 1 } : null))}>
                  {c.h}{sort?.k === c.k && <span aria-hidden="true">{sort.dir < 0 ? ' ↓' : ' ↑'}</span>}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map(([label, sh, g, xg], k) => (
            <tr key={label} className={`${onPick ? 'pickable' : ''}${active === label ? ' on' : ''}`.trim() || undefined}
              onClick={onPick ? () => onPick(active === label ? null : label) : undefined}
              onPointerEnter={onPeek ? (e) => { if (e.pointerType !== 'touch') onPeek(label); } : undefined}
              onPointerLeave={onPeek ? () => onPeek(null) : undefined}>
              <th scope="row" className="l">{onPick
                ? <button type="button" aria-pressed={active === label} title={`Only these shots: ${label.toLowerCase()}`}
                    onFocus={onPeek ? (e) => { if (e.currentTarget.matches(':focus-visible')) onPeek(label); } : undefined}
                    onBlur={onPeek ? () => onPeek(null) : undefined}>{label}</button>
                : label}</th>
              <td className="l bar-cell">
                <span className="num">{sh}</span>
                <span className="track" aria-hidden="true"><span style={{ width: `${(sh / max) * 100}%`, animationDelay: `${k * 50}ms` }} /></span>
                <span className="sr"> ({fmt.rate(sh / Math.max(1, total))} of shots)</span>
              </td>
              <td className="num c-goals">{g}</td>
              <td className="num">{pct1(g / sh)}</td>
              <td className="num">{(xg / sh).toFixed(2)}</td>
              <td className={`num${g - xg >= 0 ? ' pos' : ''}`}>{fmt.signed(g - xg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p className="hint">{note}</p>}
    </div>
  );
}

/** Rows for a breakdown, from a player's own shots. */
export function rowsFrom(shots: readonly Shot[], key: (s: Shot) => string, order: string[]): Row[] {
  const acc = new Map<string, Row>();
  for (const s of shots) {
    const k = key(s);
    const r = acc.get(k) ?? [k, 0, 0, 0];
    r[1] += 1;
    r[2] += s.outcome === 'goal' ? 1 : 0;
    r[3] += Number(s.xG) || 0;
    acc.set(k, r);
  }
  return order.filter((k) => acc.has(k)).map((k) => acc.get(k)!);
}

// ── zones ───────────────────────────────────────────────────────────────

export type ZoneMetric = 'shots' | 'conv' | 'xgps' | 'gmx';
export const ZONE_METRICS: { value: ZoneMetric; label: string }[] = [
  { value: 'shots', label: 'Shots' }, { value: 'conv', label: 'Conversion' },
  { value: 'xgps', label: 'xG per shot' }, { value: 'gmx', label: 'Goals − xG' },
];

export function zoneValue(m: ZoneMetric, sh: number, g: number, xg: number, total: number) {
  return m === 'shots' ? sh / total : m === 'conv' ? g / sh : m === 'xgps' ? xg / sh : g - xg;
}
export function zoneMax(m: ZoneMetric, aggs: LeagueAgg[]) {
  let mx = 0;
  for (const a of aggs) {
    for (const z of a.zones) mx = Math.max(mx, Math.abs(zoneValue(m, z[2], z[3], z[4], a.nonPenalty[0])));
  }
  return mx || 1;
}
const zfmt = (m: ZoneMetric, v: number) =>
  m === 'shots' ? `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%` : m === 'conv' ? `${Math.round(v * 100)}%` : m === 'xgps' ? v.toFixed(2).replace(/^0/, '') : fmt.signed(v);

export function ZoneMap({ width, doc, agg, metric, max, label, zone, setZone }: {
  width: number; doc: ZoneDoc; agg: LeagueAgg; metric: ZoneMetric; max: number; label: string;
  /** The zone pointed at, as "col-row": shared, so two seasons answer side by side. */
  zone: string | null;
  setZone: (z: string | null) => void;
}) {
  const H = pitchHeight(width);
  const { cols, across, along } = doc.grid;
  const mx = (m: number) => (m / PITCH_W) * width;
  const my = (m: number) => (m / 52.5) * H;
  const total = agg.nonPenalty[0];
  const colour = (v: number) => (metric === 'gmx'
    ? v >= 0 ? goldRamp(v / max) : `color-mix(in srgb, var(--ink-faint) ${Math.round(16 + 70 * Math.min(1, -v / max))}%, var(--paper-2))`
    : goldRamp(v / max));
  const z = zone ? agg.zones.find((x) => `${x[0]}-${x[1]}` === zone) ?? null : null;
  const best = [...agg.zones].sort((a, b) => b[2] - a[2])[0];
  const key = (e: React.KeyboardEvent) => {
    const d = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] } as Record<string, number[]>)[e.key];
    if (e.key === 'Escape') setZone(null);
    if (!d || !best) return;
    e.preventDefault();
    // from nowhere, start at the busiest zone; then the nearest one that way
    if (!z) {
      setZone(`${best[0]}-${best[1]}`);
      return;
    }
    const ahead = agg.zones
      .map((x) => ({ x, a: (x[0] - z[0]) * d[0] + (x[1] - z[1]) * d[1], c: Math.abs((x[0] - z[0]) * d[1]) + Math.abs((x[1] - z[1]) * d[0]) }))
      .filter((o) => o.a > 0).sort((p, q) => p.a + p.c * 2 - (q.a + q.c * 2))[0];
    if (ahead) setZone(`${ahead.x[0]}-${ahead.x[1]}`);
  };
  return (
    <figure className="zonemap">
      <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="application" tabIndex={0}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') setZone(null); }} onKeyDown={key} onBlur={() => setZone(null)}
        aria-label={`${label}: ${total} non-penalty shots in ${agg.zones.length} zones of at least ${doc.minShots} shots.${best ? ` The busiest zone holds ${best[2]} shots.` : ''} The arrow keys read the zones.`}>
        <rect className="zbg" x={0} y={0} width={width} height={H} />
        <g className="zcells">
          {agg.zones.map(([c, r, sh, g, xg], i) => {
            const v = zoneValue(metric, sh, g, xg, total);
            const x = mx(c * across);
            const y = my(r * along);
            const w = mx(Math.min(PITCH_W, (c + 1) * across)) - x;
            const h = my((r + 1) * along) - y;
            const strong = metric === 'gmx' ? Math.abs(v) / max > 0.55 : v / max > 0.55;
            return (
              <g key={`${c}-${r}`} onPointerEnter={() => setZone(`${c}-${r}`)} onPointerDown={() => setZone(`${c}-${r}`)} style={{ '--k': c + r * cols } as React.CSSProperties}>
                <rect className={`zc${z === agg.zones[i] ? ' on' : ''}`} x={x + 0.75} y={y + 0.75} width={Math.max(0, w - 1.5)} height={Math.max(0, h - 1.5)} rx={1.5}
                  style={{ fill: colour(v) }} />
                {w >= 30 && <text className={`zt${strong ? ' inv' : ''}`} x={x + w / 2} y={y + h / 2 + 4} textAnchor="middle">{zfmt(metric, v)}</text>}
              </g>
            );
          })}
        </g>
        <Pitch width={width} />
        <line className="zlimit" x1={0} x2={width} y1={my(doc.grid.rows * along)} y2={my(doc.grid.rows * along)} aria-hidden="true" />
      </svg>
      {z && (
        <Tip x={mx((z[0] + 0.5) * across)} y={my((z[1] + 0.5) * along) + 40} w={width}>
          <p className="tip-name">{z[2]} shots · {z[3]} goals</p>
          <p className="tip-nums num">{pct1(z[2] / total)} of non-penalty shots · conversion {pct1(z[3] / z[2])}</p>
          <p className="tip-nums num">xG {z[4].toFixed(1)} ({(z[4] / z[2]).toFixed(2)} a shot) · {fmt.signed(z[3] - z[4])} against xG</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span className="muted">{label}</span>
        {agg.far && <span className="num">Beyond 35 m: {agg.far[0]} shots, {pct1(agg.far[1] / agg.far[0])} scored</span>}
      </figcaption>
    </figure>
  );
}

export function ZoneKey({ metric, max, min }: { metric: ZoneMetric; max: number; min: number }) {
  const stops = metric === 'gmx' ? [-1, -0.5, 0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  return (
    <p className="chart-key zkey">
      {stops.map((s) => (
        <span key={s}><i style={{ background: metric === 'gmx' && s < 0
          ? `color-mix(in srgb, var(--ink-faint) ${Math.round(16 + 70 * -s)}%, var(--paper-2))` : goldRamp(Math.abs(s)) }} />
          {zfmt(metric, s * max)}</span>
      ))}
      <span className="muted">Blank: fewer than {min} shots, not published</span>
    </p>
  );
}

/** Where on-target shots went, seen from the shooter (2015/16: StatsBomb records the end point). */
export function GoalMouth({ width, cells, n }: { width: number; cells: LeagueAgg['mouth']; n: number }) {
  const W = Math.min(width, 520);
  const H = Math.round(W / 3) + 20;
  const pad = 10;
  const cw = (W - pad * 2) / n;
  const ch = (H - pad - 10) / n;
  const max = Math.max(0.01, ...cells.map((c) => c[3] / c[2]));
  const [hover, setHover] = useState<number | null>(null);
  const c = hover !== null ? cells[hover] : null;
  return (
    <figure className="mouth">
      <svg width={W} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={`Goals as a share of on-target shots, by where they went in the goal: ${cells.map((x) => `${['left', 'centre', 'right'][x[0]] ?? x[0]} ${['top', 'middle', 'bottom'][x[1]] ?? x[1]} ${Math.round((x[3] / x[2]) * 100)}%`).join(', ')}.`}>
        {cells.map(([col, row, sh, g], i) => {
          const x = pad + col * cw;
          const y = pad + row * ch;
          const v = g / sh;
          return (
            <g key={`${col}-${row}`} onPointerEnter={() => setHover(i)}>
              <rect className="zc" x={x + 1} y={y + 1} width={cw - 2} height={ch - 2} rx={2} style={{ fill: goldRamp(v / max) }} />
              <text className={`zt${v / max > 0.55 ? ' inv' : ''}`} x={x + cw / 2} y={y + ch / 2 + 4} textAnchor="middle">{Math.round(v * 100)}%</text>
            </g>
          );
        })}
        <path className="frame" d={`M ${pad} ${H - 10} V ${pad} H ${W - pad} V ${H - 10}`} aria-hidden="true" />
        <line className="groundline" x1={0} x2={W} y1={H - 10} y2={H - 10} aria-hidden="true" />
      </svg>
      {c && (
        <Tip x={pad + (c[0] + 0.5) * cw} y={pad + (c[1] + 0.5) * ch + 40} w={W}>
          <p className="tip-name">{c[2]} on target · {c[3]} goals</p>
          <p className="tip-nums num">{pct1(c[3] / c[2])} beat the keeper</p>
        </Tip>
      )}
      <figcaption className="chart-key"><span className="muted">The goal as the shooter sees it. Each cell: the share of on-target shots that went in.</span></figcaption>
    </figure>
  );
}

/**
 * One player's on-target shots where they crossed the goal line (2026/27,
 * Bzzoiro's goal-mouth point), drawn in the frame the builder measured from
 * the season's goals (meta.goalFrame). As the shooter sees it: low gmy is the
 * attacker's right, as on the pitch (checked on the first fetch, 2026-12-09).
 * Goals gold, saves ink; size = xG on target.
 */
export function PlayerMouth({ width, shots, frame }: {
  width: number; shots: readonly Shot[]; frame: { left: number; right: number; bar: number };
}) {
  const W = Math.min(width, 420);
  const pad = 14;
  const gw = W - pad * 2;
  const gh = gw * (2.44 / 7.32);      // a goal is 7.32 m by 2.44 m
  const H = Math.round(gh + pad + 14);
  const ground = pad + gh;
  const sx = (y: number) => pad + Math.min(1.04, Math.max(-0.04, (frame.right - y) / (frame.right - frame.left))) * gw;
  const sy = (z: number) => ground - Math.min(1.08, Math.max(0, z / frame.bar)) * gh;
  const pts = shots.filter((s) => s.on_target && s.gmy !== null && s.gmy !== undefined && s.gmz !== null && s.gmz !== undefined);
  const goals = pts.filter((s) => s.outcome === 'goal').length;
  const [hover, setHover] = useState<number | null>(null);
  const hot = useHotShot();
  const h = hover !== null ? pts[hover] ?? null : null;
  const ringed = hot && pts.includes(hot) ? hot : null;
  const point = (i: number | null) => {
    setHover(i);
    setHotShot(i === null ? null : pts[i]);
  };
  const r = (s: Shot) => 3 + Math.sqrt(Math.max(0, Number(s.xGOT) || 0)) * 7;
  if (!pts.length) return null;
  return (
    <figure className="mouth pmouth">
      <svg width={W} height={H} role="img" onPointerLeave={() => point(null)}
        aria-label={`${pts.length} shots on target, by where they crossed the line: ${goals} goals, ${pts.length - goals} saved.`}>
        <path className="frame" d={`M ${pad} ${ground} V ${pad} H ${W - pad} V ${ground}`} aria-hidden="true" />
        <line className="groundline" x1={0} x2={W} y1={ground} y2={ground} aria-hidden="true" />
        <g className="pts">
          {pts.map((s, i) => (
            <circle key={i} className={`${s.outcome === 'goal' ? 'goal' : 'on'}${ringed && ringed !== s ? ' dim' : ''}`} cx={sx(s.gmy!)} cy={sy(s.gmz!)}
              r={r(s)} onPointerEnter={() => point(i)} onPointerDown={() => point(i)} />
          ))}
        </g>
        {ringed && <circle className="pointed" cx={sx(ringed.gmy!)} cy={sy(ringed.gmz!)} r={r(ringed) + 3.5} aria-hidden="true" />}
      </svg>
      {h && (
        <Tip x={sx(h.gmy!)} y={sy(h.gmz!) + 40} w={W}>
          <ShotNote s={h} />
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-goal" />Goal <b className="num">{goals}</b></span>
        <span><i className="k-on" />Saved <b className="num">{pts.length - goals}</b></span>
        <span className="muted">The goal as the shooter sees it · size = xG on target</span>
      </figcaption>
    </figure>
  );
}

// ── the season replay ───────────────────────────────────────────────────

export function useReplay(n: number) {
  const [upto, setUpto] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState('1');
  useEffect(() => {
    setUpto(null);
    setPlaying(false);
  }, [n]);
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setUpto((u) => {
        const next = (u ?? 0) + 1;
        if (next >= n) {
          setPlaying(false);
          return n;
        }
        return next;
      });
    }, 420 / Number(speed));
    return () => window.clearInterval(id);
  }, [playing, speed, n]);
  return {
    upto, playing, speed, setSpeed,
    play: () => {
      if (upto === null || upto >= n) setUpto(0);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    scrub: (v: number) => {
      setPlaying(false);
      setUpto(v);
    },
    reset: () => {
      setPlaying(false);
      setUpto(null);
    },
  };
}

export function ReplayControls({ r, n, current }: { r: ReturnType<typeof useReplay>; n: number; current: Shot | null }) {
  const at = r.upto ?? n;
  return (
    <div className="replay">
      <div className="replay-row">
        <button type="button" className="pill solid" onClick={r.playing ? r.pause : r.play} aria-pressed={r.playing}>
          {r.playing ? 'Pause' : r.upto !== null && r.upto < n ? 'Resume' : 'Replay the season'}
        </button>
        <input type="range" className="scrub" min={0} max={n} step={1} value={at} aria-label="Shots shown, in date order"
          aria-valuetext={`${at} of ${n} shots`} onChange={(e) => r.scrub(Number(e.target.value))} />
        <span className="num kicker">{at}/{n}</span>
        <Segmented label="Replay speed" value={r.speed} onChange={r.setSpeed}
          options={['0.5', '1', '2', '4'].map((v) => ({ value: v, label: `${v}×` }))} />
        {r.upto !== null && <button type="button" className="pill" onClick={r.reset}>Show all</button>}
      </div>
      <p className="hint num" aria-live="polite">
        {current ? `${current.date.slice(0, 10)} · ${current.minute}′ · ${current.outcome}${current.situation === 'Penalty' ? ' (penalty)' : ''} · xG ${Number(current.xG).toFixed(2)}` : 'Every shot of the season, in date order.'}
      </p>
    </div>
  );
}

/** Cumulative goals against cumulative xG, shot by shot (one axis: goals). */
export function Cumulative({ w, ordered, upto, onScrub }: {
  w: number; ordered: readonly Shot[]; upto: number | null;
  /** Press the line to wind the season to that shot. */
  onScrub?: (n: number) => void;
}) {
  const H = 190;
  const m = { t: 14, r: 92, b: 30, l: 34 };
  const series = useMemo(() => {
    let g = 0;
    let x = 0;
    return ordered.map((s) => {
      g += s.outcome === 'goal' ? 1 : 0;
      x += Number(s.xG) || 0;
      return { g, x };
    });
  }, [ordered]);
  const n = ordered.length;
  const last = series[n - 1] ?? { g: 0, x: 0 };
  const sx = scaleLinear().domain([0, Math.max(1, n)]).range([m.l, w - m.r]);
  const sy = scaleLinear().domain([0, Math.max(1, last.g, last.x)]).nice().range([H - m.b, m.t]);
  const k = upto ?? n;
  const gp = `M ${sx(0)} ${sy(0)} ` + series.slice(0, k).map((p, i) => `H ${sx(i + 1)} V ${sy(p.g)}`).join(' ');
  const xp = `M ${sx(0)} ${sy(0)} ` + series.slice(0, k).map((p, i) => `L ${sx(i + 1)} ${sy(p.x)}`).join(' ');
  const cur = series[k - 1] ?? { g: 0, x: 0 };
  const hot = useHotShot();
  const at = hot ? ordered.indexOf(hot) : -1;
  const [mine, setMine] = useState(false);
  const shotAt = (e: React.PointerEvent | React.MouseEvent) => {
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    return Math.max(1, Math.min(n, Math.round(sx.invert(e.clientX - b.left))));
  };
  const look = (e: React.PointerEvent) => {
    setMine(true);
    setHotShot(ordered[shotAt(e) - 1] ?? null);
  };
  const p = at >= 0 ? series[at] : null;
  return (
    <figure className="fchart cum">
      <svg width={w} height={H} role="img" onPointerMove={look} onPointerDown={look}
        onPointerLeave={() => { setMine(false); setHotShot(null); }} onClick={onScrub ? (e) => onScrub(shotAt(e)) : undefined}
        aria-label={`Cumulative goals against cumulative xG over ${n} shots: ${last.g} goals from ${last.x.toFixed(1)} xG.`}>
        <g className="grid" aria-hidden="true">{sy.ticks(4).map((t: number) => <line key={t} x1={m.l} x2={w - m.r} y1={sy(t)} y2={sy(t)} />)}</g>
        <g className="axis" aria-hidden="true">
          {sy.ticks(4).map((t: number) => <text key={t} x={m.l - 6} y={sy(t) + 4} textAnchor="end">{t}</text>)}
          <text className="title" x={w - m.r} y={H - 6} textAnchor="end">shots, in date order →</text>
        </g>
        <path className="cum-xg" d={xp} />
        <path className="cum-g" d={gp} />
        {k > 0 && (
          <g aria-hidden="true">
            <line className="cursor" x1={sx(k)} x2={sx(k)} y1={m.t} y2={H - m.b} />
            <text className="endlabel g" x={sx(k) + 6} y={sy(cur.g) + 4}>{cur.g} goals</text>
            <text className="endlabel" x={sx(k) + 6} y={sy(cur.x) + (Math.abs(sy(cur.x) - sy(cur.g)) < 14 ? 18 : 4)}>{cur.x.toFixed(1)} xG</text>
          </g>
        )}
        {p && (
          <g className="cross" aria-hidden="true">
            <line x1={sx(at + 1)} x2={sx(at + 1)} y1={m.t} y2={H - m.b} />
            <circle className="x" cx={sx(at + 1)} cy={sy(p.x)} r={4} />
            <circle className="g" cx={sx(at + 1)} cy={sy(p.g)} r={4} />
          </g>
        )}
      </svg>
      {p && mine && (
        <Tip x={sx(at + 1)} y={m.t + 70} w={w}>
          <ShotNote s={ordered[at]} />
          <p className="tip-nums num">After shot {at + 1}: {p.g} {p.g === 1 ? 'goal' : 'goals'} from {p.x.toFixed(1)} xG</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-line-g" />Goals</span>
        <span><i className="k-line" />Expected goals</span>
        {onScrub && <span className="muted">Press the chart to wind the season to a shot</span>}
      </figcaption>
    </figure>
  );
}

export const pctFmt = pct1;
