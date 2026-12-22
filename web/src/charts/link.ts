/**
 * What ties the charts together (2026-12-09).
 * - The hot player: point at someone anywhere (a dot, a bar, a row of the
 *   board) and they light up in every other chart on the page. It lives in a
 *   tiny store rather than React state, so a hover re-renders the marks that
 *   care about it and nothing else.
 * - The spotlight: a typed player, club or league. Matching marks stay
 *   bright and the rest step back. Nothing is re-scored: a spotlight looks
 *   at the same numbers, where a filter makes new ones.
 * - The hot shot: the same idea for one shot, across the map, the season's
 *   line and the goal mouth.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Shot } from '../data.ts';

function store<T>() {
  let now: T | null = null;
  let going = 0;
  const subs = new Set<() => void>();
  const subscribe = (f: () => void) => {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  };
  const set = (v: T | null) => {
    clearTimeout(going);
    if (v === now) return;
    now = v;
    subs.forEach((f) => f());
  };
  return {
    set,
    /** Off, unless somebody else is pointed at within a moment: the gap between two marks is not leaving. */
    ease: () => {
      clearTimeout(going);
      going = window.setTimeout(() => set(null), 140);
    },
    use: () => useSyncExternalStore(subscribe, () => now),
    useIs: (v: T) => useSyncExternalStore(subscribe, () => now === v),
  };
}

const player = store<string>();
export const setHot = player.set;
export const easeHot = player.ease;
export const useHot = player.use;
/** Only changes for the mark in question, so a long table re-renders two rows per hover. */
export const useIsHot = player.useIs;

/** Whoever is pointed at beside the player a page is about, to be laid over their shape: only that chart answers (ui/Near.tsx). */
const beside = store<string>();
export const setBeside = beside.set;
export const easeBeside = beside.ease;
export const useBeside = beside.use;

const shot = store<Shot>();
export const setHotShot = shot.set;
export const useHotShot = shot.use;

export type Spot = ReadonlySet<string> | null;
export const SpotContext = createContext<Spot>(null);
export const useSpot = () => useContext(SpotContext);
export const spotClass = (spot: Spot, k: string) => (!spot ? '' : spot.has(k) ? ' lit' : ' dim');
