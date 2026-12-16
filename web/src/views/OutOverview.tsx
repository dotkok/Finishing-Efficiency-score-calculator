/**
 * Overview (Outfield impact): FES's first screen, for every part of the
 * pitch. The board, the whole-pitch chart beside it, and under them the goals
 * a player had a part in. One selection runs through all three.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { LensId, OutData } from '../out.ts';
import { lensOf } from '../out.ts';
import type { Keep } from '../charts/WholePitch.tsx';
import { kept, WholePitch } from '../charts/WholePitch.tsx';
import { GoalMoves } from '../charts/GoalMoves.tsx';
import { ChartPlate, Measure } from '../charts/kit.tsx';
import { SpotContext } from '../charts/link.ts';
import { NEED } from '../find.ts';
import { FewBoard } from '../ui/FewBoard.tsx';
import { OutBoard } from '../ui/OutBoard.tsx';
import { OutPanel } from '../ui/OutPanel.tsx';
import { say, Sheet } from '../ui/primitives.tsx';
import { readTier } from '../theme/quality.ts';

export function useNarrow() {
  const q = '(max-width: 899px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return narrow;
}
/** Good without the ball and with it: the lower of the two ends. */
const ends = (r: Ranked) => {
  const m = (ix: number[]) => {
    const v = ix.map((i) => r.o!.s[i]).filter((x): x is number => x !== null && x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
  };
  return Math.min(m([0, 1]), m([2, 3, 4]));
};

export function OutOverview({ out, board, few, retry, goals, role, by, setBy, selected, onSelect, onPick, onProfile, onCompare, onFinishing, search, spot, elsewhere, word, population }: {
  out: OutData; board: readonly Ranked[];
  /** Those under 450 minutes, where the filter asks for them; null where it does not. */
  few: readonly Ranked[] | 'loading' | 'failed' | null; retry: () => void;
  /** The position's players for the goals, whatever score the board is ranked by. */
  goals: readonly Ranked[]; role: number; by: LensId; setBy: (l: LensId) => void;
  selected: string | null; onSelect: (key: string | null) => void; onPick: (pid: number) => void; onProfile: (pid: number) => void;
  onCompare: (key: string) => void; onFinishing: (key: string) => void;
  search: string; spot: ReadonlySet<string> | null; elsewhere: { key: string; name: string; where: string; go: () => void }[]; word?: string; population: string;
}) {
  const narrow = useNarrow();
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
  // someone chosen among the goals is followed there: on a phone their profile
  // used to open over the very moves they were chosen for
  const [quiet, setQuiet] = useState<string | null>(null);
  const pick = (k: string | null) => { setQuiet(null); onSelect(k); };
  const follow = (k: string) => { setQuiet(k); onSelect(k); };
  const L = lensOf(by);
  const toGoals = (k: string) => {
    follow(k);
    document.getElementById('goals')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const panel = p && (
    <OutPanel p={p} board={board} out={out} by={by} setBy={setBy} onSelect={(k) => pick(k)} onClose={() => pick(null)} onCompare={onCompare} onFinishing={onFinishing} />
  );
  return (
    <SpotContext.Provider value={lit}>
      <div className="overview out">
        <dl className="strip" aria-label="This view at a glance">
          <div><dt className="kicker">{out.roles[role].name}</dt><dd className="num">{board.length}</dd></div>
          {leader && (
            <div className="wide"><dt className="kicker">{L.id === 'all' ? 'Leader' : `Best at ${L.name.toLowerCase()}`}</dt>
              <dd><button type="button" className="link" onClick={() => pick(leader.key)}>{leader.name}</button><span className="num muted"> {say(leader)}</span></dd></div>
          )}
          {both && (
            <div className="wide"><dt className="kicker">Strongest at both ends</dt>
              <dd><button type="button" className="link" onClick={() => pick(both.key)}>{both.name}</button><span className="num muted"> {both.all?.toFixed(1)}</span></dd></div>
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

        <div className={`ov-grid${p && !narrow ? ' with-panel' : ''}`}>
          <section className="ov-board plate" aria-label="Leaderboard">
            {(rows.length > 0 || !fewRows.length) && <OutBoard rows={rows} query={search} elsewhere={elsewhere} word={word} selected={selected} onSelect={(k) => pick(k)} by={by} setBy={setBy} />}
            {fewRows.length > 0 && <FewBoard rows={fewRows} role={out.roles[role]} searching={!!spot || keeping} selected={selected} onSelect={(k) => pick(k)} by={by} />}
          </section>
          <aside className="ov-side" aria-label={p && !narrow ? 'Player' : 'The whole pitch'}>
            {p && !narrow ? <div className="plate panel-plate" key={p.key}>{panel}</div> : (
              <div className="plate chart-plate">
                <h2 className="ctitle">The whole <em>pitch</em></h2>
                <p className="cguide">A row for each score, a dot for each player{leader ? `; the line is ${leader.name}` : ''}. Point at anyone to follow them through.</p>
                <Measure>{(w) => <WholePitch w={w} board={board} a={p ?? leader ?? null} by={by} setBy={setBy} onSelect={(k) => pick(k)} keep={keep} setKeep={setKeep} />}</Measure>
              </div>
            )}
          </aside>
        </div>

        <div className="ov-goals">
          <ChartPlate id="goals" wide title={<>The goals behind the <em>goals</em></>} minH={520}
            guide="Every touch of the move that ended in a goal, in order, attacking to the right. Gold is the player chosen. Play it, stop at any touch, and follow anyone in it.">
            {() => <GoalMoves out={out} role={role} board={goals} selected={selected} onSelect={follow} onPick={(pid) => { setQuiet(out.byPid.get(pid)?.key ?? null); onPick(pid); }} onProfile={(pid) => { setQuiet(null); onProfile(pid); }} />}
          </ChartPlate>
        </div>
        {p && narrow && quiet !== p.key && <Sheet label={`${p.name}, player profile`} onClose={() => pick(null)}>{panel}</Sheet>}
      </div>
    </SpotContext.Provider>
  );
}
