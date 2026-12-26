/**
 * How the whole pitch stands (2026-12-26): as dots, as blocks on seven shelves,
 * or as a stand that turns. Studio says which of them there are (`pitch-look`
 * in ui/cards.ts); where there is more than one, whoever is reading chooses,
 * and finds it as they left it until they close the page.
 *
 * It is held outside the chart, since the words over it change as well.
 */
import { useSyncExternalStore } from 'react';
import type { Chosen } from '../ui/cards.ts';
import { look } from '../ui/cards.ts';

export type Way = 'dots' | 'blocks' | 'stand';
const OF: Record<Chosen<'pitch-look'>, readonly Way[]> = { dots: ['dots'], blocks: ['blocks', 'dots'], stand: ['stand', 'dots'], both: ['blocks', 'stand', 'dots'] };
/** The ways there are, the first of them first. */
export const WAYS = OF[look('pitch-look')];
export const SAID: Record<Way, string> = { dots: 'Dots', blocks: 'Blocks', stand: '3D stand' };

let now: Way = WAYS[0];
/** The stand could not be drawn on this computer, or did not load. */
let fell = false;
const all = new Set<() => void>();
const tell = () => all.forEach((f) => f());
const on = (f: () => void) => { all.add(f); return () => void all.delete(f); };
export const setWay = (w: Way) => { now = w; tell(); };
export const noStand = () => { fell = true; tell(); };
/**
 * The way it is shown, and the ways to choose from. The stand is for a page
 * that moves: under less motion, or where it cannot be drawn, the blocks take
 * its place, which say the same.
 */
export function useWay(moves: boolean): { way: Way; ways: readonly Way[] } {
  const asked = useSyncExternalStore(on, () => now);
  const flat = useSyncExternalStore(on, () => fell) || !moves;
  const as = (w: Way): Way => (w === 'stand' && flat ? 'blocks' : w);
  return { way: as(asked), ways: [...new Set(WAYS.map(as))] };
}
