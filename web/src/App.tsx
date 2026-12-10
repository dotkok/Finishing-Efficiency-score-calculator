/**
 * The FES app (Round R, 2026-12-03): a data-first redesign in the portfolio's
 * design language. State lives in the URL (state.ts); scoring is the engine
 * (2025/26) or the ready-made StatsBomb boards (2015/16, scores and ranks
 * only). Served as static files from the portfolio's /artifacts/fes/.
 *
 * Loading: the default Overview (forwards, more than 20 shots) paints from a
 * 21 KB subset proven at build to rank exactly as the full snapshot; the full
 * snapshot follows when a view needs it.
 *
 * Round R2 (2026-12-07, plan §5.000): Charts and Shots are back as views,
 * 2026/27 is in the season switch (an honest empty state until a source
 * returns), the minutes filter, CSV export and the site's F2 footer return.
 *
 * 2026/27 (plan §9.11): scored live like 2025/26, from Bzzoiro Sports Data in
 * data/2026/. Until that folder is published, the season shows its empty page.
 * Europe 2026/27 (plan §9.15): the Champions, Europa and Conference Leagues
 * from the same feed, scored among themselves: one more entry in the switch.
 */
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dataset, Meta } from './data.ts';
import { loadDataset, loadHome, loadMeta, loadSbBoards, SeasonAbsent, updatedLabel } from './data.ts';
import type { Filters, LiveSeason, Ranked, SbBoards } from './model.ts';
import { findsPlayer, isBzzoiro, isEurope, isLive, keyOf, populationLabel, rankBoard, rankLive, SEASON_LABEL } from './model.ts';
import { setHot, SpotContext } from './charts/link.ts';
import type { View } from './state.ts';
import { useAppState } from './state.ts';
import { useTheme } from './theme/theme.ts';
import { About, FilterBar, Footer, Header, NoSeason, TabBar, viewOff } from './ui/Shell.tsx';
import { PlayerPanel } from './ui/PlayerPanel.tsx';
import { Overview } from './views/Overview.tsx';

// the first screen is Overview: the other views load when they are opened
const Compare = lazy(() => import('./views/Compare.tsx').then((m) => ({ default: m.Compare })));
const Leagues = lazy(() => import('./views/Leagues.tsx').then((m) => ({ default: m.Leagues })));
const Calculator = lazy(() => import('./views/Calculator.tsx').then((m) => ({ default: m.Calculator })));
const Charts = lazy(() => import('./views/Charts.tsx').then((m) => ({ default: m.Charts })));
const Shots = lazy(() => import('./views/Shots.tsx').then((m) => ({ default: m.Shots })));

const TITLES: Record<View, string> = {
  overview: 'Overview', charts: 'Charts', shots: 'Shots', compare: 'Compare', leagues: 'Leagues', calculator: 'Calculator',
};

