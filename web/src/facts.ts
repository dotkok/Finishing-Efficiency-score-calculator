/**
 * Facts about a player's season, computed and never written (plan §6.3a).
 * =======================================================================
 * Every fact is a rank within the population on screen, which it names. Only
 * notable facts are kept (a #1, a top 3, a top 10), and "contrast" facts score
 * highest because they are the true and surprising ones: "#1 for goals, but
 * #17 at finishing them". Deterministic: the same player in the same view
 * always gets the same facts.
 */
import type { Ranked } from './model.ts';

export interface Fact { lead: string; detail: string; score: number }

type Metric = { label: string; get: (r: Ranked) => number | null; fmt: (v: number) => string; most: string };

const METRICS: Metric[] = [
  { label: 'goals', most: 'Most goals', get: (r) => r.totals?.gls ?? null, fmt: (v) => String(v) },
  { label: 'goals above xG', most: 'Most goals above xG', get: (r) => r.totals?.gMinusXg ?? null,
    fmt: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}` },
  { label: 'conversion', most: 'Best conversion', get: (r) => r.totals?.gPerSh ?? null,
    fmt: (v) => `${(v * 100).toFixed(1)}%` },
  { label: 'xG per shot', most: 'Best chances per shot', get: (r) => r.totals?.xgPerSh ?? null, fmt: (v) => v.toFixed(3) },
  { label: 'shots', most: 'Most shots', get: (r) => r.totals?.sh ?? null, fmt: (v) => String(v) },
  { label: 'penalty goals', most: 'Most penalty goals', get: (r) => r.totals?.pens ?? null, fmt: (v) => String(v) },
];

const COMPONENTS: Metric[] = [
  { label: 'goal overperformance', most: 'Top goal overperformance', get: (r) => r.comps.WGP, fmt: (v) => v.toFixed(2) },
  { label: 'shot selection', most: 'Top shot selection', get: (r) => r.comps.SSQ, fmt: (v) => v.toFixed(2) },
  { label: 'conversion', most: 'Top conversion', get: (r) => r.comps.CE, fmt: (v) => v.toFixed(2) },
  { label: 'big-chance finishing', most: 'Top big-chance finishing', get: (r) => r.comps.BCC, fmt: (v) => v.toFixed(2) },
];

function rankBy(board: readonly Ranked[], m: Metric, p: Ranked): { rank: number; value: number } | null {
  const v = m.get(p);
  if (v === null || !Number.isFinite(v)) return null;
  const higher = board.filter((r) => {
    const x = m.get(r);
    return x !== null && Number.isFinite(x) && x > v;
  }).length;
  return { rank: higher + 1, value: v };
}

/** "in the Bundesliga", "in the Premier League", but "in La Liga", "in Serie A", "in Ligue 1". */
const inLeague = (lg: string) => (lg === 'Bundesliga' || lg === 'Premier League' ? `the ${lg}` : lg);

export function factsFor(p: Ranked, board: readonly Ranked[], max = 4): Fact[] {
  const out: Fact[] = [];
  const leagues = new Set(board.map((r) => r.league));
  if (leagues.size > 1) {
    const peers = board.filter((r) => r.league === p.league);
    const k = peers.findIndex((r) => r.key === p.key) + 1;
    if (k === 1) out.push({ lead: `Best finisher in ${inLeague(p.league)}`, detail: `#1 of ${peers.length}`, score: 90 });
    else if (k > 0 && k <= 3) out.push({ lead: `#${k} in ${inLeague(p.league)}`, detail: `of ${peers.length}`, score: 60 });
  }
  const metrics = p.totals ? METRICS : COMPONENTS;
  for (const m of metrics) {
    const r = rankBy(board, m, p);
    if (!r || (m.label === 'penalty goals' && r.value < 3)) continue;
    if (r.rank === 1) out.push({ lead: m.most, detail: m.fmt(r.value), score: 80 });
    else if (r.rank <= 3) out.push({ lead: `#${r.rank} for ${m.label}`, detail: m.fmt(r.value), score: 50 });
    else if (r.rank <= 10) out.push({ lead: `Top 10 for ${m.label}`, detail: `#${r.rank} · ${m.fmt(r.value)}`, score: 30 });
    // the contrast: plenty of output, ordinary finishing
    if (m.label === 'goals' && r.rank <= 3 && p.rank > 10) {
      out.push({ lead: `#${r.rank} for goals, #${p.rank} at finishing them`,
        detail: `${p.totals!.gls} goals from ${p.totals!.xg.toFixed(1)} xG`, score: 100 });
    }
  }
  return out.sort((a, b) => b.score - a.score).slice(0, max);
}
