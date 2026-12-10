/**
 * The app's state lives in the URL hash, so every view is a link:
 *   #/?s=2025&lg=Premier%20League&pos=F&min=20&p=<player key>
 *   #/compare?a=<key>&b=<key>     #/leagues?m=fes     #/calculator
 *   #/charts?p=<key>    #/shots?p=<key>    #/shots?k=league   (Round R2)
 *   #/charts?ex=sh.xgps.gls.top.med   (the explorer: across.up.size.colour.lines)
 *   &mins=900 (minimum minutes)    ?s=2026 (the current season)    ?s=2026e (its European competitions)
 * Filter changes replace the history entry (no back-button spam); moving
 * between views pushes one.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Filters, PosKey, SeasonId } from './model.ts';
import { DEFAULT_FLOOR, FLOORS, isEurope, isEuropean, isLive, MINUTES } from './model.ts';

export type View = 'overview' | 'charts' | 'shots' | 'compare' | 'leagues' | 'calculator';
export const VIEWS: View[] = ['overview', 'charts', 'shots', 'compare', 'leagues', 'calculator'];
export type ShotsMode = 'player' | 'league';

export interface AppState {
  view: View;
  filters: Filters;
  /** The selected player (overview), or compare's A and B. */
  p: string | null;
  a: string | null;
  b: string | null;
  /** Leagues view metric. */
  m: string;
  /** Shots view: one player's season, or a league's shots. */
  k: ShotsMode;
  /** Charts' explorer, as "across.up.size.colour.lines"; null = its defaults. */
  ex: string | null;
}

export function parse(hash = window.location.hash): AppState {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const q = new URLSearchParams(query);
  const legacy: Record<string, View> = { rankings: 'overview', explore: 'overview', visualise: 'overview', method: 'overview' };
  const view = (VIEWS as string[]).includes(path) ? (path as View) : legacy[path] ?? 'overview';
  const sq = q.get('s');
  const season: SeasonId = sq === '2015' || sq === '2026' || sq === '2026e' ? sq : '2025';
  const min = Number(q.get('min'));
  const mins = Number(q.get('mins'));
  return {
    view,
    filters: {
      season,
      // a European chip on a league season (or the other way round) would empty the page
      leagues: (q.get('lg') ?? '').split(',').filter((lg) => lg && isEuropean(lg) === isEurope(season)),
      pos: (q.get('pos') === 'FMD' ? 'FMD' : 'F') as PosKey,
      floor: season === '2015' ? 20 : Number.isFinite(min) && q.has('min') ? Math.max(0, min) : DEFAULT_FLOOR(season),
      minutes: isLive(season) && Number.isFinite(mins) ? Math.max(0, mins) : 0,
    },
    p: q.get('p'),
    a: q.get('a'),
    b: q.get('b'),
    m: q.get('m') ?? 'fes',
    k: q.get('k') === 'league' ? 'league' : 'player',
    ex: q.get('ex'),
  };
}

export function serialize(s: AppState): string {
  const q = new URLSearchParams();
  if (s.filters.season !== '2025') q.set('s', s.filters.season);
  if (s.filters.leagues.length) q.set('lg', s.filters.leagues.join(','));
  if (s.filters.pos !== 'F') q.set('pos', s.filters.pos);
  if (isLive(s.filters.season) && s.filters.floor !== DEFAULT_FLOOR(s.filters.season)) q.set('min', String(s.filters.floor));
  if (isLive(s.filters.season) && s.filters.minutes > 0) q.set('mins', String(s.filters.minutes));
  if ((s.view === 'overview' || s.view === 'charts' || s.view === 'shots') && s.p) q.set('p', s.p);
  if (s.view === 'shots' && s.k === 'league') q.set('k', 'league');
  if (s.view === 'charts' && s.ex) q.set('ex', s.ex);
  if (s.view === 'compare') {
    if (s.a) q.set('a', s.a);
    if (s.b) q.set('b', s.b);
  }
  if (s.view === 'leagues' && s.m !== 'fes') q.set('m', s.m);
  const qs = q.toString();
  return `#/${s.view === 'overview' ? '' : s.view}${qs ? `?${qs}` : ''}`;
}

export type Patch = Omit<Partial<AppState>, 'filters'> & { filters?: Partial<Filters> };

export function useAppState(): [AppState, (patch: Patch, push?: boolean) => void] {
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
  const update = useCallback((patch: Patch, push = false) => {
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
      const next: AppState = { ...cur, ...patch, filters };
      const url = serialize(next);
      if (url !== window.location.hash) {
        if (push) window.history.pushState(null, '', url);
        else window.history.replaceState(null, '', url);
      }
      return next;
    });
  }, []);
  return [state, update];
}
