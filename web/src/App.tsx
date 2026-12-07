/**
 * The FES app (Round R, 2026-12-03): a data-first redesign in the portfolio's
 * design language. State lives in the URL (state.ts); scoring is the engine
 * (2025/26) or the ready-made StatsBomb boards (2015/16, scores and ranks
 * only). Served as static files from the portfolio's /artifacts/fes/.
 *
 * Loading: the default Overview (forwards, more than 20 shots) paints from a
 * 21 KB subset proven at build to rank exactly as the full snapshot; the full
 * snapshot follows when a view needs it, or after the first paint anyway.
 */
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { Dataset, Meta } from './data.ts';
import { loadDataset, loadHome, loadSbBoards, updatedLabel } from './data.ts';
import type { Filters, Ranked, SbBoards } from './model.ts';
import { keyOf, populationLabel, rankBoard, rankLive } from './model.ts';
import type { View } from './state.ts';
import { useAppState } from './state.ts';
import { useTheme } from './theme/theme.ts';
import { About, FilterBar, Footer, Header, TabBar } from './ui/Shell.tsx';
import { Overview } from './views/Overview.tsx';

// the first screen is Overview: the other views load when they are opened
const Compare = lazy(() => import('./views/Compare.tsx').then((m) => ({ default: m.Compare })));
const Leagues = lazy(() => import('./views/Leagues.tsx').then((m) => ({ default: m.Leagues })));
const Calculator = lazy(() => import('./views/Calculator.tsx').then((m) => ({ default: m.Calculator })));

const TITLES: Record<View, string> = { overview: 'Overview', compare: 'Compare', leagues: 'Leagues', calculator: 'Calculator' };

export function App() {
  const [s, update] = useAppState();
  const { mode, setMode } = useTheme();
  const [home, setHome] = useState<Dataset | null>(null);
  const [full, setFull] = useState<Dataset | null>(null);
  const [sb, setSb] = useState<SbBoards | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [about, setAbout] = useState(false);
  const f = s.filters;
  const view: View = f.season === '2015' && s.view === 'calculator' ? 'overview' : s.view;

  // data: the subset first; the full snapshot only when something needs it
  // (other filters, the calculator, or an open player, whose shot map needs
  // to know whether they moved leagues). Loading it unasked cost a phone 1.3 s
  // of blocked main thread (Lighthouse, 2026-12-07).
  const coveredBySubset = f.pos === 'F' && f.floor >= 20;
  const needFull = f.season === '2025' && (!coveredBySubset || view === 'calculator' || (view === 'overview' && !!s.p));
  useEffect(() => {
    // a transition: React renders the board in small slices instead of one
    // long task (Lighthouse measured a 731 ms block on a mid-range phone)
    loadHome().then((d) => startTransition(() => setHome(d)), () => undefined);
  }, []);
  useEffect(() => {
    if (!full && needFull) loadDataset().then((d) => startTransition(() => setFull(d)), (e: unknown) => setError(String(e)));
  }, [needFull, full]);
  useEffect(() => {
    if (f.season === '2015' && !sb) loadSbBoards<SbBoards>().then((d) => startTransition(() => setSb(d)), (e: unknown) => setError(String(e)));
  }, [f.season, sb]);

  const meta: Meta | null = full?.meta ?? home?.meta ?? null;
  const players = full?.players ?? (coveredBySubset ? home?.players : undefined);
  const leagues = f.season === '2015' ? sb?.leagues ?? [] : (full ?? home)?.leagues ?? [];

  const board: Ranked[] | null = useMemo(() => {
    if (f.season === '2015') return sb ? rankBoard(sb, f) : null;
    return players ? rankLive(players, f) : null;
  }, [f, sb, players]);
  const allLeagues: Ranked[] | null = useMemo(() => {
    const g: Filters = { ...f, leagues: [] };
    if (f.season === '2015') return sb ? rankBoard(sb, g) : null;
    return players ? rankLive(players, g) : null;
  }, [f.season, f.pos, f.floor, sb, players]); // eslint-disable-line react-hooks/exhaustive-deps
  const movers = useMemo(() => {
    const rows = full?.players ?? [];
    const n = new Map<string, number>();
    for (const r of rows) n.set(r._us_id, (n.get(r._us_id) ?? 0) + 1);
    return new Set(rows.filter((r) => (n.get(r._us_id) ?? 0) > 1).map((r) => keyOf(r.Player, r.Squad, r.League)));
  }, [full]);

  useEffect(() => {
    document.title = `FES — ${TITLES[view]} · Dotkok`;
  }, [view]);
  // "/" focuses the search, as the plan's keyboard map says
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement)?.closest('input, textarea, select')) return;
      const el = document.querySelector<HTMLInputElement>('[data-search]');
      if (el) {
        e.preventDefault();
        el.focus();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const go = useCallback((v: View) => {
    update({ view: v }, true);
    window.scrollTo(0, 0);
  }, [update]);
  const setFilters = useCallback((patch: Partial<Filters>) => update({ filters: patch }), [update]);
  const population = populationLabel(f);
  const sourceNote = f.season === '2015' && sb
    ? <span className="src-sb"><img src={`./${sb.logo}`} alt="StatsBomb" width={96} height={15} /> 2015/16, scores and ranks</span>
    : <span className="num">{meta ? `Understat · to ${updatedLabel(meta.fetchedAt).replace('Updated ', '').split(' · ')[0]}` : 'Understat'}</span>;

  return (
    <div className="app">
      <Header view={view} filters={f} go={go} setSeason={(season) => update({ filters: { season }, p: null })}
        mode={mode} setMode={setMode} openAbout={() => setAbout(true)} />
      {view !== 'calculator' && (
        <FilterBar filters={f} leagues={leagues} set={setFilters} search={search} setSearch={setSearch}
          showSearch={view === 'overview'} showLeagues={view !== 'leagues'} />
      )}
      <main id="main" className="wrap main">
        <Suspense fallback={<p className="empty">Loading…</p>}>
        <h1 className="sr">Finishing efficiency: {TITLES[view]}</h1>
        {error && <p className="empty">Could not load the data: {error}</p>}
        {!error && !board && view !== 'calculator' && <p className="empty">Loading the season…</p>}
        {board && view === 'overview' && (
          <Overview board={board} population={population} selected={s.p} meta={f.season === '2025' ? meta : null}
            onSelect={(k) => update({ p: k })} onCompare={(k) => update({ view: 'compare', a: k, b: null }, true)}
            movers={movers} search={search} sourceNote={sourceNote} />
        )}
        {board && view === 'compare' && (
          <Compare board={board} population={population} a={s.a} b={s.b} meta={f.season === '2025' ? meta : null}
            setAB={(a, b) => update({ a, b })} />
        )}
        {allLeagues && view === 'leagues' && (
          <Leagues board={allLeagues} population={populationLabel({ ...f, leagues: [] })} metric={s.m}
            setMetric={(m) => update({ m })} onOpen={(k) => update({ view: 'overview', p: k, filters: { leagues: [] } }, true)} />
        )}
        {view === 'calculator' && (full
          ? <Calculator players={full.players} leagues={full.leagues} />
          : <p className="empty">Loading the season…</p>)}
        </Suspense>
      </main>
      <Footer meta={meta} sb={sb} season={f.season} openAbout={() => setAbout(true)} />
      <TabBar view={view} go={go} season={f.season} />
      {about && <About meta={meta} sb={sb} season={f.season} onClose={() => setAbout(false)} />}
    </div>
  );
}
