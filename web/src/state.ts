/**
 * The app's state lives in the URL hash, so every view is a link:
 *   #/?s=2026&role=3&by=fin&p=<player key>      (the whole-pitch board)
 *   #/finishing?s=2025&lg=Premier%20League&pos=F&min=20&p=<player key>
 *   #/compare?a=<key>&b=<key>     #/leagues?m=fes     #/calculator     #/about
 *   #/charts?p=<key>    #/shots?p=<key>    #/shots?k=league
 *   #/charts?ex=sh.xgps.gls.top.med   (the explorer: across.up.size.colour.lines)
 *   #/leagues?in=La%20Liga&vs=Serie%20A&club=<name>   (one league, the one beside it, the club open)
 *   &mins=900 (FES's minimum minutes)   &om=900 (Inchstone's)   ?s=2026e (Europe)
 *   &om=0 (Inchstone, with everyone under 450 minutes listed too, unranked)
 *   &p=<player key>&list=1 (the board, with them lit on it; without list=1 the
 *   Overview and Finishing open their page)
 * The season is 2026/27 when the link names none. A link from the FES app
 * (some setting but no season) meant 2025/26, so it still opens 2025/26; new
 * links always name the season when they carry anything else. The same goes for
 * the position: it is every one of them when the link is bare, and a link that
 * carries something but names none is from before 2026-12-16, when the app
 * started on midfielders, so it still opens on them; new ones say role=all.
 * Filter changes replace the history entry (no back-button spam); moving
 * between views pushes one.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Filters, PosKey, SeasonId } from './model.ts';
import { DEFAULT_FLOOR, FLOORS, isEurope, isEuropean, isLive, MINUTES } from './model.ts';
import type { LensId } from './out.ts';
import { ALL } from './out.ts';

export type View = 'overview' | 'finishing' | 'charts' | 'shots' | 'goals' | 'compare' | 'leagues' | 'calculator' | 'about';
export const VIEWS: View[] = ['overview', 'finishing', 'charts', 'shots', 'goals', 'compare', 'leagues', 'calculator', 'about'];
export type ShotsMode = 'player' | 'league';

export interface AppState {
  view: View;
  filters: Filters;
  /** The selected player (overview, finishing, charts, shots), or compare's A and B. */
  p: string | null;
  /** The board stays, with that player lit on it, where their page would open. */
  list: boolean;
  a: string | null;
  b: string | null;
  /** Leagues view metric. */
  m: string;
  /** Leagues view: the one opened, the one beside it, and the club chosen in it. */
  in: string | null;
  vs: string | null;
  club: string | null;
  /** Shots view: one player's season, or a league's shots. */
  k: ShotsMode;
  /** Charts' explorer, as "across.up.size.colour.lines"; null = its defaults. */
  ex: string | null;
}

const LENS_IDS: LensId[] = ['all', 'ball', 'duel', 'pass', 'crea', 'drib', 'chan', 'fin'];
/** 0 lists everyone who has played; the ranking itself still starts at 450. */
export const OUT_MINS = [0, 450, 900, 1200];
/** Where a link from before every position could be shown at once starts. */
const BEFORE_ALL = 2;
const DEFAULTS = { role: ALL, by: 'all' as LensId, mins: 450 };

export function parse(hash = window.location.hash): AppState {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const q = new URLSearchParams(query);
  const legacy: Record<string, View> = { rankings: 'overview', explore: 'overview', visualise: 'overview', method: 'overview' };
  const view = (VIEWS as string[]).includes(path) ? (path as View) : legacy[path] ?? 'overview';
  const sq = q.get('s');
  const season: SeasonId = sq === '2015' || sq === '2025' || sq === '2026' || sq === '2026e' ? sq
    : [...q.keys()].length ? '2025' : '2026';
  const min = Number(q.get('min'));
  const mins = Number(q.get('mins'));
  const role = q.has('role') ? Number(q.get('role')) : NaN;
  const older = !q.has('role') && season === '2026' && view !== 'finishing' && view !== 'shots' && view !== 'about' && [...q.keys()].some((k) => k !== 's');
  const by = q.get('by') as LensId | null;
  // an absent or empty one is not a nought: 450 is where it starts
  const om = q.get('om') ? Number(q.get('om')) : NaN;
  return {
    view,
    filters: {
      season,
      // a European chip on a league season (or the other way round) would empty the page
      leagues: (q.get('lg') ?? '').split(',').filter((lg) => lg && isEuropean(lg) === isEurope(season)),
      pos: (q.get('pos') === 'FMD' ? 'FMD' : 'F') as PosKey,
      floor: season === '2015' ? 20 : Number.isFinite(min) && q.has('min') ? Math.max(0, min) : DEFAULT_FLOOR(season),
      minutes: isLive(season) && Number.isFinite(mins) ? Math.max(0, mins) : 0,
      role: Number.isInteger(role) && role >= 0 && role <= 3 ? role : older ? BEFORE_ALL : DEFAULTS.role,
      by: by && LENS_IDS.includes(by) ? by : DEFAULTS.by,
      mins: OUT_MINS.includes(om) ? om : DEFAULTS.mins,
    },
    p: q.get('p'),
    list: q.get('list') === '1',
    a: q.get('a'),
    b: q.get('b'),
    m: q.get('m') ?? 'fes',
    in: q.get('in'),
    vs: q.get('vs'),
    club: q.get('club'),
    k: q.get('k') === 'league' ? 'league' : 'player',
    ex: q.get('ex'),
  };
}

