/**
 * Beeswarm, radar and rank-shift charts (Round R2).
 * - Beeswarm: one row per league, x = FES, every player a dot that never
 *   overlaps another (a deterministic dodge, so the same view always draws
 *   the same swarm), size = shots where totals exist, the league median ticked.
 * - Radar: the four components on four axes, a player against the view's
 *   median (the panel) or against another player (Compare).
 * - Rank shift: how an order changes when the population does (within a
 *   league against across all of them; forwards against all outfield
 *   players). Every FES score is relative to its population, and this is
 *   that fact drawn.
 */
import { useMemo, useRef, useState } from 'react';
import { Delaunay, scaleLinear, scaleSqrt } from 'd3';
import type { CompKey, Ranked } from '../model.ts';
import { COMPONENTS, LEAGUE_ABBR, leaguesOf, placeOf, unitOf } from '../model.ts';
import { useFollow } from '../spatial/components/useFollow.ts';
import { fmt, say, sayName, topTen } from '../ui/primitives.tsx';
import { median, PlayerTip, Raised } from './kit.tsx';
import { easeHot, setHot, spotClass, useHot, useSpot } from './link.ts';

// ── beeswarm ────────────────────────────────────────────────────────────

function dodge(items: { x: number; r: number }[], pad = 0.8): number[] {
  const order = items.map((_, i) => i).sort((a, b) => items[a].x - items[b].x);
  const ys = new Array<number>(items.length).fill(0);
  const placed: number[] = [];
  for (const i of order) {
    const a = items[i];
    const near = placed.filter((j) => a.x - items[j].x < a.r + items[j].r + pad);
    const cands = [0];
    for (const j of near) {
      const d = a.r + items[j].r + pad;
      const dx = a.x - items[j].x;
      const dy = Math.sqrt(Math.max(0, d * d - dx * dx));
      cands.push(ys[j] + dy, ys[j] - dy);
    }
    cands.sort((p, q) => Math.abs(p) - Math.abs(q));
    ys[i] = cands.find((y) => near.every((j) => {
      const d = a.r + items[j].r + pad - 1e-6;
      return (a.x - items[j].x) ** 2 + (y - ys[j]) ** 2 >= d * d;
    })) ?? 0;
    placed.push(i);
    // only the last stretch can touch the next circle: keep `placed` short
    if (placed.length > 80) placed.splice(0, placed.length - 80);
  }
  return ys;
}

