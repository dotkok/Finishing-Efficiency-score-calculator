/**
 * The shell: navbar (desktop top bar + mobile tab bar), theme and skin
 * toggles, hash routes, and the player modal shared by every page.
 *
 * Hash routes (#/rankings) because the portfolio serves this build as static
 * files from /artifacts/fes/: a path route would 404 on reload.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartPlayer, Dataset } from './data.ts';
import { loadDataset, updatedLabel } from './data.ts';
import { PlayerModal } from './components/PlayerModal.tsx';
import type { Theme } from './components/ui.tsx';
import { MONO } from './components/ui.tsx';
import { Home } from './pages/Home.tsx';
import { Rankings } from './pages/Rankings.tsx';
import { Visualise } from './pages/Visualise.tsx';
import { Calculator } from './pages/Calculator.tsx';

export type Skin = 'default' | 'chromatic';

export interface PageProps {
  ds: Dataset;
  theme: Theme;
  skin: Skin;
  /** The board on screen, so a chart click knows "#n in league". */
  setBoard: (players: readonly ChartPlayer[]) => void;
  openPlayer: (p: ChartPlayer) => void;
}

const ROUTES = [
  { path: '/', name: 'Home', title: 'FES — Home', icon: '⌂' },
  { path: '/rankings', name: 'Rankings', title: 'FES — Rankings', icon: '☰' },
  { path: '/visualise', name: 'Visualise', title: 'FES — Visualise', icon: '◔' },
  { path: '/calculator', name: 'Calculator', title: 'FES — Calculator', icon: '⊞' },
] as const;

function currentPath(): string {
  const h = window.location.hash.replace(/^#/, '') || '/';
  return ROUTES.some((r) => r.path === h) ? h : '/';
}

export function App() {
  const [path, setPath] = useState(currentPath);
  const [theme, setTheme] = useState<Theme>('dark');
  const [skin, setSkin] = useState<Skin>('default');
  const [ds, setDs] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ChartPlayer | null>(null);
  const board = useRef<readonly ChartPlayer[]>([]);

  useEffect(() => {
    loadDataset().then(setDs, (e: unknown) => setError(String(e)));
    const onHash = () => {
      setPath(currentPath());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const route = ROUTES.find((r) => r.path === path) ?? ROUTES[0];
  useEffect(() => {
    document.title = route.title;
  }, [route]);

  // the page behind #pw (overscroll, short pages) follows the theme and skin
  useEffect(() => {
    document.documentElement.style.colorScheme = theme;
    const bg = skin === 'chromatic' ? (theme === 'light' ? '#f4f4f8' : '#07070c') : theme === 'light' ? '#f0f4f8' : '#0a0e1a';
    document.documentElement.style.background = bg;
    document.body.style.background = bg;
  }, [theme, skin]);

  const openPlayer = useCallback((p: ChartPlayer) => setModal(p), []);
  const setBoard = useCallback((players: readonly ChartPlayer[]) => {
    board.current = players;
  }, []);
  useEffect(() => {
    window._feClickPlayer = (d) => setModal(d as ChartPlayer);
    return () => {
      window._feClickPlayer = undefined;
    };
  }, []);

  const props = useMemo(
    () => (ds ? { ds, theme, skin, setBoard, openPlayer } : null),
    [ds, theme, skin, setBoard, openPlayer],
  );

  return (
    <div id="pw" className={theme === 'light' ? 'light' : ''} data-skin={skin === 'chromatic' ? 'chromatic' : undefined}
      style={{ fontFamily: 'Syne, system-ui, sans-serif', backgroundColor: 'var(--bg)', minHeight: '100vh', color: 'var(--text)' }}>
      <nav className="nav-top">
        <div className="nav-top-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <a href="#/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 800, fontSize: '15px', color: 'var(--text)', fontFamily: "'Syne', sans-serif",
                letterSpacing: '-.02em' }}>FES</span>
            </a>
            {ds && <span className="mono-badge">{ds.meta.seasonLabel}</span>}
          </div>
          <ul className="nav-links">
            {ROUTES.map((r) => (
              <li key={r.path}>
                <a href={`#${r.path}`} className={r.path === path ? 'active' : ''}>{r.name}</a>
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {ds && (
              <>
                <span style={{ backgroundColor: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.3)',
                  color: '#10b981', padding: '3px 10px', borderRadius: '2px', fontSize: '9px', fontWeight: 600,
                  fontFamily: MONO, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  ● {ds.meta.sources.join(' + ')}
                </span>
                <span style={{ color: 'var(--text3)', fontSize: '10px', fontFamily: MONO }}>{updatedLabel(ds.meta.fetchedAt)}</span>
              </>
            )}
            <button type="button" className="nav-btn" title="Toggle chromatic skin" aria-label="Toggle chromatic skin"
              onClick={() => setSkin((s) => (s === 'default' ? 'chromatic' : 'default'))}>
              {skin === 'chromatic' ? '◇' : '◈'}
            </button>
            <button type="button" className="nav-btn" title="Toggle light / dark mode" aria-label="Toggle light or dark mode"
              style={{ fontSize: '14px' }} onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
          </div>
        </div>
      </nav>

      <nav className="nav-bottom">
        <div className="nav-bottom-inner">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#${r.path}`} className={r.path === path ? 'active' : ''}>
              <span className="nav-icon">{r.icon}</span>
              <span>{r.name}</span>
            </a>
          ))}
        </div>
      </nav>

      {error && (
        <div className="page-container">
          <p style={{ color: 'var(--danger)', fontFamily: MONO, fontSize: '12px' }}>Could not load the data: {error}</p>
        </div>
      )}
      {!props && !error && path !== '/' && (
        <div className="page-container">
          <p style={{ color: 'var(--text3)', fontFamily: MONO, fontSize: '12px' }}>Loading the snapshot…</p>
        </div>
      )}
      {path === '/' && <Home ds={ds} />}
      {props && path === '/rankings' && <Rankings {...props} />}
      {props && path === '/visualise' && <Visualise {...props} />}
      {props && path === '/calculator' && <Calculator {...props} />}

      {modal && <PlayerModal player={modal} ranked={board.current} onClose={() => setModal(null)} />}
    </div>
  );
}
