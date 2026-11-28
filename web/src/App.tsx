/**
 * The shell, in the portfolio's design language (plan §5.0): a slim header
 * with the dagger mark and the way back to the case study, Fraunces nav, the
 * site's ink/paper pill (same storage key, so the choice carries both ways),
 * a mobile tab bar, and a footer with the scallop band and colophon.
 *
 * Hash routes (#/rankings) because the portfolio serves this build as static
 * files from /artifacts/fes/: a path route would 404 on reload.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChartPlayer, Dataset } from './data.ts';
import { loadDataset, loadHome, updatedLabel } from './data.ts';
import { PlayerModal } from './components/PlayerModal.tsx';
import { Dagger, ScallopBand } from './components/glyphs.tsx';
import { useTheme } from './theme/theme.ts';
import type { Mode } from './theme/theme.ts';
import { Home } from './pages/Home.tsx';
import { Rankings } from './pages/Rankings.tsx';
import { Explore } from './pages/Explore.tsx';
import { Calculator } from './pages/Calculator.tsx';
import { Method } from './pages/Method.tsx';
import { applyTier, readTier, TIER_HINT, TIER_LABEL, TIER_NEXT, useTier } from './theme/quality.ts';

/** Where the app lives in the portfolio; the back link returns there. */
const CASE_STUDY = '/work/fes-calculator';

export interface PageProps {
  ds: Dataset;
  mode: Mode;
  /** Changes with the mode AND the accent skin: charts redraw on it. */
  chartKey: string;
  setBoard: (players: readonly ChartPlayer[]) => void;
  openPlayer: (p: ChartPlayer) => void;
}

const ROUTES = [
  { path: '/', name: 'Home', title: 'FES — Home' },
  { path: '/rankings', name: 'Rankings', title: 'FES — Rankings' },
  { path: '/explore', name: 'Explore', title: 'FES — Explore' },
  { path: '/calculator', name: 'Calculator', title: 'FES — Calculator' },
  { path: '/method', name: 'Method', title: 'FES — Method' },
] as const;

/** Old links keep working: Visualise became Explore in Round 3. */
const ALIASES: Record<string, string> = { '/visualise': '/explore' };

function currentPath(): string {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const h = ALIASES[raw] ?? raw;
  return ROUTES.some((r) => r.path === h) ? h : '/';
}

export function App() {
  const [path, setPath] = useState(currentPath);
  const { mode, chartKey, setMode } = useTheme();
  const tier = useTier();
  const [ds, setDs] = useState<Dataset | null>(null);
  const [home, setHome] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ChartPlayer | null>(null);
  const board = useRef<readonly ChartPlayer[]>([]);

  // Home first paints from its own small file; the full snapshot follows once
  // Home has drawn (or at once on any other route), so it never delays Home.
  useEffect(() => {
    if (currentPath() === '/') {
      loadHome().then(setHome, () => loadDataset().then(setDs, (e: unknown) => setError(String(e))));
    }
  }, []);
  useEffect(() => {
    if (ds) return;
    const full = () => loadDataset().then(setDs, (e: unknown) => setError(String(e)));
    if (path !== '/') {
      full();
      return;
    }
    const t = window.setTimeout(full, 2500);
    return () => window.clearTimeout(t);
  }, [path, ds]);

  useEffect(() => {
    const onHash = () => {
      setPath(currentPath());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const route = ROUTES.find((r) => r.path === path) ?? ROUTES[0];
  useEffect(() => {
    document.title = `${route.title} · Dotkok`;
  }, [route]);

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
    () => (ds ? { ds, mode, chartKey: `${chartKey}|${tier}`, setBoard, openPlayer } : null),
    [ds, mode, chartKey, tier, setBoard, openPlayer],
  );
  const isInk = mode === 'dark';

  return (
    <div className="app">
      <header className="app-head">
        <div className="wrap">
          <a className="back" href={CASE_STUDY} aria-label="Back to the FES case study on the portfolio">
            <Dagger />
            <span className="kicker label">← FES case study</span>
          </a>
          <a className="brand" href="#/"><span>Finishing <em>efficiency</em></span></a>
          <ul className="nav">
            {ROUTES.map((r) => (
              <li key={r.path}>
                <a href={`#${r.path}`} aria-current={r.path === path ? 'page' : undefined}>{r.name}</a>
              </li>
            ))}
          </ul>
          <div className="head-tools">
            {ds && <span className="kicker season">{ds.meta.seasonLabel}</span>}
            <button type="button" className="pill" onClick={() => setMode(isInk ? 'light' : 'dark')}
              aria-label={isInk ? 'Switch to paper mode' : 'Switch to ink mode'}>
              <span className="dot" aria-hidden />
              {isInk ? 'Ink' : 'Paper'}
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        {error && (
          <div className="wrap page"><p className="kicker">Could not load the data: {error}</p></div>
        )}
        {!props && !error && path !== '/' && (
          <div className="wrap page"><p className="kicker">Loading the snapshot…</p></div>
        )}
        {path === '/' && (
          <Home ds={home ?? ds} mode={mode} chartKey={`${chartKey}|${tier}`} setBoard={setBoard} openPlayer={openPlayer} />
        )}
        {props && path === '/rankings' && <Rankings {...props} />}
        {props && path === '/explore' && <Explore {...props} />}
        {props && path === '/calculator' && <Calculator {...props} />}
        {props && path === '/method' && <Method {...props} />}
      </main>

      <footer className="app-foot">
        <div className="wrap">
          <ScallopBand className="scallop" />
          <p className="kicker">
            {ds ? `Data: ${ds.meta.sources.join(' + ')} · ${updatedLabel(ds.meta.fetchedAt)}` : 'Data: Understat'}
          </p>
          <p className="kicker" style={{ marginTop: 8 }}>
            Part of the <a href={CASE_STUDY}>Dotkok portfolio</a> · Set in Fraunces, Outfit &amp; Geist Mono
          </p>
          <p style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>
            <button type="button" className="pill" aria-pressed={tier !== 'full'} title={TIER_HINT[tier]}
              aria-label={`Motion: ${TIER_LABEL[tier]}. ${TIER_HINT[tier]}. Change.`}
              onClick={() => applyTier(TIER_NEXT[readTier()])}>
              Motion: {TIER_LABEL[tier]}
            </button>
          </p>
        </div>
      </footer>

      <nav className="tabbar" aria-label="Pages">
        <div className="wrap">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#${r.path}`} aria-current={r.path === path ? 'page' : undefined}>
              <span className="tick" aria-hidden />
              {r.name}
            </a>
          ))}
        </div>
      </nav>

      {modal && <PlayerModal player={modal} ranked={board.current} onClose={() => setModal(null)} />}
    </div>
  );
}