export function Beeswarm({ w, board, selected, onSelect, league, onLeague }: {
  w: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
  /** The league in the spotlight, and the way to put one there. */
  league: string | null;
  onLeague: (lg: string | null) => void;
}) {
  const hot = useHot();
  const spot = useSpot();
  const live = board.some((r) => r.totals);
  // room for the longest name ("Conference League" is wider than any of the five leagues)
  const lw = w < 520 ? 34 : Math.max(116, ...board.map((r) => r.league.length * 7.4));
  const x = useMemo(() => scaleLinear().domain([0, 10]).range([lw + 12, w - 14]), [w, lw]);
  const layout = useMemo(() => {
    const maxSh = Math.max(1, ...board.map((r) => r.totals?.sh ?? 0));
    const s = scaleSqrt().domain([0, maxSh]).range([1.8, w < 520 ? 4 : 5.5]);
    const leagues = leaguesOf(board.map((r) => r.league));
    let top = 8;
    const rows = leagues.map((lg) => {
      const ps = board.filter((r) => r.league === lg && Number.isFinite(r.fes));
      const items = ps.map((r) => ({ x: x(r.fes), r: live ? s(r.totals!.sh) : 3 }));
      const ys = dodge(items);
      const half = Math.min(90, Math.max(18, ...ys.map((y, i) => Math.abs(y) + items[i].r)) + 4);
      const cy = top + half;
      top += half * 2 + 6;
      return { lg, cy, half, med: median(ps.map((r) => r.fes)), pts: ps.map((r, i) => ({ d: r, px: items[i].x, py: cy + Math.max(-half + 2, Math.min(half - 2, ys[i])), r: items[i].r })) };
    });
    return { rows, H: top + 40 };
  }, [board, x, live, w]);
  const all = useMemo(() => layout.rows.flatMap((r) => r.pts), [layout]);
  const del = useMemo(() => Delaunay.from(all, (p: { px: number }) => p.px, (p: { py: number }) => p.py), [all]);
  const [hover, setHover] = useState<(typeof all)[number] | null>(null);
  const pick = (e: React.PointerEvent | React.MouseEvent) => {
    if (!all.length) return null;
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = e.clientX - b.left;
    const py = e.clientY - b.top;
    const p = all[del.find(px, py)];
    return p && (p.px - px) ** 2 + (p.py - py) ** 2 < 20 * 20 ? p : null;
  };
  const point = (p: (typeof all)[number] | null) => {
    setHover(p);
    if (p) setHot(p.d.key);
    else easeHot();
  };
  const [touch, setTouch] = useState(false);
  const linked = hot && hot !== hover?.d.key ? all.find((p) => p.d.key === hot) : null;
  const sel = all.find((p) => p.d.key === selected);
  return (
    <figure className={`fchart swarm${hover || linked ? ' asked' : ''}`}>
      <svg width={w} height={layout.H} role="group"
        aria-label={`FES by ${unitOf(layout.rows.map((r) => r.lg))}: ${layout.rows.map((r) => `${r.lg} median ${fmt.fes(r.med)}`).join(', ')}.`}
        onPointerDown={(e) => setTouch(e.pointerType === 'touch')}
        onPointerMove={(e) => { if (e.pointerType !== 'touch') point(pick(e)); }}
        onPointerLeave={(e) => { if (e.pointerType !== 'touch') point(null); }}
        onClick={(e) => {
          const p = pick(e);
          if (!p) point(null);
          else if (touch && hover?.d.key !== p.d.key) point(p);
          else onSelect(p.d.key);
        }}>
        <g className="grid" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={4} y2={layout.H - 38} />)}
        </g>
        {layout.rows.map((r, i) => (
          <g key={r.lg}>
            {i > 0 && <line className="sep" x1={0} x2={w} y1={r.cy - r.half - 3} y2={r.cy - r.half - 3} aria-hidden="true" />}
            <g role="button" tabIndex={0} className="lgname" aria-pressed={league === r.lg} aria-label={`Highlight ${r.lg}`}
              onClick={(e) => { e.stopPropagation(); onLeague(league === r.lg ? null : r.lg); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onLeague(league === r.lg ? null : r.lg); } }}>
              <rect className="hit" x={0} y={r.cy - 16} width={lw + 6} height={32} rx={4} />
              <text className="rowname" x={lw} y={r.cy + 4} textAnchor="end">{w < 520 ? LEAGUE_ABBR[r.lg] ?? r.lg : r.lg}</text>
            </g>
            <line className="med" x1={x(r.med)} x2={x(r.med)} y1={r.cy - r.half + 2} y2={r.cy + r.half - 2} aria-hidden="true" />
            <g className="pts">
              {r.pts.map((p, k) => (
                <circle key={p.d.key} cx={p.px} cy={p.py} r={p.r} className={`${p.d.rank <= 10 ? 'top' : ''}${spotClass(spot, p.d.key)}`.trim() || undefined}
                  style={{ animationDelay: `${Math.round(k * Math.min(5, 500 / Math.max(1, r.pts.length)) + i * 60)}ms` }} />
              ))}
            </g>
          </g>
        ))}
        <g className="axis" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <text key={t} x={x(t)} y={layout.H - 20} textAnchor="middle">{t}</text>)}
          <text className="title" x={w - 14} y={layout.H - 3} textAnchor="end">{board[0] ? sayName(board[0]) : 'FES'} →</text>
        </g>
        {sel && <circle className="ring" cx={sel.px} cy={sel.py} r={sel.r + 5} />}
        {(hover ?? linked) && <Raised x={(hover ?? linked)!.px} y={(hover ?? linked)!.py} r={(hover ?? linked)!.r} top={(hover ?? linked)!.d.rank <= 10} />}
        {hover && hover !== sel && <circle className="hover" cx={hover.px} cy={hover.py} r={hover.r + 4} />}
        {linked && (
          <g className="linked" aria-hidden="true">
            <circle className="hover" cx={linked.px} cy={linked.py} r={linked.r + 5} />
            <text x={linked.px > w - 150 ? linked.px - linked.r - 8 : linked.px + linked.r + 8} y={linked.py + 4}
              textAnchor={linked.px > w - 150 ? 'end' : 'start'}>{linked.d.name}</text>
          </g>
        )}
      </svg>
      {hover && <PlayerTip d={hover.d} x={hover.px} y={hover.py} w={w} also={!!hover.d.totals && `${hover.d.totals.sh} shots`} tap={touch && 'Tap again to open'} />}
      <figcaption className="chart-key">
        <span><i className="k-top" />{board[0]?.mix ? topTen(board) : 'Top 10 in view'}</span>
        <span><i className="k-pt" />{live ? 'Others · size = shots' : 'Others'}</span>
        <span><i className="k-med" />{unitOf(layout.rows.map((r) => r.lg)) === 'league' ? 'League' : 'Competition'} median</span>
      </figcaption>
    </figure>
  );
}

