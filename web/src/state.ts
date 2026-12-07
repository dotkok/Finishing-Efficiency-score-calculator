/**
 * The app's state lives in the URL hash, so every view is a link:
 *   #/?s=2025&lg=Premier%20League&pos=F&min=20&p=<player key>
 *   #/compare?a=<key>&b=<key>     #/leagues?m=fes     #/calculator
 * Filter changes replace the history entry (no back-button spam); moving
 * between views pushes one.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Filters, PosKey, SeasonId } from './model.ts';

export type View = 'overview' | 'compare' | 'leagues' | 'calculator';
export const VIEWS: View[] = ['overview', 'compare', 'leagues', 'calculator'];

export interface AppState {
  view: View;
  filters: Filters;
  /** The selected player (overview), or compare's A and B. */
  p: string | null;
  a: string | null;
  b: string | null;
  /** Leagues view metric. */
  m: string;
}

const DEFAULT_FLOOR = 20;

export function parse(hash = window.location.hash): AppState {
  const raw = hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  const q = new URLSearchParams(query);
  const legacy: Record<string, View> = { rankings: 'overview', explore: 'overview', visualise: 'overview', method: 'overview' };
  const view = (VIEWS as string[]).includes(path) ? (path as View) : legacy[path] ?? 'overview';
  const season: SeasonId = q.get('s') === '2015' ? '2015' : '2025';
  const min = Number(q.get('min'));
  return {
    view,
    filters: {
      season,
      leagues: (q.get('lg') ?? '').split(',').filter(Boolean),
      pos: (q.get('pos') === 'FMD' ? 'FMD' : 'F') as PosKey,
      floor: season === '2015' ? 20 : Number.isFinite(min) && q.has('min') ? Math.max(0, min) : DEFAULT_FLOOR,
    },
    p: q.get('p'),
    a: q.get('a'),
    b: q.get('b'),
    m: q.get('m') ?? 'fes',
  };
}

export function serialize(s: AppState): string {
  const q = new URLSearchParams();
  if (s.filters.season !== '2025') q.set('s', s.filters.season);
  if (s.filters.leagues.length) q.set('lg', s.filters.leagues.join(','));
  if (s.filters.pos !== 'F') q.set('pos', s.filters.pos);
  if (s.filters.season === '2025' && s.filters.floor !== DEFAULT_FLOOR) q.set('min', String(s.filters.floor));
  if (s.view === 'overview' && s.p) q.set('p', s.p);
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
      if (filters.season === '2015') filters.floor = 20;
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
