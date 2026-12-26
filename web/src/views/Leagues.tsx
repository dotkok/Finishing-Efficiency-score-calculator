/**
 * The leagues (Round R as five columns; 2026-12-22 a page of their own). It
 * opens on all of them side by side, and one league opens in depth: how it
 * plays beside the others or one rival, its clubs, their form, its best
 * players and how its goals come. A club's name opens a page of its own
 * (leagues/ClubPage.tsx). The league, the rival and the club are in the
 * address (state.ts: in, vs, club).
 *
 * The figures are worked out here from what the app has loaded
 * (leagues/figures.ts), so they are as fresh as the daily job. A season that
 * has only finishing scores gets the parts those can carry.
 */
import type { ReactNode } from 'react';
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { loadZones } from '../data.ts';
import type { PlayerRow } from '../engine/fes.ts';
import type { Ranked, SeasonId, ZoneDoc } from '../model.ts';
import { LEAGUE_ABBR, leaguesOf, theLeague, unitOf } from '../model.ts';
import type { Few, LensId, Meeting, OutData } from '../out.ts';
import { ALL, lensOf, loadFew, loadMeetings, outMeasure, SKILLS } from '../out.ts';
import type { Sides } from '../scores.ts';
import { loadSides } from '../scores.ts';
import { fmt, Segmented } from '../ui/primitives.tsx';
import { ChartPlate, median } from '../charts/kit.tsx';
import type { Measure as Chart } from '../charts/measures.ts';
import type { GoalFigures, StyleMeasure, StyleRow } from './leagues/figures.ts';
import { endsOf, strengthsOf } from './leagues/ends.ts';
import { at, clubCounts, clubsOf, enoughFor, evenShare, goalFigures, handsOf, knownFor, movedClub, spreadOf, standing, strengths, styleOf, theBest } from './leagues/figures.ts';
import { Best } from './leagues/Best.tsx';
import { withFinishing } from './leagues/finish.ts';
import { fromResults } from './leagues/five.ts';
import type { Line } from './leagues/Glance.tsx';
import { Glance } from './leagues/Glance.tsx';
import { held, Reads, useSmall } from './leagues/held.tsx';
import type { Into } from './leagues/LeagueMade.tsx';
import { bestInto, gapInto, goalsInto, styleInto } from './leagues/LeagueMade.tsx';
import { Lit } from './leagues/Lit.tsx';
import { Names } from './leagues/Names.tsx';
import { ClubPage, ClubShort } from './leagues/ClubPage.tsx';
import { Clubs, columns } from './leagues/Clubs.tsx';
import type { Column, M } from './leagues/Columns.tsx';
import { Columns } from './leagues/Columns.tsx';
import { Even, signed2 } from './leagues/Even.tsx';
import { ClubPick } from './leagues/ClubPick.tsx';
import { clubNames, Form } from './leagues/Form.tsx';
import { TablePlate } from './leagues/Table.tsx';
import { tableOf } from './leagues/table.ts';
import { goalCards, Goals } from './leagues/Goals.tsx';
import { Style } from './leagues/Style.tsx';
import { firstPair, putAt, sendTo } from './leagues/two.ts';
import { keep, Paired, Tray, Two } from './leagues/Two.tsx';
import { readTier } from '../theme/quality.ts';
import { cards, look } from '../ui/cards.ts';
import './leagues/leagues.css';
import './leagues/five.css';

const LIVE: M[] = [
  { id: 'fes', label: 'FES', get: (r) => r.fes, f: fmt.fes },
  { id: 'gls', label: 'Goals', get: (r) => r.totals?.gls ?? NaN, f: (v) => String(v) },
  { id: 'gmx', label: 'Goals − xG', get: (r) => r.totals?.gMinusXg ?? NaN, f: fmt.signed },
  { id: 'conv', label: 'Conversion', get: (r) => r.totals?.gPerSh ?? NaN, f: fmt.rate },
  { id: 'xg', label: 'xG', get: (r) => r.totals?.xg ?? NaN, f: fmt.xg },
];
const BOARD: M[] = [
  { id: 'fes', label: 'FES', get: (r) => r.fes, f: fmt.fes },
  { id: 'wgp', label: 'Overperformance', get: (r) => r.comps.WGP, f: fmt.comp },
  { id: 'ce', label: 'Conversion', get: (r) => r.comps.CE, f: fmt.comp },
  { id: 'ssq', label: 'Shot selection', get: (r) => r.comps.SSQ, f: fmt.comp },
];