// ── radar ───────────────────────────────────────────────────────────────

export interface RadarSeries { id: string; label: string; values: Record<CompKey, number>; tone: 'gold' | 'ink' | 'median' }

/** Room at each side for the names there. */
const SIDE = 26;

export function Radar({ series, size = 260 }: { series: RadarSeries[]; size?: number }) {
  const c = size / 2;
  const R = c - 52;
  // WGP at the top, then clockwise: SSQ, CE, BCC
  const pt = (k: number, v: number) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 2;
    const r = R * Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
    return [c + Math.cos(a) * r, c + Math.sin(a) * r] as const;
  };
  const poly = (vals: Record<CompKey, number>) => COMPONENTS.map((cm, k) => pt(k, vals[cm.k]).join(',')).join(' ');
  const ring = (f: number) => COMPONENTS.map((_, k) => pt(k, f).join(',')).join(' ');
  const [part, setPart] = useState<number | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const shown = series.filter((s) => !off.has(s.id));
  const wedge = (k: number) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 2;
    const far = R + 40;
    const [x1, y1, x2, y2] = [a - Math.PI / 4, a + Math.PI / 4].flatMap((b) => [c + Math.cos(b) * far, c + Math.sin(b) * far]);
    return `M ${c} ${c} L ${x1} ${y1} A ${far} ${far} 0 0 1 ${x2} ${y2} Z`;
  };
  const desc = series.map((s) => `${s.label}: ${COMPONENTS.map((cm) => `${cm.short} ${fmt.comp(s.values[cm.k])}`).join(', ')}`).join('. ');
  return (
    <figure className="radar">
      <svg width={size + 2 * SIDE} viewBox={`${-SIDE} 0 ${size + 2 * SIDE} ${size}`} role="img" onPointerLeave={() => setPart(null)} aria-label={`The four components. ${desc}.`}>
        <g className="rings" aria-hidden="true">
          {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={ring(f)} />)}
          {COMPONENTS.map((_, k) => {
            const [x, y] = pt(k, 1);
            return <line key={k} x1={c} y1={c} x2={x} y2={y} />;
          })}
        </g>
        {shown.map((s, i) => (
          <polygon key={s.id} className={`shape ${s.tone}`} points={poly(s.values)} style={{ animationDelay: `${i * 140}ms` }} />
        ))}
        {shown.filter((s) => s.tone !== 'median').map((s) => COMPONENTS.map((cm, k) => {
          const [x, y] = pt(k, s.values[cm.k]);
          return <circle key={`${s.id}${cm.k}`} className={`vtx ${s.tone}`} cx={x} cy={y} r={part === k ? 5 : 2.6} />;
        }))}
        <g className="axis" aria-hidden="true">
          {COMPONENTS.map((cm, k) => {
            const [x, y] = pt(k, 1);
            const cls = part === k ? 'on' : undefined;
            if (k % 2 === 0) return <text key={cm.k} x={x} y={k === 0 ? y - 12 : y + 22} textAnchor="middle" className={cls}>{cm.short}</text>;
            // at the sides a name stands clear of the shape, a word to a line
            const at = k === 1 ? x + 12 : x - 12;
            const words = cm.short.split(' ');
            return (
              <text key={cm.k} y={y + 4 - (words.length - 1) * 7} textAnchor={k === 1 ? 'start' : 'end'} className={cls}>
                {words.map((wd, i) => <tspan key={wd} x={at} dy={i ? 14 : 0}>{wd}</tspan>)}
              </text>
            );
          })}
        </g>
        <g aria-hidden="true">
          {COMPONENTS.map((cm, k) => <path key={cm.k} className="wedge" d={wedge(k)} onPointerEnter={() => setPart(k)} onClick={() => setPart(k)} />)}
        </g>
      </svg>
      <p className="radar-read num" aria-live="polite">
        {part === null
          ? <span className="muted">Point at a part to read it</span>
          : <><b>{COMPONENTS[part].name}</b>{shown.map((s) => <span key={s.id}><i className={`k-${s.tone}`} />{fmt.comp(s.values[COMPONENTS[part].k])}</span>)}</>}
      </p>
      <div className="chart-key keys" role="group" aria-label="Show or hide a shape">
        {series.map((s) => (
          <button key={s.id} type="button" aria-pressed={!off.has(s.id)} className={off.has(s.id) ? 'off' : undefined}
            onClick={() => setOff((o) => {
              const n = new Set(o);
              if (n.has(s.id)) n.delete(s.id);
              else if (n.size < series.length - 1) n.add(s.id);
              return n;
            })}><i className={`k-${s.tone}`} />{s.label}</button>
        ))}
      </div>
    </figure>
  );
}

