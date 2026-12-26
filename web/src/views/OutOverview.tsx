/**
 * Overview (Outfield impact): FES's first screen, for every part of the
 * pitch. The board, the whole-pitch chart beside it, and under them the goals
 * a player had a part in. One selection runs through all three.
 *
 * Choosing someone opens their page (ui/OutFocus.tsx) in the board's place.
 * The board is kept behind it as it was, so the way back loses nothing; and
 * someone chosen among the goals is followed there without leaving (`listed`).
 * It starts on every position at once (2026-12-16): four boards laid into
 * one, each player scored and placed among their own.
 *
 * Depth (2026-12-22, src/spatial): whoever is pointed at, on the board or in
 * the chart, lifts in both and has a card. Pressing a row or a dot pins them
 * to the shelf, where a second can join them; pressing again opens their page,
 * which carries on from the card. The first one pinned is the one the address
 * already names (`p` with `list`), so a link brings them back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensId, OutData } from '../out.ts';
import { ALL, lensOf, roleOf } from '../out.ts';
import type { Keep } from '../charts/WholePitch.tsx';
import { kept, PitchSays, WholePitch } from '../charts/WholePitch.tsx';
import { useWay } from '../charts/pitch-way.ts';
import { GoalMoves } from '../charts/GoalMoves.tsx';
import { ChartPlate, Measure } from '../charts/kit.tsx';
import { SpotContext } from '../charts/link.ts';
import { NEED } from '../find.ts';
import { FewBoard } from '../ui/FewBoard.tsx';
import { OutBoard } from '../ui/OutBoard.tsx';
import { cardOf } from '../ui/preview/view.ts';
import { hush, peek } from '../ui/preview/peek.ts';
import { Peek } from '../ui/preview/Peek.tsx';
import { Shelf } from '../ui/preview/Shelf.tsx';
import { say, useNarrow } from '../ui/primitives.tsx';
import { pickUp } from '../spatial/core/carry.ts';
import { readTier, useTier } from '../theme/quality.ts';

/** Good without the ball and with it: the lower of the two ends. */
const ends = (r: Ranked) => {
  const m = (ix: number[]) => {
    const v = ix.map((i) => r.o!.s[i]).filter((x): x is number => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  };
  return Math.min(m([0, 1]), m([2, 3, 4]));
};

/** The card, the row, or whatever else is showing a player, and the parts of it that travel. */
function partsOf(key: string) {
  const k = CSS.escape(key);
  const card = cardOf(key);
  if (card) return card;
  const row = [...document.querySelectorAll<HTMLElement>(`.ov-board [data-k="${k}"]`)].find((el) => el.offsetParent);
  return row ? { card: row, name: row.querySelector('.name') } : null;
}

export function OutOverview({ out, board, few, retry, goals, role, by, setBy, selected, onOpen, onFollow, onClear, onCompare, onPick, onProfile, search, spot, elsewhere, word, population, page }: {
  out: OutData; board: readonly Ranked[];
  /** Those under 450 minutes, where the filter asks for them; null where it does not. */
  few: readonly Ranked[] | 'loading' | 'failed' | null; retry: () => void;
  /** The position's players for the goals, whatever score the board is ranked by. */
  goals: readonly Ranked[]; role: number; by: LensId; setBy: (l: LensId) => void;
  selected: string | null;
  /** Open someone's page; `list` is everyone on the list they were pressed in, in its order. */
  onOpen: (key: string, list?: string[]) => void;
  /** Choose someone and stay: they are lit on the board and in the charts. */
  onFollow: (key: string) => void; onClear: () => void;
  /** Two players side by side, on a page of their own. */
  onCompare: (a: string, b: string) => void;
  onPick: (pid: number) => void; onProfile: (pid: number) => void;
  search: string; spot: ReadonlySet<string> | null; elsewhere: { key: string; name: string; where: string; go: () => void }[]; word?: string; population: string;
  /** The page of whoever is open, in the board's place. */
  page: React.ReactNode;
}) {
  const [keep, setKeep] = useState<Keep>({});
  useEffect(() => setKeep({}), [role]);
  const keeping = Object.keys(keep).length > 0;
  const rows = useMemo(() => board.filter((r) => (!spot || spot.has(r.key)) && (!keeping || kept(r, keep))), [board, spot, keep, keeping]);
  const low = Array.isArray(few) ? few as readonly Ranked[] : null;
  const fewRows = useMemo(() => (low ? low.filter((r) => (!spot || spot.has(r.key)) && (!keeping || kept(r, keep))) : []), [low, spot, keep, keeping]);
  // what the board keeps is what every chart lights
  const lit = useMemo(() => (spot || keeping ? new Set(rows.map((r) => r.key)) : null), [rows, spot, keeping]);
  const p = selected ? board.find((r) => r.key === selected) ?? low?.find((r) => r.key === selected) ?? null : null;
  const leader = board[0];
  const both = useMemo(() => [...board].sort((a, b) => ends(b) - ends(a))[0], [board]);
  const builder = useMemo(() => [...goals].sort((a, b) => b.o!.c.gm - a.o!.c.gm)[0], [goals]);
  const L = lensOf(by);
  const every = role === ALL;
  const list = (first: readonly string[]) => [...first, ...fewRows.map((r) => r.key)];
  // ── pinned: the one the address names, and one beside them ──
  const narrow = useNarrow();
  const { way } = useWay(useTier() === 'full');
  const [second, setSecond] = useState<string | null>(null);
  const q = second && second !== selected ? board.find((r) => r.key === second) ?? low?.find((r) => r.key === second) ?? null : null;
  // a phone's list opens people outright: it has a card only for whoever was pressed in the chart
  const [docked, setDocked] = useState(false);
  // someone pressed in the chart can be hundreds of rows down: the list is not unrolled to reach them until their page has been open
  const [far, setFar] = useState<string | null>(null);
  const open = useCallback((k: string, order?: string[]) => {
    const parts = partsOf(k);
    if (parts) pickUp('player', parts);
    peek.cancel();
    setFar(null);
    onOpen(k, order);
  }, [onOpen]);
  const press = (k: string, order?: string[]) => {
    if (k === p?.key || k === q?.key) return open(k, order);
    const card = document.querySelector<HTMLElement>(`.sp-pop [data-who="${CSS.escape(k)}"]`);
    if (card) pickUp('pin', { card });
    hush(k);
    if (!order) setFar(k);
    setDocked(!order);
    // a third takes the second one's place: the first stays what everything is measured against
    if (p) setSecond(k);
    else onFollow(k);
  };
  const letGo = (k: string) => {
    if (k === q?.key) return setSecond(null);
    if (!q) return onClear();
    setSecond(null);
    onFollow(q.key);
  };
  const undo = useRef<() => boolean>(() => false);
  undo.current = () => {
    if (page || !p) return false;
    letGo(q?.key ?? p.key);
    return true;
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"]') || (document.activeElement as HTMLElement | null)?.closest('input, textarea, select, [role="combobox"]')) return;
      // one step back at a time: the card, then the last one pinned
      if (peek.open()) peek.cancel();
      else if (!undo.current()) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const manyOf = (r: Ranked) => roleOf(out, r.o!.role).many;
  const shelf = p && !page && (!narrow || docked) && <Shelf a={p} b={q} manyOf={manyOf} by={by} docked={narrow} onOpen={(k) => open(k)} onDrop={letGo} onCompare={() => q && onCompare(p.key, q.key)} />;
  // a link straight to someone's page never draws the board until it is asked for
  const drawn = useRef(false);
  if (!page) drawn.current = true;
  const toGoals = (k: string) => {
    onFollow(k);
    document.getElementById('goals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <SpotContext.Provider value={page ? null : lit}>
      {page}
      {drawn.current && <div className="overview out" hidden={!!page}>
        <dl className="strip" aria-label="This view at a glance">
          <div><dt className="kicker">{every ? 'Players' : roleOf(out, role).name}</dt><dd className="num">{board.length.toLocaleString('en-GB')}</dd></div>
          {leader && (
            <div className="wide"><dt className="kicker">{L.id !== 'all' ? `Best at ${L.name.toLowerCase()}` : every ? 'Furthest ahead' : 'Leader'}</dt>
              <dd><button type="button" className="link" onClick={() => onOpen(leader.key)}>{leader.name}</button><span className="num muted"> {say(leader)}</span></dd></div>
          )}
          {both && (
            <div className="wide"><dt className="kicker">Strongest at both ends</dt>
              <dd><button type="button" className="link" onClick={() => onOpen(both.key)}>{both.name}</button><span className="num muted"> {both.all?.toFixed(1)}</span></dd></div>
          )}
          {builder && (
            <div className="wide"><dt className="kicker">Built most goals</dt>
              <dd><button type="button" className="link" onClick={() => toGoals(builder.key)}>{builder.name}</button><span className="num muted"> {builder.o!.c.gm}</span></dd></div>
          )}
          <div className="wide src"><dt className="kicker">Source</dt><dd>Bzzoiro Sports Data</dd></div>
        </dl>
        <p className="population kicker">{population}
          {fewRows.length > 0 && <>{' · '}<button type="button" className="link" onClick={() => document.getElementById('few')?.scrollIntoView({ behavior: readTier() === 'full' ? 'smooth' : 'auto', block: 'start' })}>{fewRows.length} with fewer, below</button></>}
          {few === 'loading' && ' · fetching the players with fewer'}
          {few === 'failed' && <>{' · '}those under {NEED} did not load <button type="button" className="link" onClick={retry}>Try again</button></>}
        </p>

        <div className="ov-grid">
          <section className="ov-board plate" aria-label="Leaderboard">
            {every && rows.length > 0 && (
              <p className="mixnote">{by === 'fin'
                ? 'Every position together. Finishing (FES) is the one score measured on everybody at once, whatever their position. The number on the left is still a player’s place in their own.'
                : 'Every position together. Each player is scored against the others in their own position, where 5 is average, so a centre-back’s 7 and a forward’s 7 are equally far ahead. The number on the left is their place in that position, so there are four firsts.'}</p>
            )}
            {(rows.length > 0 || !fewRows.length) && <OutBoard rows={rows} query={search} elsewhere={elsewhere} word={word} selected={selected} second={q?.key} reach={!!page || far !== selected} onSelect={(k, order) => open(k, list(order))} onPress={(k, order) => press(k, list(order))} by={by} setBy={setBy} />}
            {fewRows.length > 0 && <FewBoard rows={fewRows} role={roleOf(out, role)} searching={!!spot || keeping} selected={selected} second={q?.key} onSelect={(k) => open(k)} onPress={(k) => press(k, [])} by={by} />}
            {!narrow && shelf}
          </section>
          <aside className="ov-side" aria-label="The whole pitch">
            <div className="plate chart-plate">
              <h2 className="ctitle">The whole <em>pitch</em></h2>
              <p className="cguide">{way !== 'dots' && (p ?? leader) ? <PitchSays board={board} r={(p ?? leader)!} touch={narrow} />
                : <>A row for each score, a dot for each player{every && ', set against their own position'}{(p ?? leader) ? `; the line is ${(p ?? leader)!.name}` : ''}. {narrow ? 'Press a dot to pin whoever it is, and a second to see the two together.' : 'Point at anyone to follow them through, and press to pin them.'}</>}{p && <> <button type="button" className="link" onClick={() => letGo(p.key)}>Let go of {p.name}</button></>}</p>
              <Measure>{(w) => <WholePitch w={w} board={board} a={p ?? leader ?? null} b={q} by={by} setBy={setBy} onSelect={(k) => onOpen(k)} keep={keep} setKeep={setKeep} pins={{ press: (k) => press(k), held: !!p }} />}</Measure>
            </div>
          </aside>
        </div>

        {narrow && shelf}
        {!page && <Peek out={out} board={board} few={low} by={by} a={p} lead={leader ?? null} />}

        <div className="ov-goals">
          <ChartPlate id="goals" wide title={<>The goals behind the <em>goals</em></>} minH={520}
            guide="Every touch of the move that ended in a goal, in order, attacking to the right. Gold is the player chosen. Play it, stop at any touch, and follow anyone in it.">
            {() => <GoalMoves out={out} role={role} board={goals} selected={selected} onSelect={onFollow} onPick={onPick} onProfile={onProfile} />}
          </ChartPlate>
        </div>
      </div>}
    </SpotContext.Provider>
  );
}
