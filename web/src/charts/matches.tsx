/**
 * Match by match. Each match is scored against every match that position has
 * played this season, so 5 is an ordinary one. Drag across matches to read a
 * run of them; the pitch beside it answers.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import type { Game, LensId } from '../out.ts';
import { dateOf, dayOf, LENSES, lensOf, loadGames } from '../out.ts';
import { Segmented } from '../ui/primitives.tsx';
import { Picker } from '../ui/Picker.tsx';
import { GameTip } from './GameTip.tsx';
import { Measure, Tip } from './kit.tsx';
import { MatchSpots } from './field.tsx';

export function useGames(pid: number | null | undefined): Game[] | null {
  const [m, setM] = useState<Map<number, Game[]> | null>(null);
  useEffect(() => {
    loadGames().then(setM, () => setM(new Map()));
  }, []);
  return m ? (pid ? m.get(pid) ?? [] : []) : null;
}
export { dayOf };
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
/** The lenses a match can be scored on (finishing needs a season). */
export const MATCH_LENSES = LENSES.filter((l) => l.id !== 'fin');
const matchLens = (id: LensId): LensId => (id === 'fin' ? 'all' : id);

export { GameTip };

type Pick = 'all' | 'last' | 'home' | 'away';

/** Which of a player's matches are being read: all of them, the last five, home, away, or a run dragged across the bars. */
export function useRun(games: readonly Game[] | null, who: string | undefined) {
  const [hot, setHot] = useState<number | null>(null);
  const [run, setRun] = useState<[number, number] | null>(null);
  const [pick, setPick] = useState<Pick>('all');
  useEffect(() => {
    setRun(null);
    setPick('all');
    setHot(null);
  }, [who]);
  const on = useCallback((i: number) => {
    const n = games?.length ?? 0;
    return run ? i >= run[0] && i <= run[1] : pick === 'last' ? i >= n - 5 : pick === 'home' ? !!games?.[i].home : pick === 'away' ? !games?.[i].home : true;
  }, [games, run, pick]);
  return { hot, setHot, run, setRun, pick, setPick, on, whole: !run && pick === 'all' };
}
export type Run = ReturnType<typeof useRun>;

export function WhichMatches({ r }: { r: Run }) {
  return (
    <Segmented label="Which matches" value={r.run ? ('none' as Pick) : r.pick} onChange={(v) => { r.setPick(v); r.setRun(null); }}
      options={[{ value: 'all', label: 'All' }, { value: 'last', label: 'Last five' }, { value: 'home', label: 'Home' }, { value: 'away', label: 'Away' }]} />
  );
}

/** The season as bars, with what the matches being read come to. `lead` is the player's name, or "They". */
export function Season({ games, by, r, beside, lead, hint }: { games: Game[]; by: LensId; r: Run; lead: string; hint: string; beside?: React.ReactNode }) {
  const id = matchLens(by);
  const all = mean(games.map((g) => g.s[id]));
  const kept = games.filter((_, i) => r.on(i));
  const some = mean(kept.map((g) => g.s[id]));
  const n = kept.length;
  const d = some - all;
  const narrowed = n < games.length;
  const bars = <Measure>{(w) => <MatchBars w={w} games={games} by={id} hot={r.hot} setHot={r.setHot} on={r.on} level={some} run={r.run} setRun={r.setRun} />}</Measure>;
  return (
    <>
      {beside ? <div className="mm-grid">{bars}<div>{beside}</div></div> : bars}
      <p className="vs-read" aria-live="polite">{n ? <>{lead} averaged <b className="num">{some.toFixed(1)}</b> in {narrowed ? `${n === 1 ? 'this match' : `these ${n} matches`}` : `${n} ${n === 1 ? 'match' : 'matches'}`}{narrowed && <span className="muted">{Math.abs(d) < 0.05 ? ', the same as over the season' : `, ${Math.abs(d).toFixed(1)} ${d > 0 ? 'above' : 'below'} the season`}</span>}.</> : 'No matches like that yet.'}</p>
      <p className="hint">5 is an ordinary match for the position.{id === 'all' && ' One match says too little about finishing, so it is left out here.'} {hint}</p>
    </>
  );
}

export function MatchByMatch({ board, by, selected, onSelect }: { board: readonly Ranked[]; by: LensId; selected: string | null; onSelect: (k: string) => void }) {
  const p = board.find((r) => r.key === selected) ?? board[0] ?? null;
  const id = matchLens(by);
  const games = useGames(p?.o?.pid);
  const r = useRun(games, p?.key);
  if (!p) return <p className="hint">Nobody in this view.</p>;
  if (!games) return <p className="hint">Loading the matches…</p>;
  return (
    <>
      <div className="cctl mm-ctl">
        <Picker id="mm-p" label="Player" board={board} value={p} onChange={onSelect} />
        <WhichMatches r={r} />
      </div>
      <Season games={games} by={by} r={r} lead={p.name} hint="Drag across the bars to read a run of matches; each dot on the pitch is where they were, on average, that day."
        beside={<Measure>{(w) => <MatchSpots w={w} sets={[{ games, tone: 'a', on: r.on }]} hot={r.hot === null ? null : [0, r.hot]} setHot={(h) => r.setHot(h ? h[1] : null)} tip={(g) => <GameTip g={g} by={id} />} />}</Measure>} />
    </>
  );
}

