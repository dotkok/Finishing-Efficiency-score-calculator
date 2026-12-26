/**
 * What changes under a finger is held outside the page, so that only what
 * reads it is drawn again: the whole of Leagues takes a phone a third of a
 * second.
 */
import type { ReactNode } from 'react';
import { useSyncExternalStore } from 'react';

export interface Held<T> { get: () => T; set: (v: T) => void; on: (f: () => void) => () => void }
export const held = <T,>(first: T): Held<T> => {
  let now = first;
  const all = new Set<() => void>();
  return { get: () => now, set: (v) => { now = v; all.forEach((f) => f()); }, on: (f) => { all.add(f); return () => void all.delete(f); } };
};
export function Reads<T>({ of, children }: { of: Held<T>; children: (v: T) => ReactNode }) {
  return <>{children(useSyncExternalStore(of.on, of.get))}</>;
}

const narrow = typeof window === 'undefined' ? null : window.matchMedia('(max-width: 767px)');
/** As narrow as a phone: where the page's own styles go to one column. */
export const useSmall = () => useSyncExternalStore((f) => { narrow!.addEventListener('change', f); return () => narrow!.removeEventListener('change', f); }, () => narrow!.matches);
