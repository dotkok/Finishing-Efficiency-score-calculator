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

// ── Display helpers shared by the pages ───────────────────────────────────

export const LEAGUE_COLORS: Record<'dark' | 'light', Record<string, string>> = {
  dark: {
    'Premier League': '#00d4ff', 'La Liga': '#f59e0b', Bundesliga: '#ef4444',
    'Serie A': '#34d399', 'Ligue 1': '#a78bfa',
  },
  light: {
    'Premier League': '#0891b2', 'La Liga': '#d97706', Bundesliga: '#dc2626',
    'Serie A': '#059669', 'Ligue 1': '#7c3aed',
  },
};

export function leagueColor(league: string, theme: 'dark' | 'light'): string {
  return LEAGUE_COLORS[theme][league] ?? (theme === 'dark' ? '#00d4ff' : '#0891b2');
}

export function rgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${alpha})`;
}

/** "Updated 15 Mar 2026 · 14:57 UTC", the Dash navbar's format. */
export function updatedLabel(iso: string): string {
  const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return `Updated: ${iso}`;
  const mon = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  const p = (n: number) => String(n).padStart(2, '0');
  return `Updated ${p(d.getUTCDate())} ${mon} ${d.getUTCFullYear()} · ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}
