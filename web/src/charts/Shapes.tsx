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
import { useMemo, useState } from 'react';
import { Delaunay, scaleLinear, scaleSqrt } from 'd3';
import type { CompKey, Ranked } from '../model.ts';
import { COMPONENTS } from '../model.ts';
import { fmt } from '../ui/primitives.tsx';
import { median, Tip } from './kit.tsx';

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

export function Beeswarm({ w, board, selected, onSelect }: {
  w: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
}) {
  const live = board.some((r) => r.totals);
  const lw = w < 520 ? 34 : 116;
  const x = useMemo(() => scaleLinear().domain([0, 10]).range([lw + 12, w - 14]), [w, lw]);
  const layout = useMemo(() => {
    const maxSh = Math.max(1, ...board.map((r) => r.totals?.sh ?? 0));
    const s = scaleSqrt().domain([0, maxSh]).range([1.8, w < 520 ? 4 : 5.5]);
    const leagues = [...new Set(board.map((r) => r.league))].sort();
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
  const sel = all.find((p) => p.d.key === selected);
  const abbr: Record<string, string> = { 'Premier League': 'PL', 'La Liga': 'LL', Bundesliga: 'BL', 'Serie A': 'SA', 'Ligue 1': 'L1' };
  return (
    <figure className="fchart swarm">
      <svg width={w} height={layout.H} role="img"
        aria-label={`FES by league: ${layout.rows.map((r) => `${r.lg} median ${fmt.fes(r.med)}`).join(', ')}.`}
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)}
        onClick={(e) => { const p = pick(e); if (p) onSelect(p.d.key); }}>
        <g className="grid" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={4} y2={layout.H - 38} />)}
        </g>
        {layout.rows.map((r, i) => (
          <g key={r.lg}>
            {i > 0 && <line className="sep" x1={0} x2={w} y1={r.cy - r.half - 3} y2={r.cy - r.half - 3} aria-hidden="true" />}
            <text className="rowname" x={lw} y={r.cy + 4} textAnchor="end">{w < 520 ? abbr[r.lg] ?? r.lg : r.lg}</text>
            <line className="med" x1={x(r.med)} x2={x(r.med)} y1={r.cy - r.half + 2} y2={r.cy + r.half - 2} aria-hidden="true" />
            <g className="pts">
              {r.pts.map((p, k) => (
                <circle key={p.d.key} cx={p.px} cy={p.py} r={p.r} className={p.d.rank <= 10 ? 'top' : undefined}
                  style={{ animationDelay: `${Math.round(k * Math.min(5, 500 / Math.max(1, r.pts.length)) + i * 60)}ms` }} />
              ))}
            </g>
          </g>
        ))}
        <g className="axis" aria-hidden="true">
          {[0, 2, 4, 6, 8, 10].map((t) => <text key={t} x={x(t)} y={layout.H - 20} textAnchor="middle">{t}</text>)}
          <text className="title" x={w - 14} y={layout.H - 3} textAnchor="end">FES →</text>
        </g>
        {sel && <circle className="ring" cx={sel.px} cy={sel.py} r={sel.r + 5} />}
        {hover && hover !== sel && <circle className="hover" cx={hover.px} cy={hover.py} r={hover.r + 4} />}
      </svg>
      {hover && (
        <Tip x={hover.px} y={hover.py} w={w}>
          <p className="tip-name">{hover.d.name}</p>
          <p className="tip-sub">{hover.d.squad} · {hover.d.league}</p>
          <p className="tip-nums num">#{hover.d.rank} · FES {fmt.fes(hover.d.fes)}{hover.d.totals && ` · ${hover.d.totals.sh} shots`}</p>
        </Tip>
      )}
      <figcaption className="chart-key">
        <span><i className="k-top" />Top 10 overall</span>
        <span><i className="k-pt" />{live ? 'Others · size = shots' : 'Others'}</span>
        <span><i className="k-med" />League median</span>
      </figcaption>
    </figure>
  );
}

// ── radar ───────────────────────────────────────────────────────────────

export interface RadarSeries { id: string; label: string; values: Record<CompKey, number>; tone: 'gold' | 'ink' | 'median' }

