/**
 * One club (2026-12-22), opened by its name anywhere on the Leagues page and
 * kept in the address (club=). This season it is the whole team, every
 * position, whatever the filters above say: its matches, its players on a
 * pitch, how it plays and who plays like it, who it leans on, and its shots
 * and goals. A season with finishing alone gets the parts that can carry it.
 */
import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { PlayerRow } from '../../engine/fes.ts';
import type { Shot } from '../../data.ts';
import type { Ranked } from '../../model.ts';
import { keyOf, placeOf, theLeague } from '../../model.ts';
import type { Few, Game, LensId, OutData, OutRow } from '../../out.ts';
import { ALL, dateOf, dayOf, lensOf, loadFew, loadGames, loadShots, rankOut, roleOf } from '../../out.ts';
import { DepthCard, z } from '../../spatial/components/DepthCard.tsx';
import { cards } from '../../ui/cards.ts';
import { ord, say, Segmented } from '../../ui/primitives.tsx';
import { PlayerCard } from '../../ui/preview/PlayerCard.tsx';
import '../../ui/preview/preview.css';
import { ChanceMap } from '../../ui/ChanceMap.tsx';
import { byDate, ShotMap } from '../../ui/ShotMap.tsx';
import { ChartPlate, Measure } from '../../charts/kit.tsx';
import { easeHot, setHot, useHot, useHotShot } from '../../charts/link.ts';
import { MiniStrip } from '../../charts/MiniStrip.tsx';
import { Cumulative } from '../../charts/ShotCharts.tsx';
import { readTier } from '../../theme/quality.ts';
import type { Match } from './club.ts';
import { alikeTo, effectOf, inCommon, leanOf, matchesOf, UNSTEADY, vectorsOf } from './club.ts';
import { ClubGoals } from './ClubGoals.tsx';
import { signed2 } from './Even.tsx';
import type { Club, Strength, StyleMeasure } from './figures.ts';
import { at, clubFigure, clubsOf, enoughFor, evenShare, formOf, movedClub, placeIn, theBest } from './figures.ts';
import type { Sides } from '../../scores.ts';
import { against, finishingOf, withFinishing } from './finish.ts';
import { Corners, EndsTable, Mirror } from './BothEnds.tsx';
import { Behind } from './Behind.tsx';
import { ClubPick } from './ClubPick.tsx';
import { DayCard } from './DayCard.tsx';
import type { Ends } from './ends.ts';
import { placeBy } from './ends.ts';
import type { LeanRow } from './Leans.tsx';
import { Leans } from './Leans.tsx';
import { Matches } from './Matches.tsx';
import { Roll } from './Roll.tsx';
import type { Standing } from './table.ts';
import { tableOf } from './table.ts';
import { Pips, standingOf } from './Table.tsx';
import { gradient } from '../../charts/ramp.ts';
import { useStrip } from '../../charts/stand/Hill.tsx';
import { SeatSwitch, useSeat } from '../../charts/stand/seat.tsx';
import type { Stood } from './Team.tsx';
import { goldOf, Team } from './Team.tsx';

