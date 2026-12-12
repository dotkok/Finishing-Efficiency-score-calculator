/** Which score the charts are drawing: null is FES, as it always was. */
import { createContext, useContext } from 'react';
import type { Lens } from '../out.ts';
import { measure, measuresFor } from './measures.ts';
import type { Measure } from './measures.ts';

export const LensContext = createContext<Lens | null>(null);
export const useLens = () => useContext(LensContext);
/** The measures on offer, and one of them by name. */
export function useMeasures(live: boolean) {
  const L = useLens();
  const all: Measure[] = L ? L.measures : measuresFor(live);
  const pick = (id: string, fallback?: string): Measure => (L ? all.find((m) => m.id === id) ?? all.find((m) => m.id === fallback) ?? all[0] : measure(id, live, fallback));
  return { L, all, pick };
}