function MatchBars({ w, games, by, hot, setHot, on, level, run, setRun }: {
  w: number; games: Game[]; by: LensId; hot: number | null; setHot: (i: number | null) => void; on: (i: number) => boolean; level: number;
  run: [number, number] | null; setRun: (r: [number, number] | null) => void;
}) {
  const H = 264;
  const m = { l: 30, r: 10, t: 14, b: 34 };
  const svg = useRef<SVGSVGElement>(null);
  const from = useRef<number | null>(null);
  const bw = (w - m.l - m.r) / Math.max(1, games.length);
  const y = scaleLinear().domain([0, 10]).range([H - m.b, m.t]);
  const at = (e: React.PointerEvent) => Math.max(0, Math.min(games.length - 1, Math.floor((e.clientX - svg.current!.getBoundingClientRect().left - m.l) / bw)));
  const move = (e: React.PointerEvent) => {
    const i = at(e);
    setHot(i);
    if (from.current !== null && i !== from.current) setRun([Math.min(from.current, i), Math.max(from.current, i)]);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const i = Math.max(0, Math.min(games.length - 1, (hot ?? (e.key === 'ArrowRight' ? -1 : games.length)) + (e.key === 'ArrowRight' ? 1 : -1)));
      if (e.shiftKey) setRun(run ? [Math.min(run[0], i), Math.max(run[1], i)] : [Math.min(hot ?? i, i), Math.max(hot ?? i, i)]);
      setHot(i);
    } else if (e.key === 'Escape') {
      setHot(null);
      setRun(null);
    }
  };
  const g = hot !== null ? games[hot] : null;
  const months = games.map((q, i) => (i === 0 || q.day.slice(0, 2) !== games[i - 1].day.slice(0, 2) ? { i, t: new Date(dateOf(q)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) } : null)).filter((q) => q !== null);
  return (
    <div className="fchart mbars">
      <svg ref={svg} width={w} height={H} role="application" tabIndex={0} aria-label={`${games.length} matches, scored from 0 to 10. The arrow keys read them; hold Shift to choose a run.`}
        onPointerDown={(e) => { if (e.pointerType !== 'touch') { from.current = at(e); setRun(null); svg.current?.setPointerCapture(e.pointerId); } setHot(at(e)); }}
        onPointerMove={move} onPointerUp={() => { from.current = null; }} onPointerLeave={() => { from.current = null; setHot(null); }} onKeyDown={key} onBlur={() => setHot(null)}>
        <g className="grid" aria-hidden="true">{[0, 5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} />)}</g>
        <g className="axis" aria-hidden="true">
          {[0, 5, 10].map((t) => <text key={t} x={m.l - 8} y={y(t) + 4} textAnchor="end">{t}</text>)}
          {months.map((q) => <text key={q.i} x={m.l + q.i * bw + 2} y={H - 10}>{q.t}</text>)}
        </g>
        {run && <rect className="zoombox" x={m.l + run[0] * bw} y={m.t} width={(run[1] - run[0] + 1) * bw} height={H - m.t - m.b} />}
        {games.map((q, i) => {
          const v = q.s[by];
          const top = Math.min(y(v), y(5));
          return (
            <g key={i}>
              <rect className={`mbar${v >= 5 ? ' up' : ''}${on(i) ? '' : ' dim'}${hot === i ? ' on' : ''}`} x={m.l + i * bw + Math.min(3, bw * 0.15)} y={top} width={Math.max(2, bw - Math.min(6, bw * 0.3))} height={Math.max(2, Math.abs(y(v) - y(5)))} rx={2} />
              {q.g > 0 && <text className="mgoal" x={m.l + i * bw + bw / 2} y={top - 5} textAnchor="middle" aria-hidden="true">{'●'.repeat(Math.min(3, q.g))}</text>}
            </g>
          );
        })}
        {Number.isFinite(level) && <line className="level" x1={m.l} x2={w - m.r} y1={y(level)} y2={y(level)} />}
      </svg>
      {g && <Tip x={m.l + hot! * bw + bw / 2} y={100} w={w}><GameTip g={g} by={by} /></Tip>}
      <p className="chart-key"><span><i className="k-top" />Better than usual</span><span><i className="k-neg" />Worse</span><span><i className="k-line" />Their average</span><span>● scored</span></p>
    </div>
  );
}
