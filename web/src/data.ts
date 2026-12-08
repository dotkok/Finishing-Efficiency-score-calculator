/**
 * The snapshot, loaded once, and the shapes the legacy charts expect.
 * ===================================================================
 * players.json + meta.json load at start (about 380 KB, 85 KB gzipped). A
 * league's shots-<league>.json loads the first time someone opens a player from
 * that league, then stays cached. Everything is a relative URL, so the build
 * works from any folder (the portfolio serves it from /artifacts/fes/).
 */

import { loadPlayers, rankPopulation } from './engine/fes.ts';
import type { PlayerRow, ScoredRow, Snapshot } from './engine/fes.ts';

export interface Meta {
  season: number;
  seasonLabel: string;
  fetchedAt: string;
  sources: string[];
  counts: Record<string, number>;
  leagues: { key: string; name: string; players: number; shotsFile: string }[];
  bigChanceXg: number;
  caveats: string[];
}

/** One player as the Dash callbacks sent it to the D3 renderers. */
export interface ChartPlayer {
  Player: string;
  Squad: string;
  League: string;
  Gls: number;
  xG: number;
  Sh: number;
  'Finishing Efficiency': number | null;
  Percentile: number;
  Rank: number;
  WGP: number | null;
  SSQ: number | null;
  CE: number | null;
  BCC: number | null;
  /** Not in the Dash payload (so its modal always showed "—"); added for the modal. */
  SoT: number | null;
  /** Minutes, and xG per 90 (the sky's x axis); null when minutes are unknown. */
  Time: number | null;
  xg90: number | null;
}

export interface Shot {
  x: number;
  y: number;
  xG: number;
  outcome: string;
  on_target: number;
  minute: number;
  situation: string;
  shot_type: string;
  match_id: string;
  date: string;
}

export interface Dataset {
  meta: Meta;
  players: PlayerRow[];
  /** DataStore.all_leagues(): distinct leagues, alphabetical. */
  leagues: string[];
}

const nn = (v: number): number | null => (Number.isNaN(v) ? null : v);

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

let datasetPromise: Promise<Dataset> | null = null;

export function loadDataset(): Promise<Dataset> {
  datasetPromise ??= Promise.all([
    getJson<Snapshot>('./data/players.json'),
    getJson<Meta>('./data/meta.json'),
  ]).then(([snap, meta]) => {
    const players = loadPlayers(snap);
    const leagues = [...new Set(players.map((p) => p.League))].sort();
    return { meta, players, leagues };
  });
  return datasetPromise;
}

let homePromise: Promise<Dataset> | null = null;

/**
 * Home's own rows (scripts/home-data.ts: forwards with more than 20 shots,
 * proven at build to rank exactly as the full snapshot ranks them). About
 * 21 KB gzipped against 125 KB, so the first view fits its budget.
 */
export function loadHome(): Promise<Dataset> {
  homePromise ??= Promise.all([
    getJson<Snapshot>('./derived/home.json'),
    getJson<Meta>('./data/meta.json'),
  ]).then(([snap, meta]) => {
    const players = loadPlayers(snap);
    return { meta, players, leagues: [...new Set(players.map((p) => p.League))].sort() };
  });
  return homePromise;
}

/** ranked[available].to_dict("records"), as the Dash pages built it. */
export function toChart(s: ScoredRow): ChartPlayer {
  return {
    Player: s.row.Player,
    Squad: s.row.Squad,
    League: s.row.League,
    Gls: s.row.Gls,
    xG: s.row.xG,
    Sh: s.row.Sh,
    'Finishing Efficiency': nn(s.fes),
    Percentile: s.percentile,
    Rank: s.rank,
    WGP: nn(s.WGP),
    SSQ: nn(s.SSQ),
    CE: nn(s.CE),
    BCC: nn(s.BCC),
    SoT: nn(s.row.SoT),
    Time: nn(s.row.Time),
    xg90: s.row.Time > 0 ? s.row.xG / (s.row.Time / 90) : null,
  };
}

export function rankForCharts(rows: readonly PlayerRow[]): ChartPlayer[] {
  return rankPopulation(rows).map(toChart);
}

// ── Shots ──────────────────────────────────────────────────────────────────

interface ShotFile {
  cols: string[];
  byPlayer: Record<string, unknown[][]>;
}

const shotFiles = new Map<string, Promise<ShotFile>>();

function shotFile(meta: Meta, league: string): Promise<ShotFile> | null {
  const entry = meta.leagues.find((l) => l.name === league);
  if (!entry) return null;
  let p = shotFiles.get(entry.shotsFile);
  if (!p) {
    p = getJson<ShotFile>(`./data/${entry.shotsFile}`);
    p.catch(() => shotFiles.delete(entry.shotsFile)); // let a later open retry
    shotFiles.set(entry.shotsFile, p);
  }
  return p;
}

/** A row's own shots (by its Understat id, in its league's shot file). */
export async function shotsFor(meta: Meta, row: PlayerRow): Promise<Shot[] | null> {
  if (!row._us_id) return null;
  const file = await shotFile(meta, row.League);
  const list = file?.byPlayer[row._us_id];
  if (!file || !list || !list.length) return null;
  return list.map((vals) => {
    const o: Record<string, unknown> = {};
    file.cols.forEach((c, i) => (o[c] = vals[i]));
    return o as unknown as Shot;
  });
}

/** 2015/16 ready-made boards (scores and ranks only; see model.ts). */
let sbPromise: Promise<unknown> | null = null;
export function loadSbBoards<T>(): Promise<T> {
  sbPromise ??= getJson<T>('./data/sb-2015-16.json');
  return sbPromise as Promise<T>;
}

/** League-level shot analysis: 2025/26 built at prebuild, 2015/16 exported from StatsBomb. */
const zonePromises = new Map<string, Promise<unknown>>();
export function loadZones<T>(season: '2025' | '2015'): Promise<T> {
  const path = season === '2015' ? './data/sb-2015-16-leagues.json' : './derived/zones-2025.json';
  let p = zonePromises.get(path);
  if (!p) {
    p = getJson<T>(path);
    p.catch(() => zonePromises.delete(path));
    zonePromises.set(path, p);
  }
  return p as Promise<T>;
}

/**
 * DataStore.player_shots(name): the FIRST row with that name (rowid order)
 * decides whose shots these are, exactly as the Dash app's
 * `SELECT _us_id FROM players WHERE Player = ? LIMIT 1` did.
 */
export async function playerShots(ds: Dataset, name: string): Promise<Shot[] | null> {
  const row = ds.players.find((p) => p.Player === name);
  if (!row || !row._us_id) return null;
  const file = await shotFile(ds.meta, row.League);
  const list = file?.byPlayer[row._us_id];
  if (!file || !list || !list.length) return null;
  return list.map((vals) => {
    const o: Record<string, unknown> = {};
    file.cols.forEach((c, i) => (o[c] = vals[i]));
    return o as unknown as Shot;
  });
}

// ── Display helpers ─────────────────────────────────────────────────────────

/** "Updated 15 Mar 2026 · 14:57 UTC", the Dash navbar's format. */
export function updatedLabel(iso: string): string {
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return `Updated: ${iso}`;
  const mon = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  const p = (n: number) => String(n).padStart(2, '0');
  return `Updated ${p(d.getUTCDate())} ${mon} ${d.getUTCFullYear()} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** "The light you're seeing left the pitch on 15 March 2026: 258 days ago" (§6.1). */
export function starlight(iso: string, now = new Date()): { date: string; days: number } {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const days = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { date, days };
}
