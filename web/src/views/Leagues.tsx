/**
 * Leagues at a glance (Round R; the user's 2026-11-23 request). One column per
 * league: its top five on the chosen metric, its median, and each player's
 * rank across all the leagues. FES here is scored across every league at
 * once, so the columns are comparable. Switching the metric re-sorts the
 * columns with a FLIP (rows glide to their new places; Full motion only).
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Ranked } from '../model.ts';
import { readTier } from '../theme/quality.ts';
import { fmt, Segmented } from '../ui/primitives.tsx';

type M = { id: string; label: string; get: (r: Ranked) => number; f: (v: number) => string };

const LIVE: M[] = [
  { id: 'fes', label: 'FES', get: (r) => r.fes, f: fmt.fes },
  { id: 'gls', label: 'Goals', get: (r) => r.totals?.gls ?? NaN, f: (v) => String(v) },
  { id: 'gmx', label: 'Goals − xG', get: (r) => r.totals?.gMinusXg ?? NaN, f: fmt.signed },
  { id: 'conv', label: 'Conversion', get: (r) => r.totals?.gPerSh ?? NaN, f: fmt.rate },
  { id: 'xg', label: 'xG', get: (r) => r.totals?.xg ?? NaN, f: fmt.xg },
];
const BOARD: M[] = [
  { id: 'fes', label: 'FES', get: (r) => r.fes, f: fmt.fes },
  { id: 'wgp', label: 'Overperformance', get: (r) => r.comps.WGP, f: fmt.comp },
  { id: 'ce', label: 'Conversion', get: (r) => r.comps.CE, f: fmt.comp },
  { id: 'ssq', label: 'Shot selection', get: (r) => r.comps.SSQ, f: fmt.comp },
];

const median = (v: number[]) => {
  const s = v.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};

export function Leagues({ board, population, metric, setMetric, onOpen }: {
  board: readonly Ranked[];
  population: string;
  metric: string;
  setMetric: (m: string) => void;
  onOpen: (key: string) => void;
}) {
  const live = board.some((r) => r.totals);
  const metrics = live ? LIVE : BOARD;
  const m = metrics.find((x) => x.id === metric) ?? metrics[0];
  const leagues = useMemo(() => [...new Set(board.map((r) => r.league))].sort(), [board]);
  const cols = useMemo(() => leagues.map((lg) => {
    const rows = board.filter((r) => r.league === lg);
    const top = [...rows].filter((r) => Number.isFinite(m.get(r))).sort((a, b) => m.get(b) - m.get(a)).slice(0, 5);
    return { lg, n: rows.length, med: median(rows.map(m.get)), top, max: Math.max(...rows.map(m.get).filter(Number.isFinite)) };
  }), [board, leagues, m]);
  const allMax = Math.max(...cols.map((c) => c.max));
  const allMin = Math.min(0, ...board.map(m.get).filter(Number.isFinite));

  // FLIP: rows that change place glide there
  const grid = useRef<HTMLDivElement>(null);
  const last = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    const els = grid.current?.querySelectorAll<HTMLElement>('[data-flip]') ?? [];
    const next = new Map<string, DOMRect>();
    const animate = readTier() === 'full';
    els.forEach((el) => {
      const k = el.dataset.flip!;
      const r = el.getBoundingClientRect();
      next.set(k, r);
      const was = last.current.get(k);
      if (animate && was && (was.top !== r.top || was.left !== r.left)) {
        el.animate([{ transform: `translate(${was.left - r.left}px, ${was.top - r.top}px)` }, { transform: 'none' }],
          { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      } else if (animate && !was) {
        // transform only: a stalled animation must never leave a row invisible
        el.animate([{ transform: 'translateY(8px)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
      }
    });
    last.current = next;
  }, [m.id, board]);

  const span = (allMax - allMin) || 1;
  const w = (v: number) => `${Math.max(2, ((v - allMin) / span) * 100)}%`;

  return (
    <div className="leagues">
      <div className="lg-bar">
        <Segmented label="Metric" value={m.id} options={metrics.map((x) => ({ value: x.id, label: x.label }))} onChange={setMetric} />
        <p className="kicker">{population} · scored across every league at once</p>
      </div>
      <div className="lg-grid" ref={grid}>
        {cols.map((c) => (
          <section key={c.lg} className="plate pad lg-col" aria-label={`${c.lg}, top five by ${m.label}`}>
            <header>
              <h2>{c.lg}</h2>
              <p className="kicker num">{c.n} players · median {m.f(c.med)}</p>
            </header>
            <ol>
              {c.top.map((r, k) => (
                <li key={r.key} data-flip={`${c.lg}:${r.key}`}>
                  <button type="button" onClick={() => onOpen(r.key)} className={r.rank <= 10 ? 'top10' : undefined}>
                    <span className="num k">{k + 1}</span>
                    <span className="who"><span className="name">{r.name}</span>
                      <span className="club"><span className="num" title="Rank across every league">#{r.rank}</span> · {r.squad}</span></span>
                    <span className="val num">{m.f(m.get(r))}</span>
                    <span className="track" aria-hidden="true"><span style={{ width: w(m.get(r)) }} />
                      <i className="med" style={{ left: w(c.med) }} /></span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <p className="hint">Gold marks a top-10 finisher across every league. The tick on each bar is the league's median.</p>
    </div>
  );
}
