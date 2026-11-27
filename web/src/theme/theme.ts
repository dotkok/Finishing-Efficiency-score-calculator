/**
 * The visitor's theme, shared with the portfolio (plan §5.0).
 * ===========================================================
 * The app is served from the portfolio's own origin (/artifacts/fes/), so it
 * reads and writes the SAME localStorage keys the site uses:
 *   theme   next-themes, class "dark" | "light" on <html>; ink (dark) when
 *           nothing is stored, because the site's default is ink and its
 *           enableSystem is off (site/app/providers.tsx)
 *   skin    accent skin name; applied as data-skin
 *   themes  "on" turns the accent skins on, and only with a real skin that is
 *           not gilt (the same rule as the site's prepaint, layout.tsx 6.K)
 * index.html applies all three before first paint (no flash); this module
 * keeps them in step afterwards, including a change made in another tab.
 */
import { useEffect, useState } from 'react';

export type Mode = 'dark' | 'light';

export function applyFromStorage(): void {
  const h = document.documentElement;
  let stored: string | null = null;
  let skin: string | null = null;
  let themes: string | null = null;
  try {
    stored = localStorage.getItem('theme');
    skin = localStorage.getItem('skin');
    themes = localStorage.getItem('themes');
  } catch {
    /* storage blocked: the default stands */
  }
  const dark = stored !== 'light';
  h.classList.toggle('dark', dark);
  h.classList.toggle('light', !dark);
  h.style.colorScheme = dark ? 'dark' : 'light';
  if (skin) h.setAttribute('data-skin', skin);
  else h.removeAttribute('data-skin');
  if (themes === 'on' && skin && skin !== 'gilt') h.setAttribute('data-themes', 'on');
  else h.removeAttribute('data-themes');
}

const read = () => ({
  mode: (document.documentElement.classList.contains('dark') ? 'dark' : 'light') as Mode,
  accent: `${document.documentElement.getAttribute('data-themes') ?? ''}:${document.documentElement.getAttribute('data-skin') ?? ''}`,
});

/** The current mode, a key that changes with the accent too, and a setter. */
export function useTheme() {
  const [state, setState] = useState(read);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'theme' || e.key === 'skin' || e.key === 'themes') {
        applyFromStorage();
        setState(read());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const setMode = (mode: Mode) => {
    try {
      localStorage.setItem('theme', mode); // the site's key: its next visit opens in this mode
    } catch {
      /* storage blocked: this page still switches */
    }
    applyFromStorage();
    if (read().mode !== mode) {
      // storage blocked: apply directly
      document.documentElement.classList.toggle('dark', mode === 'dark');
      document.documentElement.classList.toggle('light', mode === 'light');
    }
    setState(read());
  };
  return { mode: state.mode, chartKey: `${state.mode}|${state.accent}`, setMode };
}