export function Radar({ series, size = 260 }: { series: RadarSeries[]; size?: number }) {
  const c = size / 2;
  const R = c - 46;
  // WGP at the top, then clockwise: SSQ, CE, BCC
  const pt = (k: number, v: number) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 2;
    const r = R * Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
    return [c + Math.cos(a) * r, c + Math.sin(a) * r] as const;
  };
  const poly = (vals: Record<CompKey, number>) => COMPONENTS.map((cm, k) => pt(k, vals[cm.k]).join(',')).join(' ');
  const ring = (f: number) => COMPONENTS.map((_, k) => pt(k, f).join(',')).join(' ');
  const desc = series.map((s) => `${s.label}: ${COMPONENTS.map((cm) => `${cm.short} ${fmt.comp(s.values[cm.k])}`).join(', ')}`).join('. ');
  return (
    <figure className="radar">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`The four components. ${desc}.`}>
        <g className="rings" aria-hidden="true">
          {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} points={ring(f)} />)}
          {COMPONENTS.map((_, k) => {
            const [x, y] = pt(k, 1);
            return <line key={k} x1={c} y1={c} x2={x} y2={y} />;
          })}
        </g>
        {series.map((s, i) => (
          <polygon key={s.id} className={`shape ${s.tone}`} points={poly(s.values)} style={{ animationDelay: `${i * 140}ms` }} />
        ))}
        {series.filter((s) => s.tone !== 'median').map((s) => COMPONENTS.map((cm, k) => {
          const [x, y] = pt(k, s.values[cm.k]);
          return <circle key={`${s.id}${cm.k}`} className={`vtx ${s.tone}`} cx={x} cy={y} r={2.6} />;
        }))}
        <g className="axis" aria-hidden="true">
          {COMPONENTS.map((cm, k) => {
            const [x, y] = pt(k, 1.13);
            const anchor = k === 1 ? 'start' : k === 3 ? 'end' : 'middle';
            return <text key={cm.k} x={k === 1 ? x - 18 : k === 3 ? x + 18 : x} y={k === 0 ? y + 2 : k === 2 ? y + 8 : y + 4} textAnchor={anchor}>{cm.short}</text>;
          })}
        </g>
      </svg>
      <figcaption className="chart-key">
        {series.map((s) => <span key={s.id}><i className={`k-${s.tone}`} />{s.label}</span>)}
      </figcaption>
    </figure>
  );
}

// ── rank shift ──────────────────────────────────────────────────────────

export interface Shift { key: string; name: string; a: number; b: number }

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
  const [hover, setHover] = useState<string | null>(null);
  const up = left.filter((s, i) => (ri.get(s.key) ?? i) < i).length;
  return (
    <figure className="bars shift">
      <svg width={w} height={H} role="img" onPointerLeave={() => setHover(null)}
        aria-label={`${items.length} players ranked ${aLabel.toLowerCase()} and ${bLabel.toLowerCase()}: ${up} move up the order, ${items.length - up} hold or fall.`}>
        <text className="colhead" x={lw} y={14} textAnchor="end">{aLabel}</text>
        <text className="colhead" x={w - 2} y={14} textAnchor="end">{bLabel}</text>
        {left.map((s, i) => {
          const j = ri.get(s.key) ?? i;
          const y1 = 34 + i * RH;
          const y2 = 34 + j * RH;
          const on = s.key === selected || s.key === hover;
          const cls = j < i ? 'up' : j > i ? 'down' : 'same';
          return (
            <g key={s.key} className={`srow ${cls}${on ? ' on' : ''}`} style={{ '--k': i } as React.CSSProperties}
              onPointerEnter={() => setHover(s.key)} onClick={() => onSelect(s.key)}>
              <rect className="hit" x={0} y={y1 - RH / 2} width={lw + 8} height={RH} />
              <rect className="hit" x={rx} y={y2 - RH / 2} width={w - rx} height={RH} />
              <text className={`rowname${on ? ' on' : ''}`} x={lw} y={y1 + 4} textAnchor="end">
                <tspan className="rk">{s.a}</tspan>{'  '}{s.name.length > 20 ? `${s.name.slice(0, 19)}…` : s.name}
              </text>
              <path className="draw link" pathLength={1}
                d={`M ${lw + 8} ${y1} C ${(lw + rx) / 2} ${y1}, ${(lw + rx) / 2} ${y2}, ${rx} ${y2}`} />
              <text className={`rowname${on ? ' on' : ''}`} x={rx + 8} y={y2 + 4}>#{s.b}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="chart-key">
        <span><i className="k-top" />Rises up the order</span>
        <span><i className="k-neg" />Falls or holds</span>
      </figcaption>
    </figure>
  );
}
