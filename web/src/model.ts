/**
 * One shape for a ranked player, whichever season is on (Round R).
 * ================================================================
 * 2025/26 (Understat): scored live by the engine within the filtered
 *   population, with totals and shots.
 * 2015/16 (StatsBomb): ready-made boards from export_statsbomb_boards.py:
 *   scores, ranks, percentiles and components only (licence, S2). No totals,
 *   so anything that needs them hides itself when `totals` is absent.
 */
import type { Meta } from './data.ts';
import type { PlayerRow } from './engine/fes.ts';
import { queryPlayers, rankPopulation } from './engine/fes.ts';
import type { LensId, OutRow } from './out.ts';

/** 2026 = the current season: Bzzoiro Sports Data (S3, decided 2026-12-08; plan §9.11).
 *  2026e = its European competitions, a field of their own (plan §9.15). */
export type SeasonId = '2025' | '2015' | '2026' | '2026e';
/** Seasons the engine scores live from a published snapshot (2015/16 ships ready-made boards). */
export type LiveSeason = '2025' | '2026' | '2026e';
export const isLive = (s: SeasonId): s is LiveSeason => s !== '2015';
export const SEASON_LABEL: Record<SeasonId, string> = { '2026': '2026/27', '2026e': 'Europe 2026/27', '2025': '2025/26', '2015': '2015/16' };
/** Seasons from Bzzoiro Sports Data (one feed, one xG model). */
export const isBzzoiro = (s: SeasonId): s is '2026' | '2026e' => s === '2026' || s === '2026e';
export const isEurope = (s: SeasonId) => s === '2026e';
/** The shot floors a season offers, the one it starts on, and its minutes. Europe
 *  is 4 to 6 matches a team by December, so its floors sit lower: over 5 shots is
 *  still topped by three goals from six, over 10 (101 forwards) is not. */
export const FLOORS = (s: SeasonId) => (isEurope(s) ? [0, 5, 10, 20] : [0, 10, 20, 40]);
export const DEFAULT_FLOOR = (s: SeasonId) => (isEurope(s) ? 10 : 20);
export const MINUTES = (s: SeasonId) => (isEurope(s) ? [0, 180, 270, 360, 450] : [0, 450, 900, 1350, 1800]);
export type PosKey = 'F' | 'FMD';

export interface Filters {
  season: SeasonId;
  /** Empty = all leagues. */
  leagues: string[];
  pos: PosKey;
  /** Keeps Sh > floor (the engine's strict rule); 2015/16 is fixed at 20. */
  floor: number;
  /** Keeps Time >= minutes (the engine's minMinutes); 2025/26 only. */
  minutes: number;
  /** Inchstone: the position (0-3, or ALL for every one of them, out.ts), the score, and its own minutes floor. */
  role: number;
  by: LensId;
  mins: number;
}

export type CompKey = 'WGP' | 'SSQ' | 'CE' | 'BCC';
export const COMPONENTS: { k: CompKey; name: string; short: string }[] = [
  { k: 'WGP', name: 'Goal overperformance', short: 'Overperformance' },
  { k: 'SSQ', name: 'Shot selection', short: 'Shot selection' },
  { k: 'CE', name: 'Conversion', short: 'Conversion' },
  { k: 'BCC', name: 'Big-chance finishing', short: 'Big chances' },
];

export interface Totals {
  gls: number; xg: number; sh: number; npg: number; sot: number | null;
  bc: number | null; bcg: number | null; games: number; time: number | null;
  xg90: number | null; gPerSh: number; xgPerSh: number; gMinusXg: number; pens: number;
}

export interface Ranked {
  key: string;
  name: string;
  squad: string;
  league: string;
  rank: number;
  fes: number;
  pct: number;
  comps: { WGP: number; SSQ: number; CE: number; BCC: number };
  totals?: Totals;
  /** 2025/26 only: the engine row, for shots and the calculator. */
  row?: PlayerRow;
  /** Inchstone (out.ts): the score's name, the player's row, and their overall score. */
  sn?: string;
  o?: OutRow;
  all?: number;
  /** Inchstone: too few minutes to rank. Shown with their numbers, `rank` 0, and never among the ranked. */
  few?: boolean;
  /** Inchstone: how many the rank is out of, and, on a board of every position, which position that is (FW). */
  of?: number;
  mix?: string;
  /** Inchstone: opened by name while the filters leave them out, so they have no place here. */
  off?: boolean;
}
/** Their place as a label: "6", or "6 FW" on a board where each position has a sixth. */
export const placeOf = (r: Pick<Ranked, 'rank' | 'mix'>) => (r.mix ? `${r.rank} ${r.mix}` : `${r.rank}`);