/** The numbers a league's style is read from, under each score. All are a player's, a full game. */
const STYLE: Record<Exclude<LensId, 'fin'>, string[]> = {
  all: ['rec', 'int', 'll', 'aw90', 'pp', 'pax', 'lng', 'crs', 'pc', 'dt90', 'nsh90', 'xa90'],
  ball: ['rec', 'tkl', 'int', 'clr', 'blk', 'ffa', 'lla'], duel: ['gw', 'net', 'aw', 'aw90'], pass: ['pp', 'cmp', 'pax', 'opph', 'lng', 'crs'],
  crea: ['pc', 'cd', 'kp', 'xa90'], drib: ['dt90', 'dw90', 'dw', 'lost'], chan: ['npx90', 'nsh90', 'xps'],
};
const SHARE = ['gw', 'aw', 'cmp', 'dw', 'xps', 'npx90', 'xa90'];
/** Small numbers a tenth apart are the whole story here, so they keep two places. */
const TWO = ['rec', 'tkl', 'int', 'clr', 'blk', 'll', 'ffa', 'lla', 'aw90', 'net', 'lng', 'pc', 'kp', 'dt90', 'dw90', 'nsh90', 'lost'];
const measureOf = (id: string): StyleMeasure => {
  const m = outMeasure(id);
  const f = TWO.includes(id) ? (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—') : id === 'pax' ? signed2 : m.f;
  return { id, label: m.short.replace(' + ', ' and '), f, get: (o) => m.get({ o } as Ranked), ends: SHARE.includes(id) ? ['highest', 'lowest'] : undefined };
};
/** What clubs are matched on: the numbers under the overall score, and how far up the pitch the players are. */
const ALIKE: StyleMeasure[] = [...STYLE.all.map(measureOf), { id: 'ax', label: 'Height up the pitch', f: (v) => `${Math.round(v)}`, get: (o) => o.c.ax ?? null, ends: ['highest', 'lowest'] }];
/** Kept, so a chart is not worked out again for a list made anew. */
const NUMBERS = Object.fromEntries((['all', 'ball', 'duel', 'pass', 'crea', 'drib', 'chan', 'fin'] as LensId[]).map((k) => [k, STYLE[k === 'fin' ? 'all' : k].map(measureOf)])) as Record<LensId, StyleMeasure[]>;
const SCORES: StyleMeasure[] = SKILLS.map((l) => ({ id: l.id, label: l.name, f: (v) => (Number.isFinite(v) ? v.toFixed(1) : '—'), get: (o) => o.s[l.i], club: (c) => c.s[l.i], ends: ['highest', 'lowest'] }));

export function Leagues({ board, out, pool, scored, role, by, season, population, metric, setMetric, onOpen, onLeague, onClub, onCompare, onShots, own, unitNote, league, vs, club, set }: {
  /** Every league's players, best first, on the page's filters. */
  board: readonly Ranked[];
  /** 2026/27's scores; null in every other season. */
  out: OutData | null;
  /** Everyone in the season, listed here or not, where they are loaded: how many clubs there are does not hang on the filters. */
  pool: readonly PlayerRow[] | null;
  /** The page is about Inchstone's scores, not finishing alone. */
  scored: boolean;
  role: number;
  by: LensId;
  season: SeasonId;
  population: string;
  metric: string;
  setMetric: (m: string) => void;
  onOpen: (key: string) => void;
  /** The board, filtered to one league, and to a position of it. */
  onLeague: (lg: string, role?: number) => void;
  onClub: (lg: string, club: string) => void;
  /** Two players, on Compare. */
  onCompare?: (a: string, b: string) => void;
  onShots: (lg: string | null) => void;
  /** Inchstone: the score's own numbers, the score first. */
  own?: Chart[];
  unitNote?: string;
  league: string | null;
  vs: string | null;
  club: string | null;
  set: (p: { in?: string | null; vs?: string | null; club?: string | null }, push?: boolean) => void;
}) {
  const [depth, setDepth] = useState<'5' | '10' | '20'>('5');
  const [n, setN] = useState<'10' | '25' | '50' | null>(null);
  /** The league followed down the page, and the way its cards are laid out on a phone: held outside, or a slide draws the whole page again. */
  const [followed] = useState(() => held<string | null>(null));
  const [how] = useState(() => held<'pack' | 'row'>(look('league-deck') === 'row' ? 'row' : 'pack'));
  const page = useRef<HTMLDivElement>(null);
  const small = useSmall();
  const [rows, setRows] = useState<'numbers' | 'scores'>('numbers');
  /** The club followed through the season, on its league's page. */
  const [line, setLine] = useState<string | null>(null);
  const everyone = scored && role === ALL;
  const metrics: M[] = own ? own.map((q) => ({ id: q.id, label: q.short, get: q.get, f: q.f })) : board.some((r) => r.totals) ? LIVE : BOARD;
  const m = metrics.find((x) => x.id === metric) ?? metrics[0];
  const counts = useMemo(() => clubCounts(out ? out.rows : pool ? pool.map((r) => ({ league: r.League, squad: r.Squad })) : board), [out, pool, board]);
  // every league of the season, though the filters may leave one with nobody on the list
  const leagues = useMemo(() => leaguesOf(counts.keys()), [counts]);
  const unit = unitOf(leagues);
  const count = ['', '', 'two', 'three', 'four', 'five'][leagues.length] ?? String(leagues.length);
  // an address can name a league this season does not have
  const lg = league && leagues.includes(league) ? league : null;
  const beside = lg && vs && vs !== lg && leagues.includes(vs) ? vs : null;

  // ── the figures ──
  const nBest = everyone ? 25 : board.length >= 200 ? 50 : board.length >= 80 ? 25 : 10;
  const best = useMemo(() => theBest(board, nBest), [board, nBest]);
  const even = useMemo(() => evenShare(best.length, counts), [best, counts]);
  const averaged = useMemo(() => clubsOf(board, new Set(best.map((r) => r.key)), enoughFor(everyone)), [board, best, everyone]);
  // both sides of every match, where this copy of the season has them; until they are here (and in an older copy) a club's strength is told from its players
  // 'old' is a copy without them. One that did not come is asked for again on the button, on another league or club, and when the connection is back
  const [met, setMet] = useState<Meeting[] | 'old' | 'failed' | null>(null);
  const [asked, setAsked] = useState(0);
  const again = () => { setMet(null); setAsked((k) => k + 1); };
  const tabled = season === '2026' && met !== 'old';
  useEffect(() => {
    if (season !== '2026' || (met && met !== 'failed')) return;
    let on = true;
    loadMeetings().then((m) => on && startTransition(() => setMet(m ?? 'old')), () => on && setMet('failed'));
    return () => { on = false; };
  }, [season, asked, league, club]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (met !== 'failed') return; window.addEventListener('online', again); return () => window.removeEventListener('online', again); }, [met]);
  const ends = useMemo(() => {
    if (!out || !met || met === 'old' || met === 'failed') return null;
    const lgOf = new Map(out.rows.filter((o) => !movedClub(o.squad)).map((o) => [o.squad, o.league]));
    return endsOf(met, (c) => lgOf.get(c));
  }, [out, met]);
  // a club's finishing is its goals against its chances, so it waits for both: who scored for whom (undefined until it is here, null where there is none), and the matches
  const [struck, setStruck] = useState<Sides | null | undefined>(undefined);
  const finishes = scored && !!out && (lg !== null || rows === 'scores');
  useEffect(() => {
    if (!finishes || struck) return;
    let on = true;
    loadSides().then((s) => on && startTransition(() => setStruck(s)));
    return () => { on = false; };
  }, [finishes, asked, league, club]); // eslint-disable-line react-hooks/exhaustive-deps
  const sides = met === null ? undefined : struck;
  // with one position chosen it is that position's goals, which the players' own rows have
  const clubs = useMemo(() => (scored ? withFinishing(averaged, ends, everyone ? sides : null) : averaged), [scored, averaged, ends, everyone, sides]);
  // kept: a new one is a new table
  const mineEnds = useMemo(() => ends?.filter((e) => e.league === lg) ?? null, [ends, lg]);
  const counted = useMemo(() => ({
    ids: new Set(best.map((r) => r.key)), share: lg ? (even.get(lg) ?? NaN) / (counts.get(lg) ?? NaN) : NaN,
    which: out ? `The ${nBest} highest ${everyone ? 'in each position' : out.roles[role]?.many ?? 'players'} in the ${count} leagues by ${by === 'all' ? 'overall' : lensOf(by).name.toLowerCase()} score.` : '',
  }), [best, even, counts, lg, out, nBest, everyone, role, count, by]);
  // two of its clubs side by side: the first two of its table, until others are sent there or chosen
  const pairs = scored && !!out && !!lg && cards('club-two');
  const [kept] = useState(keep);
  const standings = useMemo(() => (mineEnds ? tableOf(mineEnds) : null), [mineEnds]);
  const first = useMemo(() => (pairs ? firstPair(standings?.map((r) => r.name) ?? [], clubs.filter((c) => c.league === lg)) : null), [pairs, lg, clubs, standings]);
  const strong = useMemo(() => (ends ? strengthsOf(ends) : out ? strengths(out.rows) : null), [out, ends]);
  const style = useMemo(() => (scored && clubs.filter((c) => !c.thin).length >= leagues.length * 5 ? styleOf(clubs, rows === 'scores' ? SCORES : NUMBERS[by], leagues) : []), [scored, clubs, rows, by, leagues]);
  const [zones, setZones] = useState<{ season: SeasonId; doc: ZoneDoc | null } | null>(null);
  useEffect(() => {
    let on = true;
    loadZones<ZoneDoc>(season).then((doc) => on && startTransition(() => setZones({ season, doc })), () => on && setZones({ season, doc: null }));
    return () => { on = false; };
  }, [season]);
  const doc = zones?.season === season ? zones.doc : null;
  const goals = useMemo(() => new Map(leagues.flatMap((l): [string, GoalFigures][] => { const g = doc && goalFigures(doc, l); return g ? [[l, g]] : []; })), [doc, leagues]);
  // the results have every goal; the shots leave out own goals
  const results = useMemo(() => fromResults(ends, leagues), [ends, leagues]);
  // not the shots' own figure first and then another a moment later
  const aMatch = useMemo(() => results ?? new Map(out && season === '2026' && met === null ? [] : [...goals].map(([l, x]) => [l, x.goalsAMatch])), [results, goals, out, season, met]);
  const mids = new Map(leagues.map((l) => { const v = board.filter((r) => r.league === l).map((r) => r.fes); return [l, { n: v.length, mid: at(v, 0.5), top: at(v, 0.9) }]; }));
  const gaps = useMemo(() => new Map(leagues.map((l) => [l, strong ? spreadOf(strong.filter((c) => c.league === l).map((c) => c.v)) : NaN])), [leagues, strong]);
  const has = useMemo(() => new Map(leagues.map((l) => [l, best.filter((r) => r.league === l).length])), [leagues, best]);
  const dp = (v: number) => (Number.isFinite(v) ? v.toFixed(scored && by !== 'fin' ? 1 : 2) : '—');
  // the overview follows whichever league stands furthest from the rest, until another is chosen
  const odd = useMemo(() => [...leagues].sort((a, b) => { const far = (l: string) => style.filter((r) => r.real).reduce((t, r) => t + Math.abs(r.z.get(l) ?? 0), 0); return far(b) - far(a); })[0], [leagues, style]);
  /** Whatever follows a league, drawn again by itself when another is followed. */
  const following = (draw: (l: string) => ReactNode) => <Reads of={followed}>{(f) => draw(f && leagues.includes(f) ? f : odd)}</Reads>;
  const decked = small && !lg && leagues.length > 1 && look('league-deck') !== 'list';
  // a league's numbers, opened into its clubs
  const into = useMemo(() => {
    if (!cards('league-clubs') || !strong || !scored) return null;
    const names = new Map(leagues.map((l) => [l, strong.filter((c) => c.league === l).map((c) => c.name)]));
    return new Map<string, Into>([['best', bestInto(best, names, has)], ['gap', gapInto(strong, gaps)], ...(ends && results ? [['goals', goalsInto(ends, results)] as const] : [])]);
  }, [leagues, strong, scored, best, has, gaps, ends, results]);
  const styles = useMemo(() => (cards('league-clubs') && scored ? new Map(style.map((r) => [r, styleInto(clubs, r)])) : null), [scored, style, clubs]);
  const intoStyle = styles && ((r: StyleRow) => styles.get(r)!);
  const places = Math.max(20, ...counts.values());

  // on a phone the row of leagues is wider than the screen: bring the chosen one into it, and leave the page where it is
  const tabRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seg = tabRow.current?.querySelector<HTMLElement>('.seg');
    const on = seg?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (seg && on) seg.scrollLeft = on.offsetLeft - seg.offsetLeft - (seg.clientWidth - on.offsetWidth) / 2;
  }, [lg]);
  /** Whoever leads a league: its table's first club, or where there are no results the one whose players score highest. */
  const leader = (l: string): string | null => (ends && tableOf(ends.filter((e) => e.league === l))[0]?.name)
    ?? [...(strong ?? [])].filter((c) => c.league === l).sort((a, b) => b.v - a.v)[0]?.name
    ?? clubs.filter((c) => c.league === l).sort((a, b) => Number(a.thin) - Number(b.thin) || b.all - a.all)[0]?.name ?? null;
  // from a club to its league's table, clear of the bar at the top
  const toTable = useRef(false);
  useEffect(() => {
    if (!toTable.current || club) return;
    toTable.current = false;
    document.getElementById('lx-table')?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [club]);
  const open = (l: string) => { set({ in: l, club: null, vs: null }, true); window.scrollTo(0, 0); };
  const toTwo = () => { const k = kept.get(); if (k) kept.set({ ...k, sent: null });
    // once the tray has gone, or the page is as much shorter while it scrolls
    requestAnimationFrame(() => document.getElementById('lx-two')?.scrollIntoView({ block: 'start', behavior: readTier() === 'full' ? 'smooth' : 'auto' }));
  };
  const openClub = (l: string, c: string) => { set({ in: l, club: c, ...(l === lg ? {} : { vs: null }) }, true); window.scrollTo(0, 0); };

  const overall = useMemo(() => median(board.map(m.get)), [board, m]);
  const cols: Column[] = useMemo(() => {
    if (!lg) return leagues.map((l) => ({ id: l, title: l, hint: `Open ${theLeague(l)}`, rows: board.filter((r) => r.league === l), open: () => open(l), also: overall }));
    const mine = board.filter((r) => r.league === lg);
    if (!everyone || !out) return [{ id: lg, title: lg, hint: `Open the ${lg} board`, rows: mine, open: () => onLeague(lg), also: overall }];
    return out.roles.map((r, i) => ({ id: r.id, title: r.name, hint: `Open the ${lg} board on ${r.many}`, rows: mine.filter((p) => p.o!.role === i), open: () => onLeague(lg, i), also: median(board.filter((p) => p.o!.role === i).map(m.get)) }));
  }, [lg, leagues, board, everyone, out, overall, m]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = everyone && out ? out.roles.map((r, i) => ({ name: r.name, role: i })) : [{ name: scored && out ? out.roles[role].name : 'Players', role: null }];
  const bestN = Number(n ?? nBest);
  const what = scored ? (by === 'all' ? 'overall' : lensOf(by).name.toLowerCase()) : 'finishing';

  const bar = (
    <div className="lg-bar">
      <Segmented label="Metric" value={m.id} options={metrics.map((x) => ({ value: x.id, label: x.label }))} onChange={setMetric} />
      <Segmented label="Players shown" value={depth} options={(['5', '10', '20'] as const).map((k) => ({ value: k, label: `Top ${k}` }))} onChange={setDepth} />
      <p className="kicker">{population} · scored across every {unit} at once</p>
    </div>
  );
  const colNote = (
    <p className="hint">Gold marks a {unitNote ?? 'top-10 finisher'} across every {unit}{everyone ? ', in their position' : ''}. On each line every tick is a player: the tall one is the median
      {lg ? ' here' : ` of the ${unit}`}, the dotted one everyone’s. The tick on each bar is the median too. Press a name to open it{lg ? ', or a heading for the board' : ''}.</p>
  );
  const styleTools = (
    <>
      {besides('The average club')}
      {!lg && following((l) => <Segmented label="Follow" value={l} options={leagues.map((q) => ({ value: q, label: q }))} onChange={followed.set} />)}
      <Segmented label="Rows" value={rows} options={[{ value: 'numbers', label: 'The numbers' }, { value: 'scores', label: 'The seven scores' }]} onChange={setRows} />
    </>
  );
  /** The league set beside this one, on the charts that draw it. */
  function besides(none: string) {
    return lg && (
    <label className="lx-vs"><span className="f-label">Compare with</span>
      <select className="input" value={beside ?? ''} onChange={(e) => set({ vs: e.target.value || null })}>
        <option value="">{none}</option>
        {leagues.filter((l) => l !== lg).map((l) => <option key={l} value={l}>{l}</option>)}
      </select></label>
    );
  }
  const goalPlate = (goals.size > 0 && (
    <ChartPlate id="lx-goals" wide title={<>How {lg ? 'its' : 'the'} goals <em>come</em></>} minH={420}
      guide="Every shot in the data, whoever took it: the filters above do not change these."
      tools={<>{besides(`All ${count}`)}<button type="button" className="pill" onClick={() => onShots(lg)}>Where on the pitch</button></>}
      note={`${leagues.filter((l) => goals.has(l)).map((l) => `${l} ${goals.get(l)!.matches} matches, ${goals.get(l)!.goals} goals`).join(' · ')}. Own goals are not in the shots, so ${results ? 'only goals a match counts them' : 'they are not here'}.${season === '2026' ? ' Penalties and long shots are few, and a handful of them moves a share.' : ''}`}>
      {() => <GoalsPart goals={goals} results={results} out={out} leagues={leagues} a={lg} b={beside} />}
    </ChartPlate>
  ));
  // on a club's page another league opens on a club too: the one that leads it
  const names = useMemo(() => (lg ? [...new Set((out ? out.rows : pool ? pool.map((r) => ({ league: r.League, squad: r.Squad })) : board).filter((r) => r.league === lg && !movedClub(r.squad)).map((r) => r.squad))].sort((a, b) => a.localeCompare(b)) : []), [lg, out, pool, board]);
  const here = !!lg && !!club && names.includes(club);
  const tabs = (
    <div className="lx-tabs" ref={tabRow}>
      <Segmented label={unit === 'league' ? 'League' : 'Competition'} value={lg ?? ''} onChange={(l) => { const top = l && here ? leader(l) : null; if (top) openClub(l, top); else if (l) open(l); else { set({ in: null, vs: null, club: null }, true); window.scrollTo(0, 0); } }}
        options={[{ value: '', label: `All ${count}` }, ...leagues.map((l) => ({ value: l, label: l }))]} />
    </div>
  );
  const known = (l: string) => knownFor(style, l, 2);
  const sections = small && cards('section-names') && <Names page={page} />;
  if (here) {
    const go = { onOpen, openClub, onClub: (c: string) => onClub(lg, c), back: () => { set({ club: null }, true); window.scrollTo(0, 0); }, table: () => { toTable.current = true; set({ club: null }, true); } };
    const mine = clubs.filter((c) => c.league === lg);
    return (
      <div className="leagues lx" ref={page}>
        {tabs}
        {sections}
        {out && strong
          ? <ClubPage key={`${lg}|${club}`} out={out} name={club} league={lg} names={names} by={by} strong={strong} ends={ends} sides={sides} counts={counts} numbers={NUMBERS[by]} scores={SCORES} all={ALIKE} go={go} />
          : <ClubShort name={club} league={lg} names={names} clubs={mine} pool={pool} nBest={best.length} population={population} unit={unit} go={go}
            lines={columns(mine, null, false, best.length).filter((c) => c.id !== 'best').map((c) => ({ id: c.id, label: c.id === 'all' ? 'Finishing' : c.id === 'gmx' ? 'Goals − xG' : c.id === 'conv' ? 'Conversion' : c.id === 'xg' ? 'Expected goals' : c.head, get: c.get, f: c.f }))} />}
      </div>
    );
  }
  if (!board.length) return <p className="empty">Nobody is on these filters. Lower the minutes or the shots to see the {unit}s.</p>;
  const noStyle = scored && !style.length && <p className="hint">How the leagues play is not drawn on these filters: too few clubs have {enoughFor(everyone)} players on the list.</p>;

  if (lg) {
    const mine = clubs.filter((c) => c.league === lg);
    const mid = mids.get(lg)!;
    const g = goals.get(lg);
    const k = knownFor(style, lg, 3);
    // the one followed through the season: the league's highest, until another is chosen
    const placed = [...mine].sort((x, y) => Number(x.thin) - Number(y.thin) || y.all - x.all);
    const shown = mine.some((c) => c.name === line) ? line : placed[0]?.name ?? null;
    const strip: { l: string; v: string; sub: string }[] = [
      { l: `Of the best ${best.length}`, v: String(has.get(lg)), sub: `an even share is ${Math.round(even.get(lg) ?? 0)}` },
      { l: 'Middle score', v: dp(mid.mid), sub: `its top tenth start at ${dp(mid.top)}` },
      ...(g ? [{ l: 'Goals a match', v: (aMatch.get(lg) ?? NaN).toFixed(2), sub: standing(aMatch, lg) }] : []),
      ...(strong ? [{ l: 'Gap between clubs', v: `±${gaps.get(lg)!.toFixed(2)}`, sub: `xG a game, ${standing(gaps, lg, { top: 'the widest', low: 'the closest', by: 'widest' })}` }] : []),
    ];
    return (
      <div className="leagues lx" ref={page}>
        {tabs}
        {sections}
        <section className="lx-head" aria-labelledby="lx-title">
          <div>
            <h2 id="lx-title">{lg}</h2>
            <p>{counts.get(lg)} clubs, {mid.n} players on this list.{k.length > 0 && <> {everyone || !out ? 'It stands' : `Its ${out.roles[role].many} stand`} out for the {k.length > 1 ? `${k.slice(0, -1).join(', the ')} and the ${k[k.length - 1]}` : k[0]} of the {count}.</>}</p>
          </div>
          <div className="lx-acts">
            <span className="lx-vs"><span className="f-label" aria-hidden="true">Club</span>
              <ClubPick league={lg} names={names} table={ends ? tableOf(ends.filter((e) => e.league === lg)) : null} value={null} onPick={(c) => openClub(lg, c)} /></span>
            <button type="button" className="pill" onClick={() => onLeague(lg)}>Open its board</button>
          </div>
        </section>
        <dl className="strip lx-strip">{strip.map((s) => <div key={s.l}><dt className="kicker">{s.l}</dt><dd className="num">{s.v}<span className="dsub">{s.sub}</span></dd></div>)}</dl>
        <div className="lx-stack">
          {tabled && <TablePlate key={lg} league={lg} clubs={counts.get(lg) ?? 20} ends={ends} failed={met === 'failed'} again={again} openClub={(c) => openClub(lg, c)} />}
          {season !== '2026' && <p className="hint lx-untabled"><b>No league table here.</b> Only 2026/27 has one: Europe and the older seasons have no match results in this data. From a club’s page, another {unit} opens on the club whose players have the best finishing scores.</p>}
          {style.length > 0 && (
            <ChartPlate id="lx-style" wide title={<>How it <em>plays</em></>} minH={620} tools={styleTools}
              guide={`${lg} in gold${beside ? `, ${beside} in ink` : ''}. Press a mark to put that league beside it.`}>
              {() => <Style style={style} a={lg} b={beside} clubs={clubs.filter((c) => !c.thin).length} onPick={(l) => l !== lg && set({ vs: l })} into={intoStyle} places={places} />}
            </ChartPlate>
          )}
          {noStyle}
          <ChartPlate id="lx-clubs" wide title={<>Club by <em>club</em></>} minH={560}
            guide={scored ? 'A club’s players averaged by their minutes, and its finishing from its goals. The more colour, the further above the league’s usual club. Press a club to open its own page, a heading to sort.'
              : `Only the players on this list (${population.toLowerCase()}), so a club’s other scorers are not counted. Press a club to open its own page, a heading to sort.`}
            note={`${mine.some((c) => c.thin) ? `Clubs in grey have fewer than ${enoughFor(everyone)} players here, too few to place. ` : ''}A player who changed clubs inside the ${unit} counts for it, and for neither club.${mine.some((c) => c.fin?.games) ? ' Their goals still count for the club they were playing for.' : ''}`}>
            {() => <Paired kept={kept} lg={lg} first={first} clubs={mine}>{(pair, sent) => <><Clubs key={lg} clubs={mine} strong={strong ? new Map(strong.filter((c) => c.league === lg).map((c) => [c.name, c])) : null} ends={mineEnds} by={scored ? by : null} best={counted} roles={scored && out ? out.roles : null} openClub={(c) => openClub(lg, c)}
              two={pair?.of} send={(c, from) => { if (pair!.of.includes(c)) return toTwo(); const next = sendTo(pair!, c); kept.set({ lg, pair: next, sent: { side: next.last, from, n: (sent?.n ?? 0) + 1 } }); }} />
              {pair && sent && <Tray pair={pair} sent={sent} go={toTwo} away={() => kept.set({ lg, pair, sent: null })} />}</>}</Paired>}
          </ChartPlate>
          {first && out && (
            <ChartPlate id="lx-two" wide title={<>Two clubs, <em>side by side</em></>} minH={520}
              note={`Every score is the average of a club’s players by their minutes, but for finishing: that is its goals against what its chances were worth. Duels change so much from match to match that a small gap there says little.`}>
              {(w) => <Paired kept={kept} lg={lg} first={first} clubs={mine}>{(pair) => pair && <Two key={lg} w={w} league={lg} clubs={mine} pair={pair} put={(side, c) => kept.set({ lg, pair: putAt(pair, side, c), sent: null })} ends={mineEnds} table={standings} names={mine.map((c) => c.name).sort((a, b) => a.localeCompare(b))}
                out={out} role={role} by={by === 'all' ? '' : ` by ${what} score`} openClub={(c) => openClub(lg, c)} compare={(a, b) => onCompare?.(a, b)} />}</Paired>}
            </ChartPlate>
          )}
          {scored && out && (
            <ChartPlate id="lx-form" wide title={<>Through the <em>season</em></>} minH={400}
              guide={`Each club’s ${by === 'all' ? 'match score' : `${what} score`}, averaged over its last five matches. 5 is an ordinary match.`}
              tools={<span className="lx-vs"><span className="f-label" aria-hidden="true">Club</span><ClubPick league={lg} names={clubNames(out, lg)} table={ends ? tableOf(ends.filter((e) => e.league === lg)) : null} value={shown ?? ''} onPick={setLine} /></span>}
              note="Up and down compare a club’s last five matches with its first five. Five is a small sample and the opponents differ, so take it as form, not as proof: a club’s own page sets each match beside its opponent. Every position counts here, and finishing does not: one match says too little about it.">
              {(w) => <Form out={out} league={lg} by={by} club={shown} setClub={setLine} w={w} />}
            </ChartPlate>
          )}
          <section aria-labelledby="lx-best-h">
            <h3 id="lx-best-h" className="ctitle lx-sec">Its best {everyone ? <>in each <em>position</em></> : <em>players</em>}</h3>
            {bar}
            <Columns cols={cols} m={m} depth={Number(depth)} unit={unit} onOpen={onOpen} />
            {colNote}
          </section>
          {goalPlate}
          <Limits scored={scored} tables={tabled} unit={unit} season={season} />
        </div>
      </div>
    );
  }

  const lines: Line[] = [
    { id: 'mid', name: 'Middle score', v: new Map([...mids].map(([l, x]) => [l, x.mid])), f: dp, words: { top: 'the highest', low: 'the lowest' } },
    { id: 'top', name: 'Top tenth from', v: new Map([...mids].map(([l, x]) => [l, x.top])), f: dp, words: { top: 'the highest', low: 'the lowest' } },
    ...(goals.size > 0 ? [{ id: 'goals', name: 'Goals a match', v: aMatch, f: (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—'), words: { top: 'the most', low: 'the fewest' } }] : []),
    ...(strong ? [{ id: 'gap', name: 'Gap between clubs', v: gaps, f: (v: number) => `±${v.toFixed(2)}`, words: { top: 'the widest', low: 'the closest', by: 'widest' } }] : []),
  ];
  return (
    <div className="leagues lx" ref={page}>
      {tabs}
      {sections}
      {cards('league-lit') && <Lit root={page} followed={followed} leagues={leagues} front={decked ? odd : null} />}
      <div className="lx-stack">
        <section className="plate pad" aria-labelledby="lx-title">
          <h2 id="lx-title" className="ctitle">{leagues.length === 5 ? 'Five leagues' : `${count[0].toUpperCase()}${count.slice(1)} ${unit}s`}, at a <em>glance</em></h2>
          <p className="cguide">{decked ? `Slide to the next ${unit}, or press a name. Open one for` : `Press a ${unit} to open it:`} {scored ? 'how it plays, its clubs, their form' : 'its clubs, its goals'} and its best players.</p>
          {look('league-deck') === 'both' && decked && <Reads of={how}>{(h) => <div className="lx-how"><Segmented label="Cards" value={h} options={[{ value: 'pack', label: 'Pack' }, { value: 'row', label: 'Row' }]} onChange={how.set} /></div>}</Reads>}
          {following((front) => <Glance leagues={leagues} unit={unit} n={best.length} has={has} even={even} clubs={counts} players={new Map(leagues.map((l) => [l, mids.get(l)!.n]))} lines={lines}
            known={style.length > 0 ? (l) => known(l).join(', ') : null} open={open} into={into} deck={decked ? { how, at: front, onAt: followed.set } : null} />)}
          <p className="hint">{population}, by {what} score{everyone ? `: the best ${best.length} are the best ${nBest} in each position` : ''}. The mark on each bar is an even share for its number of clubs.
            {strong && ` The gap is how far a typical club sits from level, in expected goals a game: the smaller, the closer the ${unit}.`}</p>
        </section>

        <section aria-labelledby="lx-cols-h">
          <h2 id="lx-cols-h" className="ctitle lx-sec">The best in each <em>{unit}</em></h2>
          {bar}
          {!decked ? <Columns cols={cols} m={m} depth={Number(depth)} unit={unit} onOpen={onOpen} lit />
            : <Reads of={how}>{(h) => following((l) => <Columns cols={cols} m={m} depth={Number(depth)} unit={unit} onOpen={onOpen} deck={{ how: h, at: l, onAt: followed.set, short: (q) => LEAGUE_ABBR[q] ?? q, label: 'The best, a league to a card' }} />)}</Reads>}
          {colNote}
        </section>

        <ChartPlate id="lx-best" wide title={<>Where the best <em>play</em></>} minH={360}
          guide={`A dot a player, best first; gold is the top ten${everyone ? ' of a position' : ''}. The mark on each bar is an even share for the number of clubs.`}
          tools={<Segmented label="How many" value={String(bestN) as '10' | '25' | '50'} options={(['10', '25', '50'] as const).map((k) => ({ value: k, label: `Best ${k}`, title: everyone ? `The best ${k} in each position` : undefined }))} onChange={setN} />}>
          {() => <Best board={board} n={bestN} leagues={leagues} clubs={counts} groups={groups} onOpen={onOpen} onLeague={open} />}
        </ChartPlate>

        {style.length > 0 && (
          <ChartPlate id="lx-style" wide title={<>How each league <em>plays</em></>} minH={620} tools={styleTools} guide="Choose a league to follow down the page, or press its mark.">
            {() => following((l) => <Style style={style} a={l} b={null} clubs={clubs.filter((c) => !c.thin).length} onPick={followed.set} into={intoStyle} places={places} order={leagues} />)}
          </ChartPlate>
        )}
        {noStyle}
        {strong && (
          <ChartPlate id="lx-even" wide title={<>How even is <em>it?</em></>} minH={420}
            guide="A dot a club: the goals its chances were worth, less the other side’s, a game. Level is the upright line; the figure is how far a typical club sits from it. Press a club to open it."
            note="Read from the chances with each club’s ranked players on the pitch, whatever the position above.">
            {(w) => <Even clubs={strong} leagues={leagues} w={w} onClub={openClub} onLeague={open} />}
          </ChartPlate>
        )}
        {goalPlate}
        <Limits scored={scored} tables={tabled} unit={unit} season={season} />
      </div>
    </div>
  );
}

/** The goals, with the moves behind them once the players under 450 minutes are here: a goal counts whoever is in it. */
function GoalsPart({ goals, results, out, leagues, a, b }: { goals: ReadonlyMap<string, GoalFigures>; results: ReadonlyMap<string, number> | null; out: OutData | null; leagues: string[]; a: string | null; b: string | null }) {
  const [few, setFew] = useState<Few | null>(null);
  useEffect(() => { let on = true; if (out) loadFew(out).then((d) => on && setFew(d), () => undefined); return () => { on = false; }; }, [out]);
  const cards = useMemo(() => goalCards(goals, out && few ? handsOf([...out.rows, ...few.rows]) : null, results), [goals, out, few, results]);
  return <Goals cards={cards} leagues={leagues} a={a} b={b} />;
}

function Limits({ scored, tables, unit, season }: { scored: boolean; tables: boolean; unit: string; season: SeasonId }) {
  return (
    <section className="lx-limits" aria-labelledby="lx-limits-h">
      <h3 id="lx-limits-h" className="kicker">What this cannot tell you</h3>
      <ul>
        <li>Which {unit} is the hardest. Everyone is scored on what they did against their own {unit}’s teams, so more high scores can mean better players or easier opponents.</li>
        {season === '2015' && <li>Anything about the Bundesliga: the 2015/16 release holds only one club’s matches.</li>}
        {scored && !tables && <li>Results, points or tables: the data has none, so a club’s chances stand in for them.</li>}
        {!scored && <li>How a {unit} plays without the ball: this view has finishing only{season === '2026' ? '. Choose another score above for the rest' : ', and only 2026/27 has more'}.</li>}
        <li>How it compares with another season: scores are set against the players of their own.</li>
      </ul>
    </section>
  );
}
