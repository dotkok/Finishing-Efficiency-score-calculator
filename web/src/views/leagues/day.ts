/** The match pointed at, for every chart of a club's page at once. Like charts/link.ts, a small store and not React state, so a hover redraws the marks that care and nothing else. */
import { useSyncExternalStore } from 'react';

let now: string | null = null;
const subs = new Set<() => void>();
export const setDay = (d: string | null) => {
  if (d === now) return;
  now = d;
  subs.forEach((f) => f());
};
export const useDay = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);
