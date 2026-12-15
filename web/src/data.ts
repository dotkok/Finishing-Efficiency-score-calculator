/**
 * The snapshot, loaded once, and the shapes the legacy charts expect.
 * ===================================================================
 * players.json + meta.json load at start (about 380 KB, 85 KB gzipped). A
 * league's shots-<league>.json loads the first time someone opens a player from
 * that league, then stays cached. Everything is a relative URL, so the build
 * works from any folder (the portfolio serves it from /artifacts/fes/).
 *
 * 2026/27 (Bzzoiro Sports Data, plan §9.11) lives in data/2026/ and has one
 * shot file per player (meta.shotsDir), fetched when that player is opened:
 * the source's licence rules out publishing a league's every shot as one file.
 * On the portfolio a daily job also saves it to the site's database, which
 * answers at live/2026/ (§9.12); the app uses whichever copy is newer. With
 * neither, it shows the empty page (SeasonAbsent). Its European competitions
 * (§9.15) work the same way, in data/2026-europe/ and live/2026-europe/.
 */

import { loadPlayers, rankPopulation } from './engine/fes.ts';
import type { PlayerRow, ScoredRow, Snapshot } from './engine/fes.ts';
import type { LiveSeason, SeasonId } from './model.ts';
import { isBzzoiro, leaguesOf } from './model.ts';

export interface Meta {
  season: number;
  seasonLabel: string;
  fetchedAt: string;
  sources: string[];
  counts: Record<string, number>;
  /** Rows the builder dropped, by rule (Bzzoiro: shoot-outs, own goals, repeats). */
  cleaning?: Record<string, number>;
  /** shotsFile is null when shots are one file per player (shotsDir). */
  leagues: { key: string; name: string; players: number; shotsFile: string | null }[];
  shotsDir?: string;
  bigChanceXg: number;
  caveats: string[];
  /** Share of each league's shots whose xG is the measured feed's (Bzzoiro). */
  xgMeasured?: Record<string, number>;
  /** Where the posts and bar sit on the source's goal-mouth scale (0-1), from its goals. */
  goalFrame?: { left: number; right: number; bar: number; from: number };
  /** Set by the loader: the folder this season's files live in. */
  base?: string;
}

/** The season's folder is not published yet (HTTP 404, or a dev server's HTML fallback). */
export class SeasonAbsent extends Error {}

/** Where a season may be found. The newest copy that answers wins. */
const BASES: Record<LiveSeason, string[]> = {
  '2025': ['./data/'],
  '2026': ['./live/2026/', './data/2026/'],
  '2026e': ['./live/2026-europe/', './data/2026-europe/'],
};
/** The live copy comes from a database that may be waking up; past this, the stored copy will do. */
const LIVE_WAIT_MS = 6000;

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
  /** 2026/27 only (Bzzoiro): xG on target, where it crossed the goal line (0-1), and whether xG was estimated. */
  xGOT?: number | null;
  gmy?: number | null;
  gmz?: number | null;
  est?: number | null;
}

export interface Dataset {
  meta: Meta;
  players: PlayerRow[];
  /** DataStore.all_leagues(): distinct leagues, alphabetical. */
  leagues: string[];
}

const nn = (v: number): number | null => (Number.isNaN(v) ? null : v);

async function getJson<T>(path: string, wait?: number): Promise<T> {
  const res = await fetch(path, wait ? { signal: AbortSignal.timeout(wait) } : undefined);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

const metas = new Map<LiveSeason, Promise<Meta>>();

/** A season's meta alone (about 2 KB): enough to know whether it is published. */
export function loadMeta(season: LiveSeason): Promise<Meta> {
  let p = metas.get(season);
  if (!p) {
    const bases = BASES[season];
    // an absent season answers 404, an empty 204, or HTML from a dev server's fallback
    const absent = (e: unknown) => e instanceof SyntaxError || String(e).includes('HTTP 404');
    p = Promise.allSettled(bases.map((base) =>
      getJson<Meta>(`${base}meta.json`, bases.length > 1 ? LIVE_WAIT_MS : undefined).then((m) => ({ ...m, base })),
    )).then((got) => {
      const found = got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : []))
        .sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt))[0];
      if (found) return found;
      const stored = (got[got.length - 1] as PromiseRejectedResult).reason as unknown;
      throw absent(stored) ? new SeasonAbsent(season) : stored;
    });
    p.catch(() => metas.delete(season));
    metas.set(season, p);
  }
  return p;
}

