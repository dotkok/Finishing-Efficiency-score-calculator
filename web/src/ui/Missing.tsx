/**
 * "Why can't I find them?" A search that finds nobody on the board looks
 * through everyone in the season (find.ts) and says why each one it finds is
 * not there, with the button that brings them in: 261 minutes where the list
 * starts at 450, another position, a league switched off, too few shots. A
 * name nobody has gets the nearest spellings instead.
 *
 * Everyone is one file the finishing board already uses (about 85 KB), so it
 * is fetched the first time a search needs it and kept.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Dataset } from '../data.ts';
import { loadDataset } from '../data.ts';
import type { Answer, Miss, Someone } from '../find.ts';
import { everyone, reasonOf, whereAre } from '../find.ts';
import type { Filters } from '../model.ts';
import { isLive, nameMatch, SEASON_LABEL } from '../model.ts';
import type { OutData, OutRow } from '../out.ts';
import './find.css';

/** A search shorter than this finds half the league. */
export const ENOUGH = 3;

export interface Finder {
  state: 'idle' | 'asked' | 'ready' | 'failed';
  /** Someone is looking: fetch everyone, once. */
  ask: () => void;
  answer: (q: string) => Answer;
  /** Change the filters so they are on the board, and open them: here, or with `then` where a page chooses its own player. */
  bring: (fix: Partial<Filters>, who: Someone, then?: (key: string) => void) => void;
  /** Where a page draws only the ranked: the page the button goes to instead, for someone with too few minutes. */
  over: string;
  /** Is this player on the board as it stands? */
  here: (key: string) => boolean;
  season: string;
  /** "in the top five leagues", for a name nobody has. */
  where: string;
}
export const FindContext = createContext<Finder | null>(null);

