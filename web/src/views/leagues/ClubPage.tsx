/**
 * One club (2026-12-22), opened by its name anywhere on the Leagues page and
 * kept in the address (club=). This season it is the whole team, every
 * position, whatever the filters above say: its matches, its players on a
 * pitch, how it plays and who plays like it, who it leans on, and its shots
 * and goals. A season with finishing alone gets the parts that can carry it.
 */
import { startTransition, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { PlayerRow } from '../../engine/fes.ts';
import type { Shot } from '../../data.ts';
import type { Ranked } from '../../model.ts';
import { keyOf, placeOf, theLeague } from '../../model.ts';
import type { Few, Game, LensId, OutData, OutRow } from '../../out.ts';
import { ALL, dateOf, lensOf, loadFew, loadGames, loadShots, rankOut } from '../../out.ts';
import { ord, say, Segmented } from '../../ui/primitives.tsx';
import { ChanceMap } from '../../ui/ChanceMap.tsx';
import { byDate, ShotMap } from '../../ui/ShotMap.tsx';
import { ChartPlate, Measure } from '../../charts/kit.tsx';
import { useHotShot } from '../../charts/link.ts';
import { MiniStrip } from '../../charts/MiniStrip.tsx';
import { Cumulative } from '../../charts/ShotCharts.tsx';
import type { Match } from './club.ts';
import { alikeTo, effectOf, inCommon, leanOf, matchesOf, UNSTEADY, vectorsOf } from './club.ts';
import { ClubGoals } from './ClubGoals.tsx';
import { signed2 } from './Even.tsx';
import type { Club, Strength, StyleMeasure } from './figures.ts';
import { at, byMinutes, clubsOf, enoughFor, evenShare, formOf, movedClub, placeIn, theBest } from './figures.ts';
import type { LeanRow } from './Leans.tsx';
import { Leans } from './Leans.tsx';
import { Matches } from './Matches.tsx';
import { Team } from './Team.tsx';

const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const num = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? v : 0);
/** Mid-sentence, but xA stays xA. */
const low = (s: string) => (/^x[A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const listed = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');

export interface Ways { onOpen: (key: string) => void; openClub: (lg: string, club: string) => void; onClub: (c: string) => void; back: () => void }

/** The name, what it is among its league's, and the ways on from it. */
function Head({ name, league, names, say: line, strip, go }: { name: string; league: string; names: string[]; say: ReactNode; strip: { l: string; v: ReactNode; sub: string }[]; go: Ways }) {
  return (
    <>
      <section className="lx-head" aria-labelledby="lx-title">
        <div>
          <p className="lx-crumb"><button type="button" className="link" onClick={go.back}>{league}</button> <span aria-hidden="true">/</span></p>
          <h2 id="lx-title">{name}</h2>
          <p>{line}</p>
        </div>
        <div className="lx-acts">
          <label className="lx-vs"><span className="f-label">Club</span>
            <select className="input" value={name} onChange={(e) => go.openClub(league, e.target.value)}>{names.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <button type="button" className="pill" onClick={() => go.onClub(name)}>Open on the board</button>
        </div>
      </section>
      <dl className="strip lx-strip">{strip.map((s) => <div key={s.l}><dt className="kicker">{s.l}</dt><dd className="num">{s.v}<span className="dsub">{s.sub}</span></dd></div>)}</dl>
    </>
  );
}

/** Its players, best first; the one pointed at here is the one lit on the pitch. */
function Players({ rows, hot, setHot, onOpen }: { rows: readonly Ranked[]; hot?: string | null; setHot?: (k: string | null) => void; onOpen: (k: string) => void }) {
  return (
    <ol className="lx-players">
      {rows.map((r) => (
        <li key={r.key}><button type="button" onClick={() => onOpen(r.key)} className={`${r.rank <= 10 ? 'top10' : ''}${hot === r.key ? ' hot' : ''}`.trim() || undefined}
          onPointerEnter={() => setHot?.(r.key)} onPointerLeave={() => setHot?.(null)} onFocus={() => setHot?.(r.key)} onBlur={() => setHot?.(null)}>
          <span className="name">{r.name}</span><span className="num pl">#{placeOf(r)}</span><b className="num">{say(r)}</b>
        </button></li>
      ))}
    </ol>
  );
}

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

export function ClubPage({ out, name, league, names, by, strong, counts, numbers, scores, all: STYLE, go }: {
  out: OutData; name: string; league: string; names: string[]; by: LensId; strong: readonly Strength[]; counts: ReadonlyMap<string, number>;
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
  const [hot, setHot] = useState<string | null>(null);
  const [games, setGames] = useState<Map<number, Game[]> | 'bad' | null>(null);
  const [few, setFew] = useState<Few | null>(null);
  useEffect(() => { let on = true; loadGames().then((g) => on && startTransition(() => setGames(g)), () => on && setGames('bad')); return () => { on = false; }; }, []);
  useEffect(() => { let on = true; loadFew(out).then((d) => on && setFew(d), () => undefined); return () => { on = false; }; }, [out]);

  const board = useMemo(() => rankOut(out, { role: ALL, by: lens, leagues: [], mins: 0 }), [out, lens]);
  const overall = useMemo(() => (lens === 'all' ? board : rankOut(out, { role: ALL, by: 'all', leagues: [], mins: 0 })), [out, board, lens]);
  const best = useMemo(() => theBest(overall, 25), [overall]);
  const clubs = useMemo(() => clubsOf(overall, new Set(best.map((r) => r.key)), enoughFor(true)), [overall, best]);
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
  const lines = (ms: StyleMeasure[]): Line[] => ms.map((m) => ({ id: m.id, label: m.label, f: m.f, get: (c) => byMinutes(c.rows.map((r) => r.o!), m.get), unplaced: UNSTEADY.includes(m.id) ? 'changes too much to place' : undefined }));
  // what it is most and least of in its league, for the line under its name
  const known = club && !club.thin ? lines(STYLE).map((l) => { const n = placeIn(mine, club, l.get); return { l, n, end: Math.min(n - 1, placed - n), hi: n <= placed / 2 }; })
    .filter((x) => x.n && x.end === 0).slice(0, 3).map((x) => `${(STYLE.find((m) => m.id === x.l.id)?.ends ?? ['most', 'fewest'])[x.hi ? 0 : 1]} ${low(x.l.label)}`) : [];
  const ten = [...team].sort((a, b) => b.o!.c.min - a.o!.c.min).slice(0, 10);
  const mv = vectors.get(`${league}|${name}`);
  const both = (key: string) => {
    const c = inCommon(mv!, vectors.get(key)!);
    const say = (high: boolean) => c.filter((x) => x.high === high).map((x) => low(STYLE[x.i].label));
    return [say(true).length ? `both high for ${listed(say(true))}` : '', say(false).length ? `both low for ${listed(say(false))}` : ''].filter(Boolean).join('; ') || 'alike in being near the middle';
  };
  const gap = goals - xg;
  return (
    <>
      <Head name={name} league={league} names={names} go={go}
        say={<>{club ? club.rows.length : 0} ranked players.{known.length > 0 && <> In {theLeague(league)} it has {listed(known.map((k) => `the ${k}`))}.</>} This page counts every position, whatever is chosen above.</>}
        strip={[
          { l: 'Overall', v: n1(club?.all ?? NaN), sub: place ? `${ord(place)} of ${placed} in the league` : 'too few players to place' },
          { l: 'Chances for, less against', v: signed2(v), sub: Number.isFinite(v) ? `xG a game, ${ord(strength.filter((s) => s.v > v).length + 1)} of ${strength.length}` : 'not known' },
          { l: `Of the best ${best.length}`, v: String(club?.best ?? 0), sub: `an even share is ${(evenShare(best.length, counts).get(league)! / counts.get(league)!).toFixed(1)}` },
          { l: 'Goals', v: taken ? String(goals) : '…', sub: taken ? `from chances worth ${xg.toFixed(1)}` : 'adding them up' },
        ]} />
      <div className="lx-stack">
        <ChartPlate id="lx-c-season" wide title={<>Match by <em>match</em></>} minH={420}
          guide={`Its ${lens === 'all' ? 'match score' : `${what} score`} each time, beside what it usually gets against that opponent, there. 5 is an ordinary match.`}
          tools={<Segmented label="Order" value={order} onChange={setOrder} options={[{ value: 'date', label: 'In order' }, { value: 'opponent', label: 'Strongest opponent first' }]} />}
          note={`The usual is worked out over every club in the five leagues: how much a stronger opponent takes off, and what being at home adds. An opponent’s strength is its chances for, less those against.${season ? ` The two explain ${Math.round(100 * season.r2)}% of clubs’ ups and downs, so most of a match is still its own.` : ''}`}>
          {(w) => (games === 'bad' ? <p className="hint">The matches could not be loaded. Reload the page to try again.</p> : !matches ? <p className="hint">Loading the matches…</p>
            : matches.length < 2 ? <p className="hint">Too few matches on record yet.</p> : <Matches key={name} w={w} matches={matches} order={order} shots={taken?.list ?? null} of={strength.length} name={name} />)}
        </ChartPlate>

        <ChartPlate id="lx-c-team" wide title={<>The team on a <em>pitch</em></>} minH={480}
          guide={`Each player at their average place. The bigger, the more minutes; the more gold, the higher they stand by ${what} score in their position across the five leagues.`}
          tools={<Segmented label="Players" value={who} onChange={setWho} options={[{ value: 'ten', label: 'Ten most used' }, { value: 'all', label: `All ${team.length} ranked` }]} />}
          note="These are averages of a season, not a formation: the line-ups are not in this data. Players who would cover each other are moved a little apart. Goalkeepers are not scored here, so none is drawn.">
          {() => (
            <div className="lx-side">
              <Measure>{(w) => <Team w={w} rows={who === 'ten' ? ten : team} hot={hot} setHot={setHot} onOpen={go.onOpen} name={name} />}</Measure>
              <div><h4 className="kicker">Its players, by {what} score</h4><Players rows={team} hot={hot} setHot={setHot} onOpen={go.onOpen} /></div>
            </div>
          )}
        </ChartPlate>

        {club && (
          <ChartPlate id="lx-c-style" wide title={<>How it <em>plays</em></>} minH={480} guide={`A tick is a club of ${theLeague(league)}, the gold dot is ${name}. Press a tick to open that club.`}
            tools={<Segmented label="Rows" value={rows} options={[{ value: 'numbers', label: 'The numbers' }, { value: 'scores', label: 'The seven scores' }]} onChange={setRows} />}
            note="Its players’ figures for a full game, weighted by their minutes. The clubs most like it, in all five leagues, are found on the twelve numbers shown under Overall and how far up the pitch it plays: alike is about style, not about being as good.">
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
          note="Own goals are not in the shots, so they are not here. The shots it gives up are not here either: they need a file the app does not have yet.">
          {() => (!taken ? <p className="hint">Loading the shots…</p> : !taken.list.length ? <p className="hint">No shots on record.</p> : (
            <>
              {taken.lost && <p className="hint">Some players’ shots did not load. <button type="button" className="link" onClick={() => setTurn((t) => t + 1)}>Try again</button></p>}
              <div className="lx-side even">
                <div>{look === 'heat' ? <ChanceMap key={name} shots={taken.list} /> : <Measure>{(w) => <ShotMap key={name} shots={taken.list} width={w} />}</Measure>}<Whose who={taken.who} /></div>
                <div>
                  <p className="lx-read"><b className="num">{goals}</b> goals from chances worth <b className="num">{xg.toFixed(1)}</b>: {Math.abs(gap) < 1 ? 'about what they were worth' : `${Math.abs(gap).toFixed(1)} ${gap > 0 ? 'more' : 'fewer'} than an ordinary finisher would have`}.</p>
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
            <li>Results, points or formations: neither the scores of matches nor the line-ups are in this data.</li>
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
      <Head name={name} league={league} names={names} go={go} say={`This season has finishing only, so a club’s page is shorter than one of 2026/27’s.`}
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
                <div><h4 className="kicker">Its players here</h4><Players rows={club.rows} onOpen={go.onOpen} /></div>
              </div>
            )}
          </ChartPlate>
        ) : <p className="empty">None of its players is on these filters. Lower the minutes or the shots to see them.</p>}
        {had && <LeanPlate had={had} club={name} league={league} onOpen={go.onOpen} />}
      </div>
    </>
  );
}
