/**
 * The filter bar of Inchstone: leagues, position, minutes and the
 * search, and under it the score the whole page is about. Finishing is FES,
 * so choosing it hands the bar back to FES's own filters (Shell.tsx).
 */
import { useEffect, useRef } from 'react';
import { NEED } from '../find.ts';
import type { Filters } from '../model.ts';
import type { LensId, Role } from '../out.ts';
import { ALL, LENSES } from '../out.ts';
import { OUT_MINS } from '../state.ts';
import { FindNote } from './Missing.tsx';
import { Segmented } from './primitives.tsx';

/** Whatever sticks under the bar reads its real height from --filters-h. */
export function useBarHeight<T extends HTMLElement = HTMLDivElement>() {
  const bar = useRef<T>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty('--filters-h', `${Math.round(el.getBoundingClientRect().height)}px`));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--filters-h'); };
  }, []);
  return bar;
}

export function ScoreSwitch({ by, set, only }: { by: LensId; set: (l: LensId) => void; only?: LensId[] }) {
  return (
    <div className="wrap scores">
      <span className="f-label" aria-hidden="true">Score</span>
      <Segmented label="Which score" value={only && !only.includes(by) ? only[0] : by} onChange={set} options={LENSES.filter((l) => !only || only.includes(l.id)).map((l) => ({ value: l.id, label: l.name, title: l.what }))} />
    </div>
  );
}

export interface Hit { key: string; name: string; where: string; go: () => void }

export function OutBar({ filters, leagues, roles, set, search, setSearch, searchLabel, found, hits, showLeagues = true, showScore = true, only, low, noted }: {
  filters: Filters; leagues: string[]; roles: readonly Role[]; set: (f: Partial<Filters>) => void;
  search: string; setSearch: (s: string) => void; searchLabel?: string; found?: number | null; showLeagues?: boolean; showScore?: boolean; only?: LensId[];
  /** What the search finds, listed under the bar on a phone (the board itself is out of sight there). */
  hits?: { list: Hit[]; more: number } | null;
  /** This page can show those under 450 minutes, so the filter goes down to 0. */
  low?: boolean;
  /** There is no board here to say it: an empty search is answered under the bar on any screen. */
  noted?: boolean;
}) {
  const bar = useBarHeight();
  const toggle = (lg: string) => {
    const on = filters.leagues.includes(lg);
    const next = on ? filters.leagues.filter((x) => x !== lg) : [...filters.leagues, lg];
    set({ leagues: next.length === leagues.length ? [] : next });
  };
  const floors = low ? OUT_MINS : OUT_MINS.filter((n) => n >= NEED);
  return (
    <div ref={bar} className="filters outbar" role="search" aria-label="Filters">
      <div className="wrap filters-row">
        {showLeagues && (
          <div className="chips" role="group" aria-label="Leagues">
            <button type="button" className="chip" aria-pressed={!filters.leagues.length} onClick={() => set({ leagues: [] })}>All</button>
            {leagues.map((lg) => (
              <button key={lg} type="button" className="chip" aria-pressed={filters.leagues.includes(lg)} onClick={() => toggle(lg)}>{lg}</button>
            ))}
          </div>
        )}
        <div className="f-rest">
          <Segmented label="Position" value={String(filters.role)} onChange={(v) => set({ role: Number(v) })}
            options={[{ value: String(ALL), label: 'All', title: 'Every position. Each player is still scored and placed among their own' }, ...roles.map((r, i) => ({ value: String(i), label: r.name }))]} />
          <select className="input mins" aria-label="Minimum minutes played" value={String(low ? filters.mins : Math.max(NEED, filters.mins))}
            title={low ? `Keep players with at least this many minutes. More than 0 also lists everyone under ${NEED}, with their numbers but no rank` : `Keep players with at least this many minutes. This page is drawn from ${NEED} up`} onChange={(e) => set({ mins: Number(e.target.value) })}>
            {floors.map((n) => <option key={n} value={n}>{n ? `≥ ${n} min` : '> 0 min'}</option>)}
          </select>
        </div>
        {searchLabel && (
          <div className="search">
            <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={searchLabel} aria-label={searchLabel} data-search />
            {found !== null && found !== undefined && <span className="found num" aria-live="polite">{found}</span>}
          </div>
        )}
      </div>
      {hits && (
        <div className={`wrap hits${noted && !hits.list.length ? ' noted' : ''}`}>
          {hits.list.length ? (
            <ul aria-label="Players found">
              {hits.list.map((h) => (
                <li key={h.key}><button type="button" onClick={h.go}><span>{h.name}</span><span className="why">{h.where}</span></button></li>
              ))}
            </ul>
          ) : <FindNote q={search} lead="Nobody with that name is on this list." />}
          {hits.more > 0 && <p className="hint">And {hits.more} more on the board below.</p>}
        </div>
      )}
      {showScore && <ScoreSwitch by={filters.by} set={(by) => set({ by })} only={only} />}
    </div>
  );
}