export interface SbBoards {
  seasonLabel: string;
  source: string;
  credit: string;
  logo: string;
  licence: string;
  floor: number;
  notes: string[];
  cols: string[];
  leagues: string[];
  boards: Record<string, { label: string; n: number; rows: (string | number)[][] }>;
}

export const LEAGUE_ABBR: Record<string, string> = {
  'Premier League': 'PL', 'La Liga': 'LL', Bundesliga: 'BL', 'Serie A': 'SA', 'Ligue 1': 'L1',
  'Champions League': 'UCL', 'Europa League': 'UEL', 'Conference League': 'UECL',
};
const EUROPEAN = ['Champions League', 'Europa League', 'Conference League'];
export const isEuropean = (league: string) => EUROPEAN.includes(league);
/** Each league once: A to Z, and the European competitions in their own order. */
export const leaguesOf = (names: Iterable<string>) => [...new Set(names)]
  .sort((a, b) => EUROPEAN.indexOf(a) - EUROPEAN.indexOf(b) || a.localeCompare(b));
/** What a field's leagues are called: "league", or "competition" in Europe. */
export const unitOf = (leagues: readonly string[]) => (leagues.some(isEuropean) ? 'competition' : 'league');
/** "in the Bundesliga", "in the Champions League", but "in La Liga", "in Serie A", "in Ligue 1". */
export const theLeague = (lg: string) => (lg === 'Bundesliga' || lg === 'Premier League' || isEuropean(lg) ? `the ${lg}` : lg);
/** At or under this many shots a score is marked as thin. */
export const thinAt = (league: string) => (isEuropean(league) ? 10 : 20);

export const keyOf = (name: string, squad: string, league: string) => `${name}|${squad}|${league}`;

