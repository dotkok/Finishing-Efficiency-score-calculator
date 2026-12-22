/** Where a pitch is looked at from: one choice for all of them, kept for the next visit. */
import { useSyncExternalStore } from 'react';
import { Segmented } from '../../ui/primitives.tsx';

export type Seat = 'stand' | 'above';
const KEY = 'inchstone-seat';
const told = new Set<() => void>();
let seat: Seat = 'stand';
try { if (localStorage.getItem(KEY) === 'above') seat = 'above'; } catch { /* storage blocked: it holds for this visit */ }

export const useSeat = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => seat);
/** A phone, either way up: a heatmap there is always the flat one, and there is no choice to make (Grace, 2026-12-22). */
const phone = window.matchMedia('(max-width: 767px), (pointer: coarse) and (max-height: 500px)');
export const usePhone = () => useSyncExternalStore((f) => { phone.addEventListener('change', f); return () => phone.removeEventListener('change', f); }, () => phone.matches);
export const useHeatSeat = (): Seat => { const now = useSeat(); return usePhone() ? 'above' : now; };
/** The choice, beside a heatmap. */
export const HeatSeatSwitch = () => (usePhone() ? null : <SeatSwitch />);
export function SeatSwitch() {
  const now = useSeat();
  return <Segmented label="Look at the pitch" value={now} options={[{ value: 'stand', label: 'From the stand' }, { value: 'above', label: 'From above' }]}
    onChange={(s) => {
      seat = s;
      try { localStorage.setItem(KEY, s); } catch { /* as above */ }
      told.forEach((f) => f());
    }} />;
}