export function App() {
  const [s, update] = useAppState();
  const { mode, setMode } = useTheme();
  const [home, setHome] = useState<Dataset | null>(null);
  const [fulls, setFulls] = useState<Partial<Record<LiveSeason, Dataset>>>({});
  const [absent, setAbsent] = useState<Partial<Record<LiveSeason, boolean>>>({});
  const [sb, setSb] = useState<SbBoards | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [about, setAbout] = useState(false);
  const f = s.filters;
  const ls: LiveSeason | null = isLive(f.season) ? f.season : null;
  const live = ls !== null;
  const full = ls ? fulls[ls] ?? null : null;
  // a season whose folder is not published yet shows its empty page
  const none = !!ls && !!absent[ls];
  const view: View = viewOff(s.view, f.season, none) ? 'overview' : s.view;
  const markAbsent = useCallback((season: LiveSeason) => (e: unknown) => {
    if (e instanceof SeasonAbsent) setAbsent((m) => ({ ...m, [season]: true }));
    else setError(String(e));
  }, []);

  // data: the subset first; the full snapshot only when something needs it
  // (other filters, the calculator, or an open player, whose shot map needs
  // to know whether they moved leagues). Loading it unasked cost a phone 1.3 s
  // of blocked main thread (Lighthouse, 2026-12-07). The subset is 2025/26's.
  const coveredBySubset = f.season === '2025' && f.pos === 'F' && f.floor >= 20;
  const needFull = live && !none
    && (!coveredBySubset || view === 'calculator' || view === 'charts' || view === 'shots' || (view === 'overview' && !!s.p));
  useEffect(() => {
    // a transition: React renders the board in small slices instead of one
    // long task (Lighthouse measured a 731 ms block on a mid-range phone)
    loadHome().then((d) => startTransition(() => setHome(d)), () => undefined);
    // the season switch marks 2026/27 while it has nothing published (2 KB ask)
    loadMeta('2026').then(() => undefined, (e: unknown) => {
      if (e instanceof SeasonAbsent) setAbsent((m) => ({ ...m, '2026': true }));
    });
  }, []);
  useEffect(() => {
    if (!ls || full || !needFull) return;
    loadDataset(ls).then((d) => startTransition(() => setFulls((m) => ({ ...m, [ls]: d }))), markAbsent(ls));
  }, [ls, needFull, full, markAbsent]);
  useEffect(() => {
    if (f.season === '2015' && !sb) loadSbBoards<SbBoards>().then((d) => startTransition(() => setSb(d)), (e: unknown) => setError(String(e)));
  }, [f.season, sb]);

  // 2015/16's footer and About fall back to 2025/26's meta, as before
  const meta: Meta | null = isBzzoiro(f.season) ? full?.meta ?? null : fulls['2025']?.meta ?? home?.meta ?? null;
  const players = full?.players ?? (coveredBySubset ? home?.players : undefined);
  const leagues = f.season === '2015' ? sb?.leagues ?? [] : (full ?? (f.season === '2025' ? home : null))?.leagues ?? [];

  const board: Ranked[] | null = useMemo(() => {
    if (f.season === '2015') return sb ? rankBoard(sb, f) : null;
    return players ? rankLive(players, f) : null;
  }, [f, sb, players]);
  // the same season scored on other filters (Charts' rank shifts)
  const rankWith = useCallback((patch: Partial<Filters>): Ranked[] | null => {
    const g = { ...f, ...patch };
    if (f.season === '2015') return sb ? rankBoard(sb, g) : null;
    return full ? rankLive(full.players, g) : null;
  }, [f, sb, full]);
  const allLeagues: Ranked[] | null = useMemo(() => {
    const g: Filters = { ...f, leagues: [] };
    if (f.season === '2015') return sb ? rankBoard(sb, g) : null;
    return players ? rankLive(players, g) : null;
  }, [f.season, f.pos, f.floor, f.minutes, sb, players]); // eslint-disable-line react-hooks/exhaustive-deps
  // what is typed in the bar: the board narrows to it, and every chart lights
  // it up (charts/link.ts). It never re-scores anyone
  const q = search.trim();
  const spot = useMemo(
    () => (q && board ? new Set(board.filter(findsPlayer(q)).map((r) => r.key)) : null),
    [q, board],
  );
  const movers = useMemo(() => {
    const rows = full?.players ?? [];
    const n = new Map<string, number>();
    for (const r of rows) n.set(r._us_id, (n.get(r._us_id) ?? 0) + 1);
    return new Set(rows.filter((r) => (n.get(r._us_id) ?? 0) > 1).map((r) => keyOf(r.Player, r.Squad, r.League)));
  }, [full]);

  useEffect(() => {
    document.title = `FES — ${TITLES[view]} · Dotkok`;
    setHot(null);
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
  const toShots = useCallback((k: string) => update({ view: 'shots', p: k, k: 'player' }, true), [update]);
  const toCompare = useCallback((k: string) => update({ view: 'compare', a: k, b: null }, true), [update]);
  const renderPanel = (p: Ranked): ReactNode => board && (
    <PlayerPanel p={p} board={board} population={populationLabel(f)} meta={live ? meta : null}
      mover={movers.has(p.key)} onSelect={(k) => update({ p: k })} onClose={() => update({ p: null })}
      onCompare={toCompare} onShots={live ? toShots : undefined} />
  );
  const slug = (l: string) => l.toLowerCase().split(' ').join('-');
  const csvName = `fes-${slug(SEASON_LABEL[f.season]).replace('/', '-')}-${f.pos === 'F' ? 'forwards' : 'outfield'}-over${f.floor}shots`
    + `${f.minutes ? `-${f.minutes}min` : ''}${f.leagues.length ? `-${f.leagues.map(slug).join('-')}` : ''}.csv`;
  const shotsLeague = view === 'shots' && (s.k === 'league' || f.season === '2015');
  const showFilters = !none && view !== 'calculator' && !shotsLeague;
  const population = populationLabel(f);
  const sourceNote = f.season === '2015' && sb
    ? <span className="src-sb"><img src={`./${sb.logo}`} alt="StatsBomb" width={96} height={15} /> 2015/16, scores and ranks</span>
    : <span className="num">{meta ? `${meta.sources[0]} · to ${updatedLabel(meta.fetchedAt).replace('Updated ', '').split(' · ')[0]}` : isBzzoiro(f.season) ? 'Bzzoiro Sports Data' : 'Understat'}</span>;

  return (
    <div className="app">
      <Header view={view} filters={f} go={go} setSeason={(season) => update({ filters: { season }, p: null })}
        mode={mode} setMode={setMode} openAbout={() => setAbout(true)} absent={absent} />
      {showFilters && (
        <FilterBar filters={f} leagues={leagues} set={setFilters} search={search} setSearch={setSearch}
          searchLabel={view === 'overview' ? 'Find a player or club' : view === 'charts' ? 'Highlight a player or club' : undefined}
          found={spot ? spot.size : null} showLeagues={view !== 'leagues'} />
      )}
      <main id="main" className="wrap main">
        <SpotContext.Provider value={spot}>
        <Suspense fallback={<p className="empty">Loading…</p>}>
        <h1 className="sr">Finishing efficiency: {TITLES[view]}</h1>
        {error && <p className="empty">Could not load the data: {error}</p>}
        {none && <NoSeason season={f.season} setSeason={(season) => update({ filters: { season }, p: null })} />}
        {!none && !error && !board && view !== 'calculator' && !shotsLeague && <p className="empty">Loading the season…</p>}
        {board && view === 'overview' && (
          <Overview board={board} population={population} selected={s.p} meta={live ? meta : null}
            onSelect={(k) => update({ p: k })} onCompare={toCompare} onShots={toShots} csvName={csvName}
            movers={movers} search={search} spot={spot} sourceNote={sourceNote} />
        )}
        {board && view === 'charts' && (
          <Charts board={board} filters={f} population={population} selected={s.p} onSelect={(k) => update({ p: k })}
            rankWith={rankWith} renderPanel={renderPanel} goLeagueShots={() => update({ view: 'shots', k: 'league' }, true)}
            search={search} setSearch={setSearch} ex={s.ex} setEx={(ex) => update({ ex })} />
        )}
        {view === 'shots' && (shotsLeague || board) && (
          <Shots season={f.season} board={board ?? []} filters={f} population={population} mode={s.k}
            setMode={(k) => update({ k })} player={s.p} setPlayer={(k) => update({ p: k })}
            meta={meta} movers={movers} onProfile={(k) => update({ view: 'overview', p: k }, true)} />
        )}
        {board && view === 'compare' && (
          <Compare board={board} population={population} a={s.a} b={s.b} meta={live ? meta : null}
            setAB={(a, b) => update({ a, b })} />
        )}
        {allLeagues && view === 'leagues' && (
          <Leagues board={allLeagues} population={populationLabel({ ...f, leagues: [] })} metric={s.m}
            setMetric={(m) => update({ m })} onOpen={(k) => update({ view: 'overview', p: k, filters: { leagues: [] } }, true)}
            onLeague={(lg) => update({ view: 'overview', p: null, filters: { leagues: [lg] } }, true)} />
        )}
        {view === 'calculator' && (full
          ? <Calculator key={isEurope(f.season) ? 'europe' : 'leagues'} players={full.players} leagues={full.leagues} />
          : <p className="empty">Loading the season…</p>)}
        </Suspense>
        </SpotContext.Provider>
      </main>
      <Footer meta={meta} sb={sb} season={f.season} openAbout={() => setAbout(true)} />
      <TabBar view={view} go={go} season={f.season} empty={none} />
      {about && <About meta={meta} sb={sb} season={f.season} onClose={() => setAbout(false)} />}
    </div>
  );
}