const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const num = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? v : 0);
/** Mid-sentence, but xA stays xA. */
const low = (s: string) => (/^x[A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** "the most", "6th most", "2nd fewest". */
const nth = (n: number, word: string) => (n === 1 ? `the ${word}` : `${ord(n)} ${word}`);
const listed = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');

export interface Ways { onOpen: (key: string) => void; openClub: (lg: string, club: string) => void; onClub: (c: string) => void; back: () => void; /** Its league's table. */ table: () => void }

/** The name, what it is among its league's, and the ways on from it. */
function Head({ name, league, names, table = null, say: line, strip, under, go }: { name: string; league: string; names: string[]; table?: readonly Standing[] | null; say: ReactNode; strip: { l: string; v: ReactNode; sub: ReactNode }[]; /** What one of the figures opens, under them all. */ under?: ReactNode; go: Ways }) {
  return (
    <>
      <section className="lx-head" aria-labelledby="lx-title">
        <div>
          <p className="lx-crumb"><button type="button" className="link" onClick={go.back}>{league}</button> <span aria-hidden="true">/</span></p>
          <h2 id="lx-title">{name}</h2>
          <p>{line}</p>
        </div>
        <div className="lx-acts">
          <span className="lx-vs"><span className="f-label" aria-hidden="true">Club</span>
            <ClubPick league={league} names={names} table={table} value={name} onPick={(c) => go.openClub(league, c)} /></span>
          <button type="button" className="pill" onClick={() => go.onClub(name)}>Open on the board</button>
        </div>
      </section>
      <dl className="strip lx-strip">{strip.map((s) => <div key={s.l}><dt className="kicker">{s.l}</dt><dd className="num">{s.v}<span className="dsub">{s.sub}</span></dd></div>)}</dl>
      {under}
    </>
  );
}

/** Its players, best first; the one pointed at here is the one lit on the pitch. */
function Players({ rows, onOpen }: { rows: readonly { key: string; name: string; note: string; v: string; top: boolean }[]; onOpen: (k: string) => void }) {
  const hot = useHot();
  return (
    <ol className="lx-players">
      {rows.map((r) => (
        <li key={r.key}><button type="button" onClick={() => onOpen(r.key)} className={`${r.top ? 'top10' : ''}${hot === r.key ? ' hot' : ''}`.trim() || undefined}
          onPointerEnter={() => setHot(r.key)} onPointerLeave={easeHot} onFocus={() => setHot(r.key)} onBlur={() => setHot(null)}>
          <span className="name">{r.name}</span><span className="num pl">{r.note}</span><b className="num">{r.v}</b>
        </button></li>
      ))}
    </ol>
  );
}

const ranked = (rows: readonly Ranked[]) => rows.map((r) => ({ key: r.key, name: r.name, note: `#${placeOf(r)}`, v: say(r), top: r.rank <= 10 }));

/** Where the club stands on each measure among its league's: a tick a club. */
export interface Line { id: string; label: string; get: (c: Club) => number; f: (v: number) => string; /** Why no place is given. */ unplaced?: string }
function Lines({ club, clubs, lines, openClub }: { club: Club; clubs: readonly Club[]; lines: readonly Line[]; openClub: Ways['openClub'] }) {
  const placed = clubs.filter((c) => !c.thin);
  return (
    <div className="lx-lines">
      {lines.map((l) => {
        const v = placed.map(l.get).filter(Number.isFinite);
        const pad = (Math.max(...v) - Math.min(...v)) * 0.04 || 1;
        const n = l.unplaced ? 0 : placeIn(clubs, club, l.get);
        return (
          <div key={l.id}>
            <span className="what">{l.label}{l.unplaced && <small>{l.unplaced}</small>}</span>
            <Measure>{(w) => <MiniStrip w={w} f={l.f} label={`${l.label}, every club`} mark={l.get(club)} markLabel={club.name} dom={[Math.min(...v, l.get(club)) - pad, Math.max(...v, l.get(club)) + pad]}
              ticks={placed.filter((c) => Number.isFinite(l.get(c))).map((c) => ({ key: `club:${c.name}`, name: c.name, sub: l.label, v: l.get(c) }))} onSelect={(k) => openClub(club.league, k.slice(5))} />}</Measure>
            <b className="num">{l.f(l.get(club))}</b><span className="num at">{n ? ord(n) : '—'}</span>
          </div>
        );
      })}
    </div>
  );
}

// ── who it leans on, in any season that lists everyone ──────────────────

interface Had { key: string; name: string; squad: string; league: string; npx: number; xa: number; min: number }
const fromOut = (rows: readonly OutRow[]): Had[] => rows.map((o) => ({ key: o.key, name: o.name, squad: o.squad, league: o.league, npx: num(o.c.npx), xa: num(o.c.xa), min: num(o.c.min) }));
const fromPool = (rows: readonly PlayerRow[]): Had[] => rows.filter((r) => r.Pos !== 'GK').map((r) => ({ key: keyOf(r.Player, r.Squad, r.League), name: r.Player, squad: r.Squad, league: r.League, npx: num(r.npxG), xa: num(r.xA), min: num(r.Time) }));
const LEANS: { id: 'npx' | 'xa' | 'min'; name: string; note: string; n: number; f: (v: number) => string }[] = [
  { id: 'npx', name: 'Its chances', note: 'expected goals, penalties left out', n: 1, f: (v) => `${v.toFixed(1)} xG` },
  { id: 'xa', name: 'Setting them up', note: 'expected assists', n: 1, f: (v) => `${v.toFixed(1)} xA` },
  { id: 'min', name: 'Its minutes', note: 'outfield players', n: 10, f: (v) => `${Math.round(v).toLocaleString('en-GB')} minutes` },
];
function leanRows(had: readonly Had[], club: string, league: string): LeanRow[] {
  const squads = new Map<string, Had[]>();
  for (const h of had) if (h.league === league && !movedClub(h.squad)) squads.set(h.squad, [...(squads.get(h.squad) ?? []), h]);
  return LEANS.flatMap((q) => {
    const all = new Map([...squads].map(([k, hs]) => [k, leanOf(hs.map((h) => ({ key: h.key, name: h.name, v: h[q.id] })), q.n)]));
    const lean = all.get(club);
    const tops = [...all.values()].map((l) => l.top).filter(Number.isFinite);
    return lean?.parts.length ? [{ id: q.id, name: q.name, note: q.note, n: q.n, lean, f: q.f, place: tops.filter((v) => v > lean.top).length + 1, of: tops.length, usual: at(tops, 0.5) }] : [];
  });
}
function LeanPlate({ had, club, league, onOpen }: { had: readonly Had[]; club: string; league: string; onOpen: (k: string) => void }) {
  const rows = useMemo(() => leanRows(had, club, league), [had, club, league]);
  return rows.length ? (
    <ChartPlate id="lx-c-lean" wide title={<>Who it <em>leans on</em></>} minH={150} guide="Each bar is all the club has, cut up by player, the largest first. Press a piece to open the player."
      note="Everyone who has played counts, however little. Leaning on one player is not a fault, only a risk if they are missing.">
      {() => <Leans rows={rows} onOpen={onOpen} />}
    </ChartPlate>
  ) : null;
}

// ── this season ─────────────────────────────────────────────────────────

export function ClubPage({ out, name, league, names, by, strong, ends, sides, counts, numbers, scores, all: STYLE, go }: {
  out: OutData; name: string; league: string; names: string[]; by: LensId; strong: readonly Strength[]; counts: ReadonlyMap<string, number>;
  /** Both sides of every club's matches; null in a copy of the season without them. */
  ends: readonly Ends[] | null;
  /** Who scored for whom: undefined until it is here, and null in a copy without it. */
  sides: Sides | null | undefined;
  /** The numbers on show, the seven scores, and the numbers clubs are matched on. */
  numbers: StyleMeasure[]; scores: StyleMeasure[]; all: StyleMeasure[]; go: Ways;
}) {
  // a match says too little about finishing, so there the page reads by the overall score
  const lens = by === 'fin' ? 'all' : by;
  const what = lens === 'all' ? 'overall' : lensOf(lens).name.toLowerCase();
  const [order, setOrder] = useState<'date' | 'opponent'>('date');
  const [who, setWho] = useState<'ten' | 'all'>('ten');
  const [rows, setRows] = useState<'numbers' | 'scores'>('numbers');
  const [look, setLook] = useState<'shots' | 'heat'>('shots');
  const seat = useSeat();
  /** The overall score, opened into its players. */
  const [behind, setBehind] = useState(false);
  const [laid, setLaid] = useState<'heat' | 'dots'>('heat');
  const ink = useStrip();
  /** The match the pitch shows; none is the whole season. */
  const [day, setMatch] = useState<string | null>(null);
  const [games, setGames] = useState<Map<number, Game[]> | 'bad' | null>(null);
  const [few, setFew] = useState<Few | null>(null);
  useEffect(() => { let on = true; loadGames().then((g) => on && startTransition(() => setGames(g)), () => on && setGames('bad')); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; loadFew(out).then((d) => on && setFew(d), () => undefined); return () => { on = false; }; }, [out]);

  const board = useMemo(() => rankOut(out, { role: ALL, by: lens, leagues: [], mins: 0 }), [out, lens]);
  const overall = useMemo(() => (lens === 'all' ? board : rankOut(out, { role: ALL, by: 'all', leagues: [], mins: 0 })), [out, board, lens]);
  const best = useMemo(() => theBest(overall, 25), [overall]);
  const clubs = useMemo(() => withFinishing(clubsOf(overall, new Set(best.map((r) => r.key)), enoughFor(true)), ends, sides), [overall, best, ends, sides]);
  const mine = clubs.filter((c) => c.league === league);
  const club = mine.find((c) => c.name === name)!;
  const team = useMemo(() => board.filter((r) => r.squad === name && r.league === league), [board, name, league]);
  const squad = useMemo(() => [...out.rows, ...(few?.rows ?? [])].filter((o) => o.squad === name && o.league === league), [out, few, name, league]);
  const had = useMemo(() => (few ? fromOut([...out.rows, ...few.rows]) : null), [out, few]);
  const nameOf = (pid: number) => (out.byPid.get(pid) ?? few?.byPid.get(pid))?.name ?? '';

  // every club's season, for what a match is usually worth, and then this one's
  const season = useMemo((): { list: Match[]; r2: number } | null => {
    if (!games || games === 'bad') return null;
    const met = new Map<string, Map<string, number>>();
    for (const s of strong) met.set(s.league, (met.get(s.league) ?? new Map()).set(s.name, s.v));
    const pids = new Map<string, number[]>();
    for (const o of out.rows) if (!movedClub(o.squad)) { const k = `${o.league}|${o.squad}`; pids.set(k, [...(pids.get(k) ?? []), o.pid]); }
    const seasons = new Map([...pids].map(([k, ids]) => [k, { games: formOf(ids, games, lens, dateOf), strong: met.get(k.split('|')[0]) ?? new Map<string, number>() }]));
    const e = effectOf([...seasons.values()]);
    return { list: matchesOf(seasons.get(`${league}|${name}`) ?? { games: [], strong: new Map() }, e), r2: e.r2 };
  }, [games, out, strong, lens, league, name]);
  const matches = season?.list ?? null;

  const [shots, setShots] = useState<{ of: string; list: Shot[]; who: Map<Shot, string>; lost: boolean } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!few) return;
    let on = true;
    const had = squad.filter((o) => o.c.sh > 0);
    Promise.allSettled(had.map((o) => loadShots(o))).then((got) => {
      if (!on) return;
      const by = new Map<Shot, string>();
      got.forEach((g, i) => { if (g.status === 'fulfilled') for (const s of g.value ?? []) by.set(s, had[i].name); });
      startTransition(() => setShots({ of: name, list: [...by.keys()].sort(byDate), who: by, lost: got.some((g) => g.status === 'rejected') }));
    });
    return () => { on = false; };
  }, [squad, few, name, turn]);
  const taken = shots?.of === name ? shots : null;

  const vectors = useMemo(() => vectorsOf(clubs, STYLE), [clubs, STYLE]);
  const near = useMemo(() => alikeTo(vectors, `${league}|${name}`), [vectors, league, name]);
  const strength = strong.filter((s) => s.league === league);
  const v = strength.find((s) => s.name === name)?.v ?? NaN;
  const place = club ? placeIn(mine, club, (c) => c.all) : 0;
  // from the shots themselves, so every figure here agrees with the map and the line beside it
  const goals = taken?.list.filter((s) => s.outcome === 'goal').length ?? 0;
  const xg = taken?.list.reduce((t, s) => t + num(Number(s.xG)), 0) ?? 0;
  const placed = mine.filter((c) => !c.thin).length;
  const lines = (ms: StyleMeasure[]): Line[] => ms.map((m) => ({ id: m.id, label: m.label, f: m.f, get: (c) => clubFigure(c, m), unplaced: UNSTEADY.includes(m.id) ? 'changes too much to place' : undefined }));
  // what it is most and least of in its league, for the line under its name
  const known = club && !club.thin ? lines(STYLE).map((l) => { const n = placeIn(mine, club, l.get); return { l, n, end: Math.min(n - 1, placed - n), hi: n <= placed / 2 }; })
    .filter((x) => x.n && x.end === 0).slice(0, 3).map((x) => `${(STYLE.find((m) => m.id === x.l.id)?.ends ?? ['most', 'fewest'])[x.hi ? 0 : 1]} ${low(x.l.label)}`) : [];
  const ten = [...team].sort((a, b) => b.o!.c.min - a.o!.c.min).slice(0, 10);
  const mv = vectors.get(`${league}|${name}`);

  const peers = useMemo(() => ends?.filter((e) => e.league === league) ?? [], [ends, league]);
  const me = peers.find((e) => e.name === name) ?? null;
  // the whole club's goals and chances. The shots drawn are its own players', so those of anyone who has changed clubs are missing there
  const whole = useMemo(() => (me && sides ? finishingOf(me, sides) : null), [me, sides]);
  const gone = useMemo(() => [...out.rows, ...(few?.rows ?? [])].filter((o) => o.league === league && movedClub(o.squad) && o.squad.split(',').includes(name) && o.c.sh > 0).map((o) => o.name), [out, few, league, name]);
  // where they stood: over the season, or in the one match chosen
  const met = day ? matches?.find((m) => m.day === day) ?? null : null;
  const stood = useMemo((): Stood[] => {
    if (!met || !games || games === 'bad') return (who === 'ten' ? ten : team).map((r) => ({ key: r.key, pid: r.o!.pid, name: r.name, at: [r.o!.c.ax, r.o!.c.ay], mins: r.o!.c.min, gold: goldOf(r.pct), say: `${r.name}, ${placeOf(r)}, ${Math.round(r.o!.c.min)} minutes` }));
    return team.flatMap((r) => {
      const g = games.get(r.o!.pid)?.find((x) => x.day === met.day && x.opp === met.opp);
      return g && g.x !== null && g.y !== null ? [{ key: r.key, pid: r.o!.pid, name: r.name, at: [g.x, g.y] as const, mins: g.mins, gold: goldOf(10 * (g.s[lens] ?? 0)), say: `${r.name}, scored ${(g.s[lens] ?? NaN).toFixed(1)} in ${g.mins} minutes` }] : [];
    });
  }, [met, games, who, team, lens]); // eslint-disable-line react-hooks/exhaustive-deps
  const minutes = stood.reduce((t, s) => t + s.mins, 0);
  const mean = minutes ? stood.reduce((t, s) => t + s.at[0] * s.mins, 0) / minutes : NaN;
  const gameOf = (pid: number) => (met && games && games !== 'bad' ? games.get(pid)?.find((x) => x.day === met.day && x.opp === met.opp) ?? null : null);
  const wereAt = useCallback((pid: number) => (games && games !== 'bad' ? (games.get(pid) ?? []).flatMap((g) => (g.x === null || g.y === null ? [] : [[g.x, g.y, g.mins] as const])) : []), [games]);
  const thatDay = met ? team.flatMap((r) => { const g = gameOf(r.o!.pid); return g ? [{ r, g }] : []; }).sort((a, b) => (b.g.s[lens] ?? 0) - (a.g.s[lens] ?? 0)) : [];
  const toPitch = (d: string) => {
    setMatch(d);
    document.getElementById('lx-c-team')?.scrollIntoView({ block: 'start', behavior: readTier() === 'full' ? 'smooth' : 'auto' });
  };
  const step = (by: number) => {
    const i = matches?.findIndex((m) => m.day === day) ?? -1;
    const to = i < 0 ? (by < 0 ? matches!.length - 1 : 0) : i + by;
    setMatch(matches![to]?.day ?? null);
  };
  const both = (key: string) => {
    const c = inCommon(mv!, vectors.get(key)!);
    const say = (high: boolean) => c.filter((x) => x.high === high).map((x) => low(STYLE[x.i].label));
    return [say(true).length ? `both high for ${listed(say(true))}` : '', say(false).length ? `both low for ${listed(say(false))}` : ''].filter(Boolean).join('; ') || 'alike in being near the middle';
  };
  const gap = goals - xg;
  const table = useMemo(() => (ends ? tableOf(ends.filter((e) => e.league === league)) : null), [ends, league]);
  const stands = standingOf(table, name);
  const opens = club !== undefined && cards('club-overall');
  return (
    <>
      <Head name={name} league={league} names={names} table={table} go={go}
        say={<>{club ? club.rows.length : 0} ranked players.{known.length > 0 && <> In {theLeague(league)} it has {listed(known.map((k) => `the ${k}`))}.</>} This page counts every position, whatever is chosen above.</>}
        strip={[
          ...(stands ? [{ l: 'In the table', v: <span className="lx-place">{ord(stands.n)}<Pips form={stands.form} /></span>, sub: <>{stands.pts} points from {stands.p} matches <button type="button" className="link" onClick={go.table}>See the table</button></> }] : []),
          { l: 'Overall', v: n1(club?.all ?? NaN), sub: <>{place ? `${ord(place)} of ${placed} in the league` : 'too few players to place'}{opens && <> <button type="button" className="link" aria-expanded={behind} aria-controls="lx-behind" onClick={() => setBehind(!behind)}>{behind ? 'Hide its players' : 'See its players'}</button></>}</> },
          { l: 'Chances for, less against', v: signed2(v), sub: Number.isFinite(v) ? `xG a game, ${ord(strength.filter((s) => s.v > v).length + 1)} of ${strength.length}` : 'not known' },
          { l: `Of the best ${best.length}`, v: String(club?.best ?? 0), sub: `an even share is ${(evenShare(best.length, counts).get(league)! / counts.get(league)!).toFixed(1)}` },
          whole ? { l: 'Goals', v: String(whole.g), sub: `from chances worth ${whole.x.toFixed(1)}` }
            : { l: 'Goals', v: taken && sides !== undefined ? String(goals) : '…', sub: taken && sides !== undefined ? `from chances worth ${xg.toFixed(1)}` : 'adding them up' },
        ]}
        under={opens && (
          <Roll id="lx-behind" open={behind} label={`What ${name}’s overall score is made of`}>
            {() => <Behind club={club} clubs={mine} roles={out.roles} onOpen={go.onOpen} tip={(r, says) => <PlayerCard r={r} board={overall} many={roleOf(out, r.o!.role).many} by="all" says={says} />} />}
          </Roll>
        )} />
      <div className="lx-stack">
        <ChartPlate id="lx-c-season" wide title={<>Match by <em>match</em></>} minH={420}
          guide={`Its ${lens === 'all' ? 'match score' : `${what} score`} each time, beside what it usually gets against that opponent, there. 5 is an ordinary match. Press one to see the team that day on the pitch below.`}
          tools={<Segmented label="Order" value={order} onChange={setOrder} options={[{ value: 'date', label: 'In order' }, { value: 'opponent', label: 'Strongest opponent first' }]} />}
          note={`The usual is worked out over every club in the five leagues: how much a stronger opponent takes off, and what being at home adds. An opponent’s strength is its chances for, less those against.${season ? ` The two explain ${Math.round(100 * season.r2)}% of clubs’ ups and downs, so most of a match is still its own.` : ''}`}>
          {(w) => (games === 'bad' ? <p className="hint">The matches could not be loaded. Reload the page to try again.</p> : !matches ? <p className="hint">Loading the matches…</p>
            : matches.length < 2 ? <p className="hint">Too few matches on record yet.</p> : <Matches key={name} w={w} matches={matches} order={order} shots={taken?.list ?? null} of={strength.length} name={name} onDay={toPitch} />)}
        </ChartPlate>

        {me && (
          <ChartPlate id="lx-c-ends" wide title={<>At both <em>ends</em></>} minH={470}
            guide="What its attack makes and what its defence gives away, apart. A dot is a club of its league: press one to open it. A bar is a match: press one to see the team that day."
            note="Counted in expected goals, penalties included. Own goals are in the scores of the matches but not in the chances. What a shot is worth changes too much from match to match to place clubs by.">
            {() => (
              <>
                <p className="lx-read">It makes <b className="num">{me.f.toFixed(2)}</b> expected goals a match, {nth(placeBy(peers, me, (e) => e.f), 'most')} in {theLeague(league)}, and gives up <b className="num">{me.a.toFixed(2)}</b>, {nth(placeBy(peers, me, (e) => e.a, true), 'fewest')}.</p>
                <div className="lx-side even">
                  <Measure>{(w) => <Corners w={w} all={peers} me={me} openClub={(c) => go.openClub(league, c)} />}</Measure>
                  <div><Measure>{(w) => <Mirror key={name} w={w} me={me} onDay={(d) => matches?.some((m) => m.day === d) && toPitch(d)} />}</Measure><EndsTable all={peers} me={me} /></div>
                </div>
              </>
            )}
          </ChartPlate>
        )}

        <ChartPlate id="lx-c-team" wide title={<>The team on a <em>pitch</em></>} minH={480}
          guide={met ? `Where each of them played that day. The bigger the coin, the more minutes; the more gold, the better their ${what === 'overall' ? 'match' : what} score.`
            : `Each player at their average place. The bigger the coin, the more minutes; the more gold, the higher they stand by ${what} score in their position across the five leagues.`}
          tools={(
            <>
              {matches && matches.length > 1 && (
                <div className="lx-when" role="group" aria-label="Which match">
                  <button type="button" className="step" aria-label="The match before" disabled={matches[0].day === day} onClick={() => step(-1)}>‹</button>
                  <select className="input" aria-label="Season or match" value={day ?? ''} onChange={(e) => setMatch(e.target.value || null)}>
                    <option value="">The season so far</option>
                    {[...matches].reverse().map((m) => <option key={m.day} value={m.day}>{dayOf({ day: m.day } as Game)}, {m.home ? 'home to' : 'away to'} {m.opp}</option>)}
                  </select>
                  <button type="button" className="step" aria-label="The match after" disabled={!day} onClick={() => step(1)}>›</button>
                </div>
              )}
              {!met && <Segmented label="Players" value={who} onChange={setWho} options={[{ value: 'ten', label: 'Ten most used' }, { value: 'all', label: `All ${team.length} ranked` }]} />}
              <SeatSwitch />
            </>
          )}
          note={`${met ? 'Only its ranked players are drawn, and only those on for 20 minutes or more.' : 'These are averages of a season, not a formation: the line-ups are not in this data.'} Players on top of each other are moved apart, but never more than three and a half metres. Goalkeepers are not scored here, so none is drawn.${laid === 'heat' ? ' The heatmap is made from one average place a match, counted by minutes, not from every touch.' : ''}`}>
          {() => (
            <div className="lx-side">
              <div>
                <div className="lx-laid"><span>Point at a player for their season’s</span>
                  <Segmented label="Shown for the player pointed at" value={laid} onChange={setLaid} options={[{ value: 'heat', label: 'Heatmap' }, { value: 'dots', label: 'Matches' }]} />
                  <p className="chart-key">{laid === 'heat' ? <span>Less often<i className="lx-k heat" style={{ background: gradient(ink) }} />Most often</span> : <span><i className="lx-k were" />One match: their average place that day</span>}</p></div>
                <Measure>{(w) => (
                  <Team w={w} rows={stood} full={met ? 90 : Math.max(...team.map((r) => r.o!.c.min))} seat={seat} trail={wereAt} laid={laid} ink={ink} mean={mean} onOpen={go.onOpen} name={name} tip={(s) => {
                    const r = team.find((x) => x.key === s.key)!;
                    const g = gameOf(s.pid);
                    return g && met ? <DayCard r={r} g={g} by={lens} when={`${met.home ? 'Home to' : 'Away to'} ${met.opp}`} />
                      : cards('club-players') ? <PlayerCard r={r} board={board} many={roleOf(out, r.o!.role).many} by={lens} />
                      : <DepthCard className="lx-card" sheets={1}><div className="sp-z" style={z(10)}><p className="tip-name">{r.name}</p><p className="tip-nums num">{ord(r.rank)} of {r.of} {roleOf(out, r.o!.role).many} · {say(r)}</p></div></DepthCard>;
                  }} />
                )}</Measure>
                <p className="chart-key"><span><i className="lx-c big" /><i className="lx-c" />{met ? 'Minutes on the pitch' : 'Minutes this season'}</span><span><i className="lx-c big none" /><i className="lx-c big" />Ordinary, to the best</span><span><i className="lx-k bar dash" />How far up the team stood</span></p>
              </div>
              {met ? <div><h4 className="kicker">{dayOf({ day: met.day } as Game)}, {met.home ? 'home to' : 'away to'} {met.opp}</h4>
                <Players rows={thatDay.map(({ r, g }) => ({ key: r.key, name: r.name, note: `${g.mins}′`, v: (g.s[lens] ?? NaN).toFixed(1), top: (g.s[lens] ?? 0) >= 9 }))} onOpen={go.onOpen} /></div>
                : <div><h4 className="kicker">Its players, by {what} score</h4><Players rows={ranked(team)} onOpen={go.onOpen} /></div>}
            </div>
          )}
        </ChartPlate>

        {club && (
          <ChartPlate id="lx-c-style" wide title={<>How it <em>plays</em></>} minH={480} guide={`A tick is a club of ${theLeague(league)}, the gold dot is ${name}. Press a tick to open that club.`}
            tools={<Segmented label="Rows" value={rows} options={[{ value: 'numbers', label: 'The numbers' }, { value: 'scores', label: 'The seven scores' }]} onChange={setRows} />}
            note={`Its players’ figures for a full game, weighted by their minutes.${rows === 'scores' ? ' Finishing is the club’s own: its goals against what its chances were worth.' : ''} The clubs most like it, in all five leagues, are found on the twelve numbers shown under Overall and how far up the pitch it plays: alike is about style, not about being as good.`}>
            {() => (
              <div className="lx-side">
                <Lines club={club} clubs={mine} lines={lines(rows === 'scores' ? scores : numbers)} openClub={go.openClub} />
                <div>
                  <h4 className="kicker">Plays most like it</h4>
                  {near.length ? (
                    <>
                      <ol className="lx-near">
                        {near.slice(0, 5).map((x) => {
                          const [lg, c] = x.key.split('|');
                          return (
                            <li key={x.key}><button type="button" className="link lx-name" onClick={() => go.openClub(lg, c)}>{c}</button> <small>{lg}</small>
                              <span className="how">{x.closer < 0.02 ? 'Very close' : x.closer < 0.1 ? 'Close' : 'Not close'}: {both(x.key)}.</span></li>
                          );
                        })}
                      </ol>
                      <p className="hint">{near[0].closer >= 0.1 && 'Nobody really plays like it: these are only the nearest. '}Least like it: {near[near.length - 1].key.split('|')[1]}.</p>
                    </>
                  ) : <p className="hint">Too few ranked players here to say how it plays.</p>}
                </div>
              </div>
            )}
          </ChartPlate>
        )}

        {had && <LeanPlate had={had} club={name} league={league} onOpen={go.onOpen} />}

        <ChartPlate id="lx-c-shots" wide title={<>Its <em>shots</em></>} minH={520}
          guide="Every shot its players have had, and how their goals have kept up with their chances."
          tools={<Segmented label="Drawn as" value={look} onChange={setLook} options={[{ value: 'shots', label: 'Shots' }, { value: 'heat', label: 'Heatmap' }]} />}
          note={`Own goals are not in the shots, so they are not here.${me ? ' What it gives up is under “At both ends”, as totals: where those shots came from is not drawn.' : ' The shots it gives up are not here either: this copy of the season does not have them.'}`}>
          {() => (!taken ? <p className="hint">Loading the shots…</p> : !taken.list.length ? <p className="hint">No shots on record.</p> : (
            <>
              {taken.lost && <p className="hint">Some players’ shots did not load. <button type="button" className="link" onClick={() => setTurn((t) => t + 1)}>Try again</button></p>}
              <div className="lx-side even">
                <div>{look === 'heat' ? <ChanceMap key={name} shots={taken.list} /> : <Measure>{(w) => <ShotMap key={name} shots={taken.list} width={w} />}</Measure>}<Whose who={taken.who} /></div>
                <div>
                  <p className="lx-read"><b className="num">{goals}</b> goals from chances worth <b className="num">{xg.toFixed(1)}</b>: {against(gap)}.</p>
                  {whole && gone.length > 0 && (whole.g !== goals || Math.abs(whole.x - xg) >= 0.1) && <p className="hint">The shots of {listed(gone)} are not drawn, because they changed clubs this season. With them it is {whole.g} goals from chances worth {whole.x.toFixed(1)}.</p>}
                  <Measure>{(w) => <Cumulative w={w} ordered={taken.list} upto={null} />}</Measure>
                  {Math.abs(gap) >= 1 && <p className="hint">Read the gap as luck more than skill. When this was tried on every club in December 2026, those above their chances in half of their matches were no likelier than the others to be above them in the rest, so gaps like this tend to close.</p>}
                </div>
              </div>
            </>
          ))}
        </ChartPlate>

        {few && (
          <ChartPlate id="lx-c-goals" wide title={<>Its goals, <em>played back</em></>} minH={520} guide="Choose a goal and play the move that made it, touch by touch."
            note="A penalty, or a goal whose move is not in today’s copy, is drawn from the shot alone.">
            {() => <ClubGoals key={name} club={name} squad={squad} nameOf={nameOf} />}
          </ChartPlate>
        )}

        <section className="lx-limits" aria-labelledby="lx-limits-h">
          <h3 id="lx-limits-h" className="kicker">What this cannot tell you</h3>
          <ul>
            <li>{me ? 'Formations: the line-ups are not in this data, only where each player was on average.' : 'Results, points or formations: neither the scores of matches nor the line-ups are in this data.'}</li>
            <li>Whether it is better with or without a player. It was tried, and the differences were hardly more than chance makes.</li>
            <li>Who passes to whom: only the moves that ended in a goal are kept, too few to draw a club’s passing from.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
/** Whose the shot pointed at was: the map's own note says everything else. */
function Whose({ who }: { who: ReadonlyMap<Shot, string> }) {
  const s = useHotShot();
  return <p className="hint lx-whose" aria-live="polite">{s && who.get(s) ? <>Taken by <b>{who.get(s)}</b></> : 'Point at a shot to see whose it was.'}</p>;
}

// ── every other season: finishing alone ─────────────────────────────────

export function ClubShort({ name, league, names, clubs, lines, pool, nBest, population, unit, go }: {
  name: string; league: string; names: string[]; clubs: readonly Club[]; lines: readonly Line[]; pool: readonly PlayerRow[] | null; nBest: number; population: string; unit: string; go: Ways;
}) {
  const club = clubs.find((c) => c.name === name);
  const placed = clubs.filter((c) => !c.thin).length;
  const place = club ? placeIn(clubs, club, (c) => c.all) : 0;
  const had = useMemo(() => (pool ? fromPool(pool) : null), [pool]);
  const mine = pool?.filter((r) => r.Squad === name && r.League === league) ?? [];
  const [g, x] = [mine.reduce((t, r) => t + num(r.Gls), 0), mine.reduce((t, r) => t + num(r.xG), 0)];
  return (
    <>
      <Head name={name} league={league} names={names} go={go} say={`This season has finishing only, so a club’s page is shorter than one of 2026/27’s. It has no match results, so no table either: choosing another ${unit} opens the club whose players have the best finishing scores.`}
        strip={[
          { l: 'Finishing', v: club ? club.all.toFixed(2) : '—', sub: place ? `${ord(place)} of ${placed} in the ${unit}` : 'too few players to place' },
          { l: `Of the best ${nBest}`, v: String(club?.best ?? 0), sub: `${club?.rows.length ?? 0} of its players are on the list` },
          ...(mine.length ? [{ l: 'Goals', v: String(g), sub: `from chances worth ${x.toFixed(1)}` }] : []),
        ]} />
      <div className="lx-stack">
        {club ? (
          <ChartPlate id="lx-c-style" wide title={<>Its <em>finishers</em></>} minH={240} guide={`A tick is a club of ${theLeague(league)}, the gold dot is ${name}. Only the players on this list count (${population.toLowerCase()}).`}>
            {() => (
              <div className="lx-side">
                <Lines club={club} clubs={clubs} lines={lines} openClub={go.openClub} />
                <div><h4 className="kicker">Its players here</h4><Players rows={ranked(club.rows)} onOpen={go.onOpen} /></div>
              </div>
            )}
          </ChartPlate>
        ) : <p className="empty">None of its players is on these filters. Lower the minutes or the shots to see them.</p>}
        {had && <LeanPlate had={had} club={name} league={league} onOpen={go.onOpen} />}
      </div>
    </>
  );
}