const datasets = new Map<LiveSeason, Promise<Dataset>>();

export function loadDataset(season: LiveSeason = '2025'): Promise<Dataset> {
  let p = datasets.get(season);
  if (!p) {
    p = loadMeta(season).then((meta) => getJson<Snapshot>(`${meta.base}players.json`).then((snap) => {
      const players = loadPlayers(snap);
      const leagues = leaguesOf(players.map((r) => r.League));
      return { meta, players, leagues };
    }));
    p.catch(() => datasets.delete(season)); // let a later visit retry
    datasets.set(season, p);
  }
  return p;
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
    return { meta: { ...meta, base: BASES['2025'][0] }, players, leagues: leaguesOf(players.map((p) => p.League)) };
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
  if (!entry || !entry.shotsFile) return null;
  const path = `${meta.base ?? BASES['2025'][0]}${entry.shotsFile}`;
  let p = shotFiles.get(path);
  if (!p) {
    p = getJson<ShotFile>(path);
    p.catch(() => shotFiles.delete(path)); // let a later open retry
    shotFiles.set(path, p);
  }
  return p;
}

/** One player's own file (the per-player layout, 2026/27); null if they have none. */
const playerFiles = new Map<string, Promise<ShotFile | null>>();
function playerFile(meta: Meta, id: string): Promise<ShotFile | null> {
  const path = `${meta.base ?? BASES['2025'][0]}${meta.shotsDir}/${encodeURIComponent(id)}.json`;
  let p = playerFiles.get(path);
  if (!p) {
    p = getJson<{ cols: string[]; shots: unknown[][] }>(path).then(
      (f) => ({ cols: f.cols, byPlayer: { [id]: f.shots } }),
      (e: unknown) => {
        if (String(e).includes('HTTP 404')) return null; // no shots on record
        playerFiles.delete(path);
        throw e;
      });
    playerFiles.set(path, p);
  }
  return p;
}

const rowsOf = (file: ShotFile | null | undefined, id: string): Shot[] | null => {
  const list = file?.byPlayer[id];
  if (!file || !list || !list.length) return null;
  return list.map((vals) => {
    const o: Record<string, unknown> = {};
    file.cols.forEach((c, i) => (o[c] = vals[i]));
    return o as unknown as Shot;
  });
};

/** A row's own shots (by its id: in its league's shot file, or its own file). */
export async function shotsFor(meta: Meta, row: Pick<PlayerRow, '_us_id' | 'League'>): Promise<Shot[] | null> {
  if (!row._us_id) return null;
  if (meta.shotsDir) return rowsOf(await playerFile(meta, row._us_id), row._us_id);
  return rowsOf(await shotFile(meta, row.League), row._us_id);
}

/** 2015/16 ready-made boards (scores and ranks only; see model.ts). */
let sbPromise: Promise<unknown> | null = null;
export function loadSbBoards<T>(): Promise<T> {
  sbPromise ??= getJson<T>('./data/sb-2015-16.json');
  return sbPromise as Promise<T>;
}

/** League-level shot analysis: 2025/26 built at prebuild, 2026/27 with its season, 2015/16 exported from StatsBomb. */
const zonePromises = new Map<SeasonId, Promise<unknown>>();
export function loadZones<T>(season: SeasonId): Promise<T> {
  let p = zonePromises.get(season);
  if (!p) {
    p = isBzzoiro(season) ? loadMeta(season).then((m) => getJson<T>(`${m.base}zones.json`))
      : getJson<T>(season === '2015' ? './data/sb-2015-16-leagues.json' : './derived/zones-2025.json');
    p.catch(() => zonePromises.delete(season));
    zonePromises.set(season, p);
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
  return shotsFor(ds.meta, row);
}

// ── Display helpers ─────────────────────────────────────────────────────────

/** "Updated 15 Mar 2026 · 14:57 UTC", the Dash navbar's format. */
export function updatedLabel(iso: string): string {
  // 2025/26 stores naive UTC ('…T14:57:15'); 2026/27 carries its offset ('…+00:00')
  const d = new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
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