export function serialize(s: AppState): string {
  const f = s.filters;
  const q = new URLSearchParams();
  if (f.leagues.length) q.set('lg', f.leagues.join(','));
  if (f.pos !== 'F') q.set('pos', f.pos);
  if (isLive(f.season) && f.floor !== DEFAULT_FLOOR(f.season)) q.set('min', String(f.floor));
  if (isLive(f.season) && f.minutes > 0) q.set('mins', String(f.minutes));
  if (f.season === '2026') {
    if (f.role !== DEFAULTS.role) q.set('role', String(f.role));
    if (f.by !== DEFAULTS.by) q.set('by', f.by);
    if (f.mins !== DEFAULTS.mins) q.set('om', String(f.mins));
  }
  if ((s.view === 'overview' || s.view === 'finishing' || s.view === 'charts' || s.view === 'shots' || s.view === 'goals') && s.p) q.set('p', s.p);
  if ((s.view === 'overview' || s.view === 'finishing') && s.p && s.list) q.set('list', '1');
  if (s.view === 'shots' && s.k === 'league') q.set('k', 'league');
  if (s.view === 'charts' && s.ex) q.set('ex', s.ex);
  if (s.view === 'compare') {
    if (s.a) q.set('a', s.a);
    if (s.b) q.set('b', s.b);
  }
  if (s.view === 'leagues') {
    if (s.m !== 'fes') q.set('m', s.m);
    if (s.in) q.set('in', s.in);
    if (s.in && s.vs) q.set('vs', s.vs);
    if (s.in && s.club) q.set('club', s.club);
  }
  if (f.season === '2026' && f.role === ALL && q.size) q.set('role', 'all');
  // the season first, and always beside anything else (see the note above)
  const rest = q.toString();
  const qs = f.season !== '2026' || rest ? `s=${f.season}${rest ? `&${rest}` : ''}` : '';
  return `#/${s.view === 'overview' ? '' : s.view}${qs ? `?${qs}` : ''}`;
}

export type Patch = Omit<Partial<AppState>, 'filters'> & { filters?: Partial<Filters> };

/**
 * `push` leaves the last page in the browser's history; 'open' also marks the
 * new entry as a player opened from the board behind it, so the way back to
 * the board is the browser's own.
 */
export type Update = (patch: Patch, push?: boolean | 'open') => void;
export const cameFromBoard = () => (window.history.state as { board?: boolean } | null)?.board === true;

export function useAppState(): [AppState, Update] {
  const [state, setState] = useState<AppState>(() => parse());
  useEffect(() => {
    const on = () => setState(parse());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  const update: Update = useCallback((patch, push = false) => {
    setState((cur) => {
      const filters = { ...cur.filters, ...(patch.filters ?? {}) };
      // into Europe and back: its competitions are not the leagues, and its
      // floors are lower. A floor the new field does not offer starts again
      if (isEurope(filters.season) !== isEurope(cur.filters.season)) {
        const { season } = filters;
        filters.leagues = [];
        if (filters.floor === DEFAULT_FLOOR(cur.filters.season) || !FLOORS(season).includes(filters.floor)) filters.floor = DEFAULT_FLOOR(season);
        if (!MINUTES(season).includes(filters.minutes)) filters.minutes = 0;
      }
      if (!isLive(filters.season)) {
        filters.floor = 20;
        filters.minutes = 0;
      }
      // choosing someone opens them, unless the board is asked to stay
      const next: AppState = { ...cur, ...(patch.p ? { list: false } : {}), ...patch, filters };
      const url = serialize(next);
      if (url !== window.location.hash) {
        try {
          if (push) window.history.pushState(push === 'open' ? { board: true } : null, '', url);
          else window.history.replaceState(window.history.state, '', url);
        } catch {
          /* the link stays as it was; the page still turns */
        }
      }
      return next;
    });
  }, []);
  return [state, update];
}
