/**
 * 2025/26 league-level shot analysis, in the schema the StatsBomb exporter
 * writes for 2015/16 (export_statsbomb_leagues.py), so one renderer draws both.
 * ===========================================================================
 *   node --experimental-strip-types scripts/league-zones.ts    (run by prebuild)
 *
 * Reads the snapshot's shot files, writes public/derived/zones-2025.json
 * (git-ignored, rebuilt every build; about 10 KB against the shot files'
 * 2.9 MB, so the League view never downloads them).
 *
 * Same rules as 2015/16: zones are 6.8 m x 5 m cells over the last 35 m,
 * non-penalty shots; across runs from the attacker's left (Understat 1 - Y,
 * checked 2026-11-27); a big chance is xG >= 0.35; nothing under 25 shots is
 * published (here for noise, not licence). Understat records no pressure,
 * technique or end location, so those breakdowns and the goal mouth are
 * 2015/16 only.
 *
 * A player who moved league mid-season carries their whole season in each
 * league's file (plan §2.8), so shots are de-duplicated and each match is
 * given to the league whose file holds most of its shots.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIN = 25;
const COLS = 10;
const ROWS = 7;
const ACROSS = 6.8;
const ALONG = 5;
const BIG = 0.35;

interface Shot { x: number; y: number; xG: number; outcome: string; on_target: number; situation: string; shot_type: string; match_id: string }
type Triple = [number, number, number];

const SITUATION: Record<string, string> = {
  OpenPlay: 'Open play', FromCorner: 'From a corner', SetPiece: 'Set piece', DirectFreekick: 'Direct free kick', Penalty: 'Penalty',
};
const SIT_ORDER = ['Open play', 'From a corner', 'Set piece', 'Direct free kick', 'Penalty'];
const BODY: Record<string, string> = { RightFoot: 'Right foot', LeftFoot: 'Left foot', Head: 'Head' };
const BODY_ORDER = ['Right foot', 'Left foot', 'Head', 'Other'];
const DISTANCE = ['Under 6 m', '6-12 m', '12-18 m', '18-25 m', '25 m and over'];

const meta = JSON.parse(readFileSync(join(WEB, 'public', 'data', 'meta.json'), 'utf8')) as {
  leagues: { name: string; shotsFile: string }[];
};

// every shot once, with the league its match belongs to
const seen = new Set<string>();
const shots: { s: Shot; file: string }[] = [];
const votes = new Map<string, Map<string, number>>();
for (const lg of meta.leagues) {
  const f = JSON.parse(readFileSync(join(WEB, 'public', 'data', lg.shotsFile), 'utf8')) as { cols: string[]; byPlayer: Record<string, unknown[][]> };
  for (const [pid, list] of Object.entries(f.byPlayer)) {
    for (const vals of list) {
      const o: Record<string, unknown> = {};
      f.cols.forEach((c, i) => (o[c] = vals[i]));
      const s = o as unknown as Shot;
      const v = votes.get(s.match_id) ?? new Map<string, number>();
      v.set(lg.name, (v.get(lg.name) ?? 0) + 1);
      votes.set(s.match_id, v);
      const k = `${pid}|${s.match_id}|${(o as { minute: number }).minute}|${s.x}|${s.y}|${s.xG}`;
      if (seen.has(k)) continue;
      seen.add(k);
      shots.push({ s, file: lg.name });
    }
  }
}
const leagueOf = (match: string) => [...(votes.get(match) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0][0] as string;

class Acc {
  shots = 0; goals = 0; xg = 0;
  add(s: Shot) { this.shots++; this.goals += s.outcome === 'goal' ? 1 : 0; this.xg += Number(s.xG) || 0; }
  t(): Triple { return [this.shots, this.goals, Math.round(this.xg * 100) / 100]; }
}
const tot = (xs: Shot[]): Triple => {
  const a = new Acc();
  xs.forEach((s) => a.add(s));
  return a.t();
};
const metres = (s: Shot) => [(1 - s.y) * 68, Math.max(0, (1 - s.x) * 105)] as const;
const isPen = (s: Shot) => s.situation === 'Penalty';

function dimension(xs: Shot[], key: (s: Shot) => string, order: string[], id: string, label: string) {
  const acc = new Map<string, Acc>();
  for (const s of xs) {
    const k = key(s);
    if (!acc.has(k)) acc.set(k, new Acc());
    acc.get(k)!.add(s);
  }
  const rows: [string, number, number, number][] = [];
  const other = new Acc();
  for (const n of order) {
    const a = acc.get(n);
    if (!a || !a.shots) continue;
    if (a.shots >= MIN && n !== 'Other') rows.push([n, ...a.t()]);
    else { other.shots += a.shots; other.goals += a.goals; other.xg += a.xg; }
  }
  if (other.shots >= MIN) rows.push(['Other', ...other.t()]);
  return rows.length > 1 ? { id, label, rows } : null;
}

function aggregate(xs: Shot[]) {
  const np = xs.filter((s) => !isPen(s));
  const pens = xs.filter(isPen);
  const big = xs.filter((s) => (Number(s.xG) || 0) >= BIG);
  const zones = new Map<string, Acc>();
  const far = new Acc();
  for (const s of np) {
    const [a, d] = metres(s);
    if (d >= ROWS * ALONG) { far.add(s); continue; }
    const k = `${Math.min(COLS - 1, Math.max(0, Math.floor(a / ACROSS)))},${Math.floor(d / ALONG)}`;
    if (!zones.has(k)) zones.set(k, new Acc());
    zones.get(k)!.add(s);
  }
  const dist = (s: Shot) => {
    const [a, d] = metres(s);
    const r = Math.hypot(a - 34, d);
    return DISTANCE[r < 6 ? 0 : r < 12 ? 1 : r < 18 ? 2 : r < 25 ? 3 : 4];
  };
  return {
    matches: new Set(xs.map((s) => s.match_id)).size,
    all: tot(xs),
    nonPenalty: tot(np),
    penalties: pens.length >= MIN ? tot(pens) : null,
    bigChances: big.length >= MIN ? tot(big) : null,
    headers: tot(xs.filter((s) => s.shot_type === 'Head')),
    zones: [...zones.entries()]
      .map(([k, a]) => [...k.split(',').map(Number), ...a.t()])
      .filter((z) => z[2] >= MIN)
      .sort((p, q) => p[0] - q[0] || p[1] - q[1]),
    far: far.shots >= MIN ? far.t() : null,
    mouth: [],
    by: [
      dimension(xs, (s) => SITUATION[s.situation] ?? 'Other', SIT_ORDER, 'situation', 'Situation'),
      dimension(xs, (s) => BODY[s.shot_type] ?? 'Other', BODY_ORDER, 'body', 'Body part'),
      dimension(np, dist, DISTANCE, 'distance', 'Distance (non-penalty)'),
    ].filter(Boolean),
  };
}

const byLeague = new Map<string, Shot[]>();
for (const { s } of shots) {
  const lg = leagueOf(s.match_id);
  if (!byLeague.has(lg)) byLeague.set(lg, []);
  byLeague.get(lg)!.push(s);
}
const leagues = [...byLeague.keys()].sort();
const agg: Record<string, ReturnType<typeof aggregate>> = {};
for (const lg of leagues) agg[lg] = aggregate(byLeague.get(lg)!);
agg.all = aggregate(shots.map((x) => x.s));

const doc = {
  schema: 1, season: '2025', seasonLabel: '2025/26', source: 'Understat', credit: 'Data: Understat. Analysis by Dotkok.',
  minShots: MIN, bigChanceXg: BIG, grid: { cols: COLS, rows: ROWS, across: ACROSS, along: ALONG }, mouthGrid: 3, leagues, agg,
};
mkdirSync(join(WEB, 'public', 'derived'), { recursive: true });
writeFileSync(join(WEB, 'public', 'derived', 'zones-2025.json'), JSON.stringify(doc));
console.log(`league-zones: ${agg.all.all[0]} shots, ${agg.all.all[1]} goals, ${agg.all.matches} matches, `
  + `${leagues.map((l) => `${l} ${agg[l].matches}`).join(', ')}`);