/** Everyone in the season, when asked for; `out` is null where the board is FES's. */
export function useFinder({ filters, out, few, here, bring, over }: {
  filters: Filters; out: OutData | null; few: ReadonlyMap<number, OutRow> | null;
  here: (key: string) => boolean; bring: Finder['bring']; over: string;
}): Finder {
  const { season } = filters;
  const [got, setGot] = useState<{ season: string; d: Dataset | 'asked' | 'failed' } | null>(null);
  const mine = got?.season === season ? got.d : null;
  const ask = useCallback(() => {
    if (!isLive(season) || (mine && mine !== 'failed')) return;
    setGot({ season, d: 'asked' });
    const keep = (d: Dataset | 'failed') => setGot((g) => (g?.season === season ? { season, d } : g));
    loadDataset(season).then(keep, () => keep('failed'));
  }, [season, mine]);
  const all = useMemo(() => (mine && typeof mine === 'object' ? everyone(mine, out, few) : null), [mine, out, few]);
  const answer = useCallback((q: string): Answer => (all ? whereAre(q, all, filters, out) : { misses: [], near: [] }), [all, filters, out]);
  return useMemo(() => ({
    state: all ? 'ready' : mine === 'failed' ? 'failed' : mine === 'asked' ? 'asked' : 'idle', ask, answer, bring, here, over,
    season: SEASON_LABEL[season], where: season === '2026e' ? 'in the three European competitions' : 'in the top five leagues',
  }), [all, mine, ask, answer, bring, here, over, season]);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The button: what it changes, and where that will be seen. */
const says = (m: Miss, over: string) => cap(m.act) + (over && m.fix?.mins === 0 ? over : '');
const SHOW = 3;

/**
 * The notice. `onPick` is for a place that chooses a player itself (Compare,
 * Shots): the filters move, then it is told whom to take.
 */
export function FindNote({ q, onPick, onSearch, lead }: {
  q: string;
  onPick?: (key: string) => void;
  /** Put another name in the search (a spelling it offers). */
  onSearch?: (name: string) => void;
  /** Say first that nobody here matches: off where the place already has. */
  lead?: string;
}) {
  const f = useContext(FindContext);
  const t = q.trim();
  const long = t.length >= ENOUGH;
  const { state } = f ?? { state: 'idle' as const };
  useEffect(() => { if (long && state === 'idle') f?.ask(); }, [long, state, f]);
  const a = useMemo(() => (long && f ? f.answer(t) : null), [long, f, t]);
  if (!f || !a) return lead ? <p className="find-lead">{lead}</p> : null;
  const go = (m: Pick<Miss, 'fix' | 'who'>) => f.bring(m.fix ?? {}, m.who, onPick);
  const near = (s: Someone) => {
    const m = f.answer(s.name).misses.find((x) => x.who.key === s.key);
    if (m?.fix) go(m);
    else if (!m && f.here(s.key)) go({ who: s, fix: null });
    else onSearch?.(s.name);
  };
  return (
    // pressing the words keeps the typing where it was, so a list that closes on leaving stays open
    <div className="find-note" aria-live="polite" onMouseDown={(e) => { if (!(e.target as Element).closest('button')) e.preventDefault(); }}>
      {lead && <p className="find-lead">{lead}</p>}
      {state === 'asked' && <p className="hint">Looking through everyone else…</p>}
      {state === 'failed' && <p className="hint">The rest of the season’s players could not be fetched, so this only covers the list as it is. <button type="button" className="link" onClick={f.ask}>Try again</button></p>}
      {state === 'ready' && a.misses.slice(0, SHOW).map((m) => (
        <div key={m.who.key} className="find-miss">
          <p><b>{m.who.name}</b> <span className="club">{m.who.squad.replace(/,(?=\S)/g, ', ')}</span> {reasonOf(m)}</p>
          {m.fix && <button type="button" className="pill" onClick={() => go(m)}>{says(m, f.over)}</button>}
        </div>
      ))}
      {state === 'ready' && a.misses.length > SHOW && (
        <div className="namechips find-more" role="group" aria-label="Others with that name">
          {a.misses.slice(SHOW, SHOW + 8).map((m) => (
            m.fix ? <button key={m.who.key} type="button" className="chip" title={`${m.who.name} ${reasonOf(m)}`} onClick={() => go(m)}>{m.who.name} <span className="why">{m.short}</span></button>
              : <span key={m.who.key} className="hint">{m.who.name} <span className="why">{m.short}</span></span>
          ))}
          {a.misses.length > SHOW + 8 && <span className="hint">and {a.misses.length - SHOW - 8} more: type more of the name</span>}
        </div>
      )}
      {state === 'ready' && !a.misses.length && (a.near.length ? (
        <p className="find-near">Nobody is called “{t}”. Did you mean {a.near.map((s, i) => (
          <span key={s.key}>{i ? (i === a.near.length - 1 ? ' or ' : ', ') : ''}<button type="button" className="link" onClick={() => near(s)}>{s.name}</button></span>
        ))}?</p>
      ) : (
        <p className="hint">Nobody called “{t}” has played {f.where} in {f.season}, so there is nothing to show. Names follow the data’s own spelling: a surname alone finds the most.</p>
      ))}
    </div>
  );
}

/** Who else answers to the name but is not on the list, when the list has found somebody. */
export function othersOf(f: Finder | null, q: string, most = 6): Miss[] {
  if (!f || f.state !== 'ready' || q.trim().length < ENOUGH) return [];
  return f.answer(q).misses.filter((m) => m.fix && nameMatch(m.who.name, q, m.who.squad) >= 0).slice(0, most);
}
export function FindAlso({ q, onPick }: { q: string; onPick?: (key: string) => void }) {
  const f = useContext(FindContext);
  const long = q.trim().length >= ENOUGH;
  const state = f?.state;
  useEffect(() => { if (long && state === 'idle') f?.ask(); }, [long, state, f]);
  const also = othersOf(f, q, 4);
  if (!also.length) return null;
  return (
    <div className="namechips find-also" role="group" aria-label="Not on this list">
      <span className="f-label">Not listed</span>
      {also.map((m) => (
        <button key={m.who.key} type="button" className="chip" title={`${m.who.name} ${reasonOf(m)} ${says(m, f!.over)}`} onClick={() => f!.bring(m.fix!, m.who, onPick)}>{m.who.name} <span className="why">{m.short}</span></button>
      ))}
    </div>
  );
}