/** Lower case, accents off: "Mbappe" finds Mbappé, "muller" finds Müller. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/đ/g, 'd').replace(/ı/g, 'i');
/** As people type it: no accents, no apostrophes, a hyphen as a space. */
export const flat = (s: string) => fold(s).replace(/['’`.]/g, '').replace(/[-\s]+/g, ' ').trim();
/**
 * How well a player answers what was typed: 0 best, -1 not at all. People add
 * the club ("barco chelsea") and the feed leaves names out ("Estêvão Willian"
 * is only "Estêvão" in it), so both of those still count, last.
 */
export function nameMatch(name: string, q: string, club = ''): number {
  const nm = flat(name);
  const f = flat(q);
  if (!f) return -1;
  if (nm === f) return 0;
  const words = nm.split(' ');
  const typed = f.split(' ');
  if (typed.length === 1 && words.includes(f)) return 1;
  if (nm.startsWith(f)) return 2;
  const inName = (t: string) => words.some((w) => w.startsWith(t));
  if (typed.every(inName)) return 3;
  if (nm.includes(f)) return 4;
  if (typed.length < 2) return -1;
  const home = flat(club).split(' ');
  if (typed.some(inName) && typed.every((t) => inName(t) || home.some((w) => w.startsWith(t)))) return 5;
  return words.join('').length >= 4 && words.every((w) => typed.includes(w)) ? 6 : -1;
}
/** Does a typed name find this player (by name, club or league)? */
export const findsPlayer = (q: string) => {
  const f = flat(q);
  return (r: { name: string; squad: string; league: string }) =>
    nameMatch(r.name, q, r.squad) >= 0 || flat(r.squad).includes(f) || flat(r.league).includes(f);
};

const num = (v: number) => (Number.isFinite(v) ? v : NaN);

/** 2025/26: the engine, on the filtered population. */
export function rankLive(players: readonly PlayerRow[], f: Filters): Ranked[] {
  const pop = queryPlayers(players, {
    positions: f.pos === 'F' ? ['F'] : ['F', 'M', 'D'],
    leagues: f.leagues.length ? f.leagues : undefined,
    minShots: f.floor,
    minMinutes: f.minutes > 0 ? f.minutes : undefined,
  });
  return rankPopulation(pop).map((s) => {
    const r = s.row;
    const time = Number.isFinite(r.Time) ? r.Time : null;
    return {
      key: keyOf(r.Player, r.Squad, r.League), name: r.Player, squad: r.Squad, league: r.League,
      rank: s.rank, fes: s.fes, pct: s.percentile,
      comps: { WGP: num(s.WGP), SSQ: num(s.SSQ), CE: num(s.CE), BCC: num(s.BCC) },
      totals: {
        gls: r.Gls, xg: r.xG, sh: r.Sh, npg: r.npg, games: r.Games, time,
        sot: Number.isFinite(r.SoT) ? r.SoT : null,
        bc: Number.isFinite(r.BC) ? r.BC : null, bcg: Number.isFinite(r.BC_Goals) ? r.BC_Goals : null,
        xg90: time && time > 0 ? r.xG / (time / 90) : null,
        gPerSh: r.Sh > 0 ? r.Gls / r.Sh : 0, xgPerSh: r.Sh > 0 ? r.xG / r.Sh : 0,
        gMinusXg: r.Gls - r.xG, pens: Number.isFinite(r.npg) ? r.Gls - r.npg : 0,
      },
      row: r,
    };
  });
}

/** 2015/16: the ready-made board for these filters (league: all, or one). */
export function rankBoard(sb: SbBoards, f: Filters): Ranked[] {
  const lg = f.leagues.length === 1 ? f.leagues[0] : 'all';
  const b = sb.boards[`${f.pos}|${lg}`] ?? sb.boards[`${f.pos}|all`];
  const i = Object.fromEntries(sb.cols.map((c, k) => [c, k]));
  let rows = b.rows.map((r) => ({
    key: keyOf(String(r[i.Player]), String(r[i.Squad]), String(r[i.League])),
    name: String(r[i.Player]), squad: String(r[i.Squad]), league: String(r[i.League]),
    rank: Number(r[i.Rank]), fes: Number(r[i.FES]), pct: Number(r[i.Percentile]),
    comps: { WGP: Number(r[i.WGP]), SSQ: Number(r[i.SSQ]), CE: Number(r[i.CE]), BCC: Number(r[i.BCC]) },
  }));
  // several leagues picked (not one, not all): scores stay those of the
  // all-league board, which is the population they were scored in
  if (f.leagues.length > 1) rows = rows.filter((r) => f.leagues.includes(r.league));
  return rows;
}

/** Where a value sits in a population, 0-100: share of players at or below it. */
export function percentileOf(values: readonly number[], v: number): number {
  const finite = values.filter(Number.isFinite);
  if (!finite.length || !Number.isFinite(v)) return NaN;
  return (100 * finite.filter((x) => x <= v).length) / finite.length;
}

/** "Forwards with more than 20 shots, all leagues": the population every view names. */
export function populationLabel(f: Filters): string {
  const who = f.pos === 'F' ? 'Forwards' : 'Outfield players';
  const units = isEurope(f.season) ? 'competitions' : 'leagues';
  const lg = !f.leagues.length ? `all ${units}` : f.leagues.length === 1 ? f.leagues[0] : `${f.leagues.length} ${units}`;
  const mins = isLive(f.season) && f.minutes > 0 ? `, at least ${f.minutes} minutes` : '';
  return `${who}, more than ${f.floor} shots${mins}, ${lg}`;
}

/** League-level shot analysis, one schema for both seasons
 *  (export_statsbomb_leagues.py, scripts/league-zones.ts). */
export type Triple = [shots: number, goals: number, xg: number];
export interface LeagueAgg {
  matches: number;
  all: Triple;
  nonPenalty: Triple;
  penalties: Triple | null;
  bigChances: Triple | null;
  headers: Triple;
  /** [col, row, shots, goals, xg]: col 0 = the attacker's left, row 0 = nearest the goal line. */
  zones: [number, number, number, number, number][];
  far: Triple | null;
  /** [col, row, on target, goals]: col 0 = the shooter's left post, row 0 = under the bar. */
  mouth: [number, number, number, number][];
  by: { id: string; label: string; rows: [string, number, number, number][] }[];
}
export interface ZoneDoc {
  season: string;
  seasonLabel: string;
  source: string;
  credit: string;
  logo?: string;
  licence?: string;
  minShots: number;
  bigChanceXg: number;
  grid: { cols: number; rows: number; across: number; along: number };
  mouthGrid: number;
  leagues: string[];
  agg: Record<string, LeagueAgg>;
}

export type { Meta };
