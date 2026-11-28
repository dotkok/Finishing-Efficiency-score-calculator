/**
 * Motion quality, shared with the portfolio (plan §6.5).
 * ======================================================
 * The site keeps the visitor's tier in localStorage `quality`
 * ("full" | "reduced" | "still"; absent = full) and mirrors it as
 * `data-quality` on <html> (site/lib/quality.ts). The app uses the same key
 * and attribute, so one choice governs both. With nothing stored,
 * prefers-reduced-motion selects Still, as the plan and the site both say.
 *
 *   full     everything moves: stars glide between states, eyepiece names
 *            fade over about 5 s
 *   reduced  "Lighter" on the site: no glides (stars jump), short fades only
 *   still    nothing moves; every state is its final frame
 */
import { useEffect, useState } from 'react';

export type Tier = 'full' | 'reduced' | 'still';

export function readTier(): Tier {
  const v = document.documentElement.getAttribute('data-quality');
  return v === 'reduced' || v === 'still' ? v : 'full';
}

/** Stored choice, else the OS reduced-motion setting, else full. */
export function initialTier(): Tier {
  try {
    const s = localStorage.getItem('quality');
    if (s === 'full' || s === 'reduced' || s === 'still') return s;
  } catch {
    /* storage blocked */
  }
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'still' : 'full';
}

export function applyTier(tier: Tier, persist = true): void {
  const h = document.documentElement;
  if (tier === 'full') h.removeAttribute('data-quality');
  else h.setAttribute('data-quality', tier);
  if (persist) {
    try {
      localStorage.setItem('quality', tier);
    } catch {
      /* storage blocked: this page still changes */
    }
  }
  window.dispatchEvent(new CustomEvent('fes:quality', { detail: tier }));
}

export function useTier(): Tier {
  const [tier, setTier] = useState<Tier>(readTier);
  useEffect(() => {
    const sync = () => setTier(readTier());
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'quality' || e.key === null) {
        applyTier(initialTier(), false);
        sync();
      }
    };
    window.addEventListener('fes:quality', sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('fes:quality', sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return tier;
}

export const TIER_LABEL: Record<Tier, string> = { full: 'Full', reduced: 'Lighter', still: 'Still' };
export const TIER_NEXT: Record<Tier, Tier> = { full: 'reduced', reduced: 'still', still: 'full' };
export const TIER_HINT: Record<Tier, string> = {
  full: 'Full motion: stars glide between states',
  reduced: 'Lighter: no glides, short fades only',
  still: 'Still: nothing moves',
};