// ── rank shift ──────────────────────────────────────────────────────────

export interface Shift { key: string; name: string; a: number; b: number }

/** One of them on both lists; its line bends to wherever each end goes. */
function Moved({ s, lw, rx, w, RH, y1, y2, cls, k, on, onSelect }: {
  s: Shift; lw: number; rx: number; w: number; RH: number; y1: number; y2: number; cls: string; k: number; on: boolean; onSelect: (k: string) => void;
}) {
  const [a, b] = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];
  const link = useRef<SVGPathElement>(null);
  useFollow([y1, y2], ([p, q]) => {
    a.current!.setAttribute('transform', `translate(0 ${p.toFixed(2)})`);
    b.current!.setAttribute('transform', `translate(0 ${q.toFixed(2)})`);
    link.current!.setAttribute('d', `M ${lw + 8} ${p.toFixed(2)} C ${(lw + rx) / 2} ${p.toFixed(2)}, ${(lw + rx) / 2} ${q.toFixed(2)}, ${rx} ${q.toFixed(2)}`);
  }, 18);
  const name = `rowname${on ? ' on' : ''}`;
  return (
    <g className={`srow ${cls}${on ? ' on' : ''}`} style={{ '--k': k } as React.CSSProperties} onPointerEnter={() => setHot(s.key)} onClick={() => onSelect(s.key)}>
      <g ref={a}>
        <rect className="hit" x={0} y={-RH / 2} width={lw + 8} height={RH} />
        <text className={name} x={lw} y={4} textAnchor="end"><tspan className="rk">{s.a}</tspan>{'  '}{s.name.length > 20 ? `${s.name.slice(0, 19)}…` : s.name}</text>
      </g>
      <path ref={link} className="draw link" pathLength={1} />
      <g ref={b}>
        <rect className="hit" x={rx} y={-RH / 2} width={w - rx} height={RH} />
        <text className={name} x={rx + 8} y={4}>#{s.b}</text>
      </g>
    </g>
  );
}

export function RankShift({ w, items, aLabel, bLabel, selected, onSelect }: {
  w: number; items: Shift[]; aLabel: string; bLabel: string; selected: string | null; onSelect: (k: string) => void;
}) {
  const left = [...items].sort((p, q) => p.a - q.a);
  const right = [...items].sort((p, q) => p.b - q.b);
  const ri = new Map(right.map((s, i) => [s.key, i]));
  const RH = 22;
  const H = items.length * RH + 40;
  const lw = Math.min(190, Math.max(120, w * 0.36));
  const rx = w - 58;
  const hover = useHot();
  const spot = useSpot();
  const up = left.filter((s, i) => (ri.get(s.key) ?? i) < i).length;
  return (
    <figure className="bars shift">
      <svg width={w} height={H} role="img" onPointerLeave={() => setHot(null)}
        aria-label={`${items.length} players ranked ${aLabel.toLowerCase()} and ${bLabel.toLowerCase()}: ${up} move up the order, ${items.length - up} hold or fall.`}>
        <text className="colhead" x={lw} y={14} textAnchor="end">{aLabel}</text>
        <text className="colhead" x={w - 2} y={14} textAnchor="end">{bLabel}</text>
        {left.map((s, i) => {
          const j = ri.get(s.key) ?? i;
          const cls = `${j < i ? 'up' : j > i ? 'down' : 'same'}${Math.abs(j - i) > 2 ? ' far' : ''}${spotClass(spot, s.key)}`;
          return <Moved key={s.key} s={s} lw={lw} rx={rx} w={w} RH={RH} y1={34 + i * RH} y2={34 + j * RH} cls={cls} k={i} on={s.key === selected || s.key === hover} onSelect={onSelect} />;
        })}
      </svg>
      <figcaption className="chart-key">
        <span><i className="k-top" />Rises up the order</span>
        <span><i className="k-neg" />Falls or holds</span>
      </figcaption>
    </figure>
  );
}
