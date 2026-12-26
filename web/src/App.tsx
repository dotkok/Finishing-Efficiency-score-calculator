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
 * Inchstone (2026-12-12, docs/fes-next-plan.md): the app becomes Inchstone.
 * 2026/27 opens on every outfield position scored out of 10 (out.ts, from the
 * daily job's update_outfield.py); FES lives on as the Finishing view, and
 * every season and chart it had is still here.
 *
 * Round R2 (2026-12-07, plan §5.000): Charts and Shots are back as views,
 * 2026/27 is in the season switch (an honest empty state until a source
 * returns), the minutes filter, CSV export and the site's F2 footer return.
 *
 * 2026/27 (plan §9.11): scored live like 2025/26, from Bzzoiro Sports Data in
 * data/2026/. Until that folder is published, the season shows its empty page.
 * Europe 2026/27 (plan §9.15): the Champions, Europa and Conference Leagues
 * from the same feed, scored among themselves: one more entry in the switch.
 *
 * Everyone who has played (2026-12-15): the minutes filter goes down to "> 0",
 * which lists those under 450 minutes beneath the board, unranked; and a
 * search that finds nobody says why, with the button that brings them in
 * (ui/Missing.tsx). 450 is still where every page starts.
 *
 * Every position, and a page per player (2026-12-16): the position starts on
 * "All", where each player is still scored and placed among their own; and
 * choosing someone on the Overview or Finishing opens a page of theirs
 * (ui/Focus.tsx) over the board, which keeps its search, order and place.
 */
import { lazy, startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Dataset, Meta } from './data.ts';
import { loadDataset, loadHome, loadMeta, loadSbBoards, SeasonAbsent, updatedLabel } from './data.ts';
import type { Filters, LiveSeason, Ranked, SbBoards } from './model.ts';
import { findsPlayer, isBzzoiro, isEurope, isLive, keyOf, populationLabel, rankBoard, rankLive, SEASON_LABEL } from './model.ts';
import { setHot, SpotContext } from './charts/link.ts';
import type { AppState, View } from './state.ts';
import { cameFromBoard, useAppState } from './state.ts';
import { useTheme } from './theme/theme.ts';
import { About, FilterBar, Footer, Header, NoSeason, TabBar, viewOff } from './ui/Shell.tsx';
import { PlayerPanel } from './ui/PlayerPanel.tsx';
import type { Few, LensId, OutData, OutRow } from './out.ts';
import { ALL, lens, LENSES, lensOf, listFew, loadFew, loadOut, outMeasure, ownMeasures, rankOut, roleOf, unplaced } from './out.ts';
import { LensContext } from './charts/lens.ts';
import type { Finder } from './ui/Missing.tsx';
import { ENOUGH, FindContext, othersOf, useFinder } from './ui/Missing.tsx';
import { NEED } from './find.ts';
import { OutBar, ScoreSwitch } from './ui/OutBar.tsx';
import { FocusBar, useFocusPage } from './ui/Focus.tsx';
import type { Beside } from './ui/Focus.tsx';
import { OutFocus } from './ui/OutFocus.tsx';
import { OutPanel } from './ui/OutPanel.tsx';
import { OutOverview } from './views/OutOverview.tsx';
import { HoldHint } from './ui/HoldHint.tsx';
import { OutCharts } from './views/OutCharts.tsx';
import { OutCompare } from './views/OutCompare.tsx';
import { GoalsPage } from './views/GoalsPage.tsx';
import { Mix } from './views/Mix.tsx';
import { AboutPage } from './views/AboutPage.tsx';
import { Stamp, useCountInches, usePresses, WORDS } from './eggs.tsx';
import { Overview } from './views/Overview.tsx';

// the first screen is Overview: the other views load when they are opened
const Compare = lazy(() => import('./views/Compare.tsx').then((m) => ({ default: m.Compare })));
const Leagues = lazy(() => import('./views/Leagues.tsx').then((m) => ({ default: m.Leagues })));
const Calculator = lazy(() => import('./views/Calculator.tsx').then((m) => ({ default: m.Calculator })));
const Charts = lazy(() => import('./views/Charts.tsx').then((m) => ({ default: m.Charts })));
const Shots = lazy(() => import('./views/Shots.tsx').then((m) => ({ default: m.Shots })));

const TITLES: Record<View, string> = {
  overview: 'Overview', finishing: 'Finishing', charts: 'Charts', shots: 'Shots', goals: 'Goals', compare: 'Compare', leagues: 'Leagues', calculator: 'Calculator', about: 'About',
};

/** The calculator mixes the overall score, or works FES out. */
const CALC: LensId[] = ['all', 'fin'];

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
  void LENSES;
  const f = s.filters;
  const ls: LiveSeason | null = isLive(f.season) ? f.season : null;
  const live = ls !== null;
  const full = ls ? fulls[ls] ?? null : null;
  // a season whose folder is not published yet shows its empty page
  const none = !!ls && !!absent[ls];
  // the scores for the whole pitch are 2026/27's; every other season is FES
  const view: View = viewOff(s.view, f.season, none) ? 'finishing' : s.view;
  const isAbout = view === 'about';
  const mark = usePresses();
  useCountInches();
  const outMode = !isAbout && f.season === '2026' && view !== 'finishing' && view !== 'shots' && (view === 'overview' || view === 'goals' || f.by !== 'fin');
  const [out, setOut] = useState<OutData | null>(null);
  useEffect(() => {
    if ((f.season === '2026' || isAbout) && !out) loadOut().then((d) => startTransition(() => setOut(d)), (e: unknown) => setError(String(e)));
  }, [f.season, isAbout, out]);
  const markAbsent = useCallback((season: LiveSeason) => (e: unknown) => {
    if (e instanceof SeasonAbsent) setAbsent((m) => ({ ...m, [season]: true }));
    else setError(String(e));
  }, []);

  // data: the subset first; the full snapshot only when something needs it
  // (other filters, the calculator, or an open player, whose shot map needs
  // to know whether they moved leagues). Loading it unasked cost a phone 1.3 s
  // of blocked main thread (Lighthouse, 2026-12-07). The subset is 2025/26's.
  const coveredBySubset = f.season === '2025' && f.pos === 'F' && f.floor >= 20;
  const needFull = live && !none && !outMode && (!isAbout || about)
    && (!coveredBySubset || view === 'calculator' || view === 'charts' || view === 'shots' || (view === 'finishing' && !!s.p) || (view === 'leagues' && !!s.club));
  useEffect(() => {
    // a transition: React renders the board in small slices instead of one
    // long task (Lighthouse measured a 731 ms block on a mid-range phone)
    // the season switch marks 2026/27 while it has nothing published (2 KB ask)
    loadMeta('2026').then(() => undefined, (e: unknown) => {
      if (e instanceof SeasonAbsent) setAbsent((m) => ({ ...m, '2026': true }));
    });
  }, []);
  useEffect(() => {
    if (f.season === '2025' && !home) loadHome().then((d) => startTransition(() => setHome(d)), () => undefined);
  }, [f.season, home]);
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
  const oboard: Ranked[] | null = useMemo(() => (out ? rankOut(out, f) : null), [out, f.role, f.by, f.leagues, f.mins]); // eslint-disable-line react-hooks/exhaustive-deps
  // the goals count for everyone in the position: ranked by Finishing, the board
  // leaves out whoever has no FES yet, and half the players' goals went with them
  const gboard: Ranked[] | null = useMemo(() => (out ? (f.by === 'fin' ? rankOut(out, { ...f, by: 'all' }) : oboard) : null), [out, oboard, f.by]); // eslint-disable-line react-hooks/exhaustive-deps
  const oall: Ranked[] | null = useMemo(() => (out ? rankOut(out, { ...f, leagues: [] }) : null), [out, f.role, f.by, f.mins]); // eslint-disable-line react-hooks/exhaustive-deps
  // one position's board on the same filters: what a player is read against when every position is showing
  const { peersOf, fieldOf } = useMemo(() => {
    const kept = new Map<string, Ranked[]>();
    const of = (role: number, by: LensId): Ranked[] => {
      if (!out) return [];
      if (f.role === role && f.by === by && oboard) return oboard;
      const k = `${role} ${by}`;
      if (!kept.has(k)) kept.set(k, rankOut(out, { ...f, role, by }));
      return kept.get(k)!;
    };
    return { peersOf: (role: number) => of(role, f.by), fieldOf: (role: number) => of(role, f.by === 'fin' ? 'all' : f.by) };
  }, [out, oboard]); // eslint-disable-line react-hooks/exhaustive-deps
  const oleagues = useMemo(() => (out ? [...new Set(out.rows.map((r) => r.league))].sort() : []), [out]);
  // "> 0 min": everyone under 450 too, beside the board and never in it
  const canFew = outMode && (view === 'overview' || view === 'compare');
  const wantFew = canFew && f.mins === 0;
  const [few, setFew] = useState<Few | 'failed' | null>(null);
  useEffect(() => {
    if (wantFew && out && !few) loadFew(out).then((d) => startTransition(() => setFew(d)), () => setFew('failed'));
  }, [wantFew, out, few]);
  const fewAll = few && few !== 'failed' ? few : null;
  const fboard: Ranked[] | null = useMemo(() => (wantFew && out && fewAll ? listFew(out, fewAll, f) : null), [wantFew, out, fewAll, f.role, f.by, f.leagues]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownBoard = outMode ? oboard : board;
  // what is typed in the bar: the board narrows to it, and every chart lights
  // it up (charts/link.ts). It never re-scores anyone
  const q = search.trim();
  // ask for an inch: the two players nearest each other on this board
  const inch = useMemo(() => {
    if (!outMode || q.toLowerCase() !== 'inch' || !oboard || oboard.length < 2) return null;
    let k = 1;
    for (let i = 2; i < oboard.length; i++) if (oboard[i - 1].fes - oboard[i].fes < oboard[k - 1].fes - oboard[k].fes) k = i;
    return [oboard[k - 1], oboard[k]] as const;
  }, [outMode, q, oboard]);
  const spot = useMemo(
    () => {
      if (q && inch) return new Set(inch.map((r) => r.key));
      return q && shownBoard ? new Set([...shownBoard, ...(fboard ?? [])].filter(findsPlayer(q)).map((r) => r.key)) : null;
    },
    [q, shownBoard, fboard, inch],
  );
  const word = inch ? `An inch: ${inch[0].name} and ${inch[1].name} are the closest two here, ${Math.abs(inch[0].fes - inch[1].fes).toFixed(4)} apart.` : outMode ? WORDS[q.toLowerCase()] : undefined;
  const movers = useMemo(() => {
    const rows = full?.players ?? [];
    const n = new Map<string, number>();
    for (const r of rows) n.set(r._us_id, (n.get(r._us_id) ?? 0) + 1);
    return new Set(rows.filter((r) => (n.get(r._us_id) ?? 0) > 1).map((r) => keyOf(r.Player, r.Squad, r.League)));
  }, [full]);

  // ── a player's page, over the board they were chosen from (ui/Focus.tsx) ──
  const paged = view === 'overview' || view === 'finishing';
  const asks = paged && !s.list && !none ? s.p : null;
  const opened: Ranked | null = useMemo(() => {
    if (!asks) return null;
    const on = shownBoard?.find((r) => r.key === asks) ?? fboard?.find((r) => r.key === asks);
    if (on || !outMode || !out) return on ?? null;
    const row = out.byKey.get(asks);
    return row ? unplaced(out, row, f.by) : null;
  }, [asks, shownBoard, fboard, outMode, out, f.by]);
  // a link to somebody under 450 minutes: their list is a file of its own, still on its way
  const waiting = !!asks && !opened && !error && (!shownBoard || (wantFew && !few));
  const isOpen = !!opened;
  /** The list they were opened from, in the order it stood in. */
  const [trail, setTrail] = useState<string[]>([]);
  const openPlayer = useCallback((key: string, list?: string[] | null, filters?: Partial<Filters>) => {
    if (list) setTrail(list);
    if (isOpen) {
      // from one page to another: the way back still leads to the board
      update({ p: key, filters });
      window.scrollTo(0, 0);
      document.getElementById('pf-name')?.focus({ preventScroll: true });
      return;
    }
    // the board is left with them lit on it, so the browser's own Back finds it like that
    update({ p: key, list: true, filters });
    update({ p: key, list: false }, 'open');
  }, [update, isOpen]);
  const closePlayer = useCallback(() => {
    if (cameFromBoard()) window.history.back();
    else update({ list: true });
  }, [update]);
  // the page can move on to somebody else: the board comes back to whoever was read last
  const lastRead = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (opened) lastRead.current = opened.key;
    else if (!waiting) {
      if (paged && s.list && s.p && lastRead.current && lastRead.current !== s.p) update({ p: lastRead.current, list: true });
      lastRead.current = null;
    }
  }, [opened, waiting, paged, s.list, s.p, update]);
  useFocusPage(waiting ? undefined : opened?.key ?? null, paged && s.list && !!s.p, closePlayer);
  const steps = useMemo(() => {
    if (!opened) return null;
    const all = [...(shownBoard ?? []), ...(fboard ?? [])];
    const names = new Map(all.map((r) => [r.key, r.name]));
    const found = spot?.size ? all.filter((r) => spot.has(r.key)) : all;
    const list = [trail.filter((k) => names.has(k)), found.map((r) => r.key), all.map((r) => r.key)].find((l) => l.includes(opened.key));
    if (!list || list.length < 2) return null;
    const i = list.indexOf(opened.key);
    // stepping keeps the place on the page, so the same part of it can be read player after player
    const to = (k: string | undefined): Beside | null => (k ? { name: names.get(k)!, go: () => update({ p: k }) } : null);
    return { at: i + 1, n: list.length, before: to(list[i - 1]), after: to(list[i + 1]) };
  }, [opened, trail, shownBoard, fboard, spot, update]);

  const openName = opened?.name;
  useEffect(() => {
    document.title = `Inchstone — ${openName ? `${openName}, ` : ''}${TITLES[view]} · Dotkok`;
    setHot(null);
  }, [view, openName]);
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

  // the Leagues page: the league opened, the one beside it and the club, and the ways out of it
  const inLeagues = {
    pool: full?.players ?? null, role: f.role, by: f.by, season: f.season, metric: s.m, setMetric: (m: string) => update({ m }), league: s.in, vs: s.vs, club: s.club, set: (p: Partial<Pick<AppState, 'in' | 'vs' | 'club'>>, push?: boolean) => update(p, push),
    onShots: (lg: string | null) => { update({ view: 'shots', k: 'league', filters: { leagues: lg ? [lg] : [] } }, true); window.scrollTo(0, 0); },
  };
  const leagueBoard = (v: View) => (lg: string, role?: number) => { update({ view: v, p: null, filters: { leagues: [lg], ...(role === undefined ? {} : { role }) } }, true); window.scrollTo(0, 0); };
  const clubBoard = (v: View) => (lg: string, club: string) => { setSearch(club); leagueBoard(v)(lg); };
  const go = useCallback((v: View) => {
    update({ view: v, list: true }, true);
    window.scrollTo(0, 0);
  }, [update]);
  // a new score starts "draw your own" from its own question
  const setFilters = useCallback((patch: Partial<Filters>) => update(patch.by ? { filters: patch, ex: null } : { filters: patch }), [update]);
  const setBy = useCallback((by: LensId) => update({ filters: { by }, ex: null }), [update]);
  const toFinishing = useCallback((k: string) => update({ view: 'finishing', p: k, filters: { pos: 'FMD', floor: 0 } }, true), [update]);
  // the other seasons have no goals page and show Finishing in its place: a look
  // at one and back again finds the same player's goals still open
  const lastWho = useRef<string | null>(null);
  const toSeason = useCallback((season: Filters['season']) => {
    const goals = s.view === 'goals';
    if (goals && f.season === '2026') lastWho.current = s.p;
    update({ filters: { season }, p: goals && season === '2026' ? lastWho.current : null });
  }, [update, s.view, s.p, f.season]);
  /** The filters that hold this player: their position, unless every one is showing, and fewer minutes or every league only where they need it. */
  const seat = useCallback((r: OutRow): Partial<Filters> => ({
    role: f.role === ALL ? ALL : r.role, ...(out && !out.byPid.has(r.pid) ? { mins: 0 } : r.c.min < f.mins ? { mins: NEED } : {}), ...(f.leagues.length && !f.leagues.includes(r.league) ? { leagues: [] } : {}),
  }), [out, f.role, f.mins, f.leagues]);
  /** Anyone, whatever their position: the board follows them there. */
  const pickPid = useCallback((pid: number) => {
    const r = out?.byPid.get(pid);
    if (r) update({ p: r.key, list: true, filters: seat(r) });
  }, [out, update, seat]);
  /** A player's page, from wherever they were pressed. */
  const profilePid = useCallback((pid: number) => {
    const r = out?.byPid.get(pid);
    if (!r) return;
    if (view === 'overview') openPlayer(r.key, null, seat(r));
    else update({ view: 'overview', p: r.key, filters: seat(r) }, true);
  }, [out, update, seat, view, openPlayer]);
  /** Compare, with them as A: their position's board comes too, or Compare would put its leader in their place. */
  const comparePid = useCallback((pid: number) => {
    const r = out?.byPid.get(pid);
    if (!r) return;
    update({ view: 'compare', a: r.key, b: null, filters: seat(r) }, true);
    window.scrollTo(0, 0);
  }, [out, update, seat]);
  const scored = outMode || isAbout;
  // someone a search found, whom the filters leave out: change the filters, and open them
  // the notice goes once its button has worked, and takes the keyboard's place with it: hand that to the player it opened
  const landing = useRef(false);
  useEffect(() => {
    const shut = landing.current && document.querySelector<HTMLElement>('.panel .panel-bar button');
    if (!shut) return;
    landing.current = false;
    if (document.activeElement === document.body) shut.focus({ preventScroll: true });
  });
  const bring: Finder['bring'] = useCallback(async (fix, who, then) => {
    // only the list of those under 450 knows a full-back from a centre-back
    const low = scored && out && fix.mins === 0 ? await loadFew(out).catch(() => null) : null;
    const r = scored ? low?.byPid.get(who.pid) ?? out?.byPid.get(who.pid) : undefined;
    const key = r?.key ?? who.key;
    const filters = { ...fix, ...(r ? { role: f.role === ALL && !isAbout ? ALL : r.role } : {}) };
    // a page drawn from the ranked alone cannot show them: the Overview can
    const away = fix.mins === 0 && scored && !canFew;
    // the Overview and Finishing open their page, and the search waits on the board for them to come back to
    if (paged) setSearch((t) => (findsPlayer(t.trim())({ name: who.name, squad: '', league: '' }) ? t : who.name));
    else if (away || fix.mins !== 0 || window.matchMedia('(max-width: 899px)').matches) setSearch('');
    else setSearch(who.name);
    if (then && !away) {
      update({ filters });
      then(key);
      return;
    }
    if (paged && !away) return openPlayer(key, null, filters);
    landing.current = !away;
    update({ p: key, filters, ...(away ? { view: 'overview' as const } : {}) }, away);
  }, [out, scored, canFew, update, f.role, isAbout, paged, openPlayer]);
  const here = useCallback((key: string) => !!shownBoard?.some((r) => r.key === key) || !!fboard?.some((r) => r.key === key), [shownBoard, fboard]);
  // About picks its examples from every ranked player in a position
  const asked = useMemo(() => (isAbout ? { ...f, leagues: [], mins: NEED, by: 'all' as const } : f), [f, isAbout]);
  const finder = useFinder({ filters: asked, out: scored ? out : null, few: fewAll?.byPid ?? null, here, bring, over: scored && !canFew ? ', on the Overview' : '' });
  const { state: finding, ask } = finder;
  useEffect(() => { if (outMode && q.length >= ENOUGH && finding === 'idle') ask(); }, [outMode, q, finding, ask]);
  // whoever else the search could mean: from everyone in the season once they
  // are here, and until then the ranked players of the other positions
  const elsewhere = useMemo(() => {
    if (!out || !outMode || q.length < ENOUGH) return [];
    if (finding === 'ready') return othersOf(finder, q).map((m) => ({ key: m.who.key, name: m.who.name, where: m.short, go: () => bring(m.fix!, m.who) }));
    return out.rows.filter((r) => (f.role === ALL ? !here(r.key) : r.role !== f.role) && findsPlayer(q)({ name: r.name, squad: '', league: '' })).slice(0, 6)
      .map((r) => ({ key: r.key, name: r.name, where: out.roles[r.role].name, go: () => { if (paged) openPlayer(r.key, null, seat(r)); else { setSearch(''); pickPid(r.pid); } } }));
  }, [q, out, outMode, f.role, pickPid, finder, finding, bring, here, paged, openPlayer, seat]);
  // on a phone the board is below the fold and the keyboard covers it, so the
  // bar lists the matches itself, from every position (ui/OutBar.tsx)
  const hits = useMemo(() => {
    if (!q || q.length < 2) return null;
    const close = () => { if (!paged) setSearch(''); (document.activeElement as HTMLElement | null)?.blur(); };
    // Finishing has no list under its bar, but a player's page there has one in its search
    if (!outMode) {
      const found = (board ?? []).filter(findsPlayer(q));
      return { list: found.slice(0, 8).map((r) => ({ key: r.key, name: r.name, where: r.squad, go: () => { close(); openPlayer(r.key); } })), more: Math.max(0, found.length - 8) };
    }
    if (!oboard || !out) return null;
    const found = [...oboard, ...(fboard ?? [])].filter(findsPlayer(q));
    const list = [
      ...found.slice(0, 6).map((r) => ({ key: r.key, name: r.name, where: r.few ? `${Math.round(r.o!.c.min)} min` : r.squad, go: () => { close(); if (paged) openPlayer(r.key); else update({ p: r.key }); } })),
      ...elsewhere.map((e) => ({ key: e.key, name: e.name, where: e.where, go: () => { close(); e.go(); } })),
    ].slice(0, 8);
    // nobody here answers to it: the notice says why, where a list of names could not
    const told = !found.length && finding === 'ready' && q.length >= ENOUGH;
    return { list: told ? [] : list, more: Math.max(0, found.length - 6) };
  }, [q, outMode, board, oboard, fboard, out, elsewhere, finding, update, paged, openPlayer]);
  const toShots = useCallback((k: string) => update({ view: 'shots', p: k, k: 'player' }, true), [update]);
  const toCompare = useCallback((k: string) => {
    const open = (r?: OutRow) => update({ view: 'compare', a: k, b: null, ...(r ? { filters: seat(r) } : {}) }, true);
    // from the Finishing page it may be anyone: their position comes too, and
    // their minutes, or Compare would put its leader in their place
    if (f.season !== '2026' || f.by === 'fin' || !out) return open();
    const r = out.byKey.get(k);
    if (r) return open(r);
    loadFew(out).then((d) => open(d.byKey.get(k)), () => open());
  }, [update, out, seat, f.season, f.by]);
  /** The seven scores of somebody on the Finishing page, who may be in any position and on any minutes. */
  const toScores = useCallback((k: string) => {
    const open = (r?: OutRow) => update({ view: 'overview', p: k, filters: { by: 'all', ...(r ? seat(r) : {}) } }, true);
    const r = out?.byKey.get(k);
    if (r || !out) return open(r);
    loadFew(out).then((d) => open(d.byKey.get(k)), () => open());
  }, [update, out, seat]);
  /** About's "Open …": the page, with the players and the position that were on show there. */
  const openWith = useCallback((v: View, w: { a: string; b: string; role: number }) => {
    const r = out?.byKey.get(w.a);
    if (v === 'finishing') update({ view: v, p: w.a, filters: { season: '2026', pos: 'FMD', floor: 0 } }, true);
    else update({ view: v, p: w.a, ...(v === 'compare' ? { a: w.a, b: w.b } : {}),
      filters: { season: '2026', role: f.role === ALL ? ALL : w.role, by: 'all', ...(r && r.c.min < f.mins ? { mins: NEED } : {}) } }, true);
    window.scrollTo(0, 0);
  }, [out, update, f.role, f.mins]);
  const renderPanel = (p: Ranked): ReactNode => board && (
    <PlayerPanel p={p} board={board} population={populationLabel(f)} meta={live ? meta : null}
      mover={movers.has(p.key)} onSelect={(k) => update({ p: k })} onClose={() => update({ p: null })}
      onCompare={toCompare} onShots={live ? toShots : undefined} onPage={(k) => update({ view: 'finishing', p: k }, true)} />
  );
  const renderOut = (p: Ranked): ReactNode => out && oboard && (
    <OutPanel key={p.key} p={p} board={peersOf(p.o!.role)} out={out} by={f.by} setBy={setBy} onSelect={(k) => update({ p: k })} onClose={() => update({ p: null })} onCompare={toCompare} onFinishing={toFinishing}
      onPage={(k) => update({ view: 'overview', p: k }, true)} />
  );
  const still = <p className="empty">Opening their page…</p>;
  const outPage = waiting ? still : opened?.o && out && (
    <OutFocus p={opened} board={peersOf(opened.o.role)} field={fieldOf(opened.o.role)} out={out} by={f.by} setBy={setBy} onSelect={(k) => openPlayer(k)}
      onCompare={toCompare} onFinishing={toFinishing} onGoals={(k) => { update({ view: 'goals', p: k }, true); window.scrollTo(0, 0); }} onProfile={profilePid} />
  );
  const finPage = waiting ? still : opened && board && (
    <PlayerPanel wide p={opened} board={board} population={populationLabel(f)} meta={live ? meta : null} mover={movers.has(opened.key)} onSelect={(k) => openPlayer(k)} onClose={closePlayer}
      onCompare={toCompare} onShots={live ? toShots : undefined} onScores={f.season === '2026' ? toScores : undefined} />
  );
  const limits = `at least ${Math.max(NEED, f.mins)} minutes${f.leagues.length ? `, ${f.leagues.join(' + ')}` : ', all five leagues'}`;
  const opop = out ? `${roleOf(out, f.role).name}, ${limits}` : '';
  const L = outMode && f.by !== 'fin' ? lens(f.by) : outMode ? lens('fin') : null;
  const slug = (l: string) => l.toLowerCase().split(' ').join('-');
  const csvName = `fes-${slug(SEASON_LABEL[f.season]).replace('/', '-')}-${f.pos === 'F' ? 'forwards' : 'outfield'}-over${f.floor}shots`
    + `${f.minutes ? `-${f.minutes}min` : ''}${f.leagues.length ? `-${f.leagues.map(slug).join('-')}` : ''}.csv`;
  const shotsLeague = view === 'shots' && (s.k === 'league' || f.season === '2015');
  const showFilters = !none && !isAbout && (view !== 'calculator' || f.season === '2026') && !shotsLeague;
  const searchLabel = view === 'overview' || view === 'finishing' ? 'Find a player or club' : view === 'charts' ? 'Highlight a player or club' : undefined;
  // the score can be changed wherever more than one is drawn
  const scoreSwitch = !isAbout && f.season === '2026' && view !== 'finishing' && view !== 'shots';
  const population = populationLabel(f);
  const sourceNote = f.season === '2015' && sb
    ? <span className="src-sb"><img src={`./${sb.logo}`} alt="StatsBomb" width={96} height={15} /> 2015/16, scores and ranks</span>
    : <span className="num">{meta ? `${meta.sources[0]} · to ${updatedLabel(meta.fetchedAt).replace('Updated ', '').split(' · ')[0]}` : isBzzoiro(f.season) ? 'Bzzoiro Sports Data' : 'Understat'}</span>;

  return (
    <FindContext.Provider value={finder}>
    <div className="app">
      <Header view={view} filters={f} go={go} setSeason={toSeason}
        mode={mode} setMode={setMode} absent={absent} lit={mark.lit} press={mark.press} inside={isOpen} />
      {opened && (
        <FocusBar name={opened.name} back={closePlayer} steps={steps} search={search} setSearch={setSearch} hits={hits} found={spot ? spot.size : null}
          under={outMode ? <ScoreSwitch by={f.by} set={setBy} /> : null} />
      )}
      {showFilters && !opened && outMode && out && (
        <OutBar filters={f} leagues={oleagues} roles={out.roles} set={setFilters} search={search} setSearch={setSearch}
          searchLabel={searchLabel} found={spot ? spot.size : null} hits={searchLabel ? hits : null} low={canFew} noted={view === 'charts'} showLeagues={view !== 'leagues'} showScore={view !== 'goals'} only={view === 'calculator' ? CALC : undefined} />
      )}
      {showFilters && !opened && !outMode && (view !== 'calculator' || scoreSwitch) && (
        <FilterBar under={scoreSwitch ? <ScoreSwitch by={f.by} set={setBy} only={view === 'calculator' ? CALC : undefined} /> : null} bare={view === 'calculator'} filters={f} leagues={leagues} set={setFilters} search={search} setSearch={setSearch}
          searchLabel={searchLabel}
          found={spot ? spot.size : null} noted={view === 'charts'} showLeagues={view !== 'leagues'} />
      )}
      <main id="main" className="wrap main">
        <LensContext.Provider value={L}>
        <SpotContext.Provider value={opened ? null : spot}>
        <Suspense fallback={<p className="empty">Loading…</p>}>
        <h1 className="sr">Inchstone: {openName ? `${openName}, ` : ''}{TITLES[view]}</h1>
        {error && <p className="empty">Could not load the data: {error}</p>}
        {!isAbout && !none && !error && view !== 'calculator' && <HoldHint />}
        {isAbout && out && <AboutPage out={out} role={f.role} go={(v) => go(v)} open={openWith} onFes={() => setAbout(true)}
          onGoals={() => { update({ view: 'goals', filters: { season: '2026' } }, true); window.scrollTo(0, 0); }} />}
        {isAbout && !out && !error && <p className="empty">Loading…</p>}
        {!isAbout && none && <NoSeason season={f.season} setSeason={(season) => update({ filters: { season }, p: null })} />}
        {!isAbout && !none && !error && !shownBoard && (outMode || (view !== 'calculator' && !shotsLeague)) && <p className="empty">Loading the season…</p>}
        {outMode && out && oboard && view === 'overview' && (
          <OutOverview out={out} board={oboard} few={wantFew ? fboard ?? (few === 'failed' ? 'failed' : 'loading') : null} retry={() => setFew(null)} goals={gboard ?? oboard} role={f.role} by={f.by} setBy={setBy} selected={s.p} onOpen={openPlayer} onFollow={(k) => update({ p: k, list: true })} onClear={() => update({ p: null, list: false })} onCompare={(a, b) => { update({ view: 'compare', a, b }, true); window.scrollTo(0, 0); }} onPick={pickPid} onProfile={profilePid}
            page={outPage} search={search} spot={spot} elsewhere={elsewhere} word={word} population={opop} />
        )}
        {outMode && out && oboard && view === 'charts' && f.by !== 'fin' && (
          <OutCharts out={out} board={oboard} role={f.role} by={f.by} population={opop} selected={s.p} onSelect={(k) => update({ p: k })} onPick={pickPid} onProfile={profilePid}
            renderPanel={renderOut} search={search} setSearch={setSearch} spot={spot} ex={s.ex} setEx={(ex) => update({ ex })} />
        )}
        {outMode && out && oboard && view === 'goals' && (
          <GoalsPage out={out} board={gboard ?? oboard} role={f.role} selected={s.p} onSelect={(k) => update({ p: k })} onPick={pickPid} onProfile={profilePid} onCompare={comparePid} />
        )}
        {view === 'goals' && f.season !== '2026' && (
          <section className="plate pad noseason">
            <h2>The goals behind the goals are drawn for <em>2026/27</em></h2>
            <p>Only this season’s feed keeps the moves before each goal.</p>
            <button type="button" className="pill solid" onClick={() => update({ filters: { season: '2026' } })}>Open 2026/27</button>
          </section>
        )}
        {outMode && out && oboard && view === 'compare' && (
          <OutCompare out={out} board={oboard} peers={peersOf} few={fboard} role={f.role} by={f.by} limits={limits} a={s.a} b={s.b} setAB={(a, b) => update({ a, b })}
            toGoals={(k) => { update({ view: 'goals', p: k }, true); window.scrollTo(0, 0); }} />
        )}
        {outMode && out && oall && view === 'leagues' && (
          <Leagues {...inLeagues} out={out} scored board={oall} population={`${roleOf(out, f.role).name}, at least ${Math.max(NEED, f.mins)} minutes`}
            own={[outMeasure(`s-${f.by}`), ...(f.by === 'all' ? ['goals', 'xgd', 'xa', 'gls'].map(outMeasure) : ownMeasures(f.by).slice(0, 5))]} unitNote={`top-10 ${lensOf(f.by).name.toLowerCase()} score`}
            onOpen={(k) => update({ view: 'overview', p: k, filters: { leagues: [] } }, true)} onLeague={leagueBoard('overview')} onClub={clubBoard('overview')}
            onCompare={(a, b) => { update({ view: 'compare', a, b, filters: { leagues: [] } }, true); window.scrollTo(0, 0); }} />
        )}
        {outMode && out && view === 'calculator' && (
          <Mix out={out} role={f.role} leagues={f.leagues} mins={f.mins} onOpen={(k) => update({ view: 'overview', p: k }, true)}
            renderSwitch={null} />
        )}
        {!outMode && board && view === 'finishing' && (
          <Overview board={board} population={population} selected={s.p} onOpen={openPlayer} csvName={csvName}
            search={search} spot={spot} sourceNote={sourceNote} page={finPage} />
        )}
        {!outMode && board && view === 'charts' && (
          <Charts board={board} filters={f} population={population} selected={s.p} onSelect={(k) => update({ p: k })}
            rankWith={rankWith} renderPanel={renderPanel} goLeagueShots={() => update({ view: 'shots', k: 'league' }, true)}
            search={search} setSearch={setSearch} ex={s.ex} setEx={(ex) => update({ ex })} />
        )}
        {view === 'shots' && (shotsLeague || board) && (
          <Shots season={f.season} board={board ?? []} filters={f} population={population} mode={s.k}
            setMode={(k) => update({ k })} player={s.p} setPlayer={(k) => update({ p: k })}
            meta={meta} movers={movers} onProfile={(k) => update({ view: 'finishing', p: k }, true)} />
        )}
        {!outMode && board && view === 'compare' && (
          <Compare board={board} population={population} a={s.a} b={s.b} meta={live ? meta : null}
            setAB={(a, b) => update({ a, b })} />
        )}
        {!outMode && allLeagues && view === 'leagues' && (
          <Leagues {...inLeagues} scored={false} out={f.season === '2026' ? out : null} board={allLeagues} population={populationLabel({ ...f, leagues: [] })}
            onOpen={(k) => update({ view: 'finishing', p: k, filters: { leagues: [] } }, true)}
            onLeague={leagueBoard('finishing')} onClub={clubBoard('finishing')} />
        )}
        {!outMode && view === 'calculator' && (full
          ? <Calculator key={isEurope(f.season) ? 'europe' : 'leagues'} players={full.players} leagues={full.leagues} />
          : <p className="empty">Loading the season…</p>)}
        </Suspense>
        </SpotContext.Provider>
        </LensContext.Provider>
      </main>
      <Footer meta={meta} sb={sb} season={f.season} openAbout={() => go('about')} openFes={() => setAbout(true)} />
      <TabBar view={view} go={go} season={f.season} empty={none} />
      {mark.down && <Stamp onClose={mark.lift} />}
      {about && <About meta={meta} sb={sb} season={f.season} onClose={() => setAbout(false)} />}
    </div>
    </FindContext.Provider>
  );
}
