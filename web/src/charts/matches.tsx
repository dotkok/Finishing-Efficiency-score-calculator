/**
 * Match by match. Each match is scored against every match that position has
 * played this season, so 5 is an ordinary one. Drag across matches to read a
 * run of them; the pitch beside it answers.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scaleLinear, scaleUtc, line, curveMonotoneX } from 'd3';
import type { Ranked } from '../model.ts';
import type { Game, LensId } from '../out.ts';
import { dateOf, dayOf, LENSES, lensOf, loadGames } from '../out.ts';
import { Segmented } from '../ui/primitives.tsx';
import { Picker } from '../ui/Picker.tsx';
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

export function GameTip({ g, by, name }: { g: Game; by: LensId; name?: string }) {
  const did = [g.g ? `${g.g} ${g.g === 1 ? 'goal' : 'goals'}` : '', g.a ? `${g.a} ${g.a === 1 ? 'assist' : 'assists'}` : ''].filter(Boolean).join(', ');
  return (
    <>
      {name && <p className="tip-sub">{name}</p>}
      <p className="tip-name">{g.home ? 'Home to' : 'Away at'} {g.opp}</p>
      <p className="tip-sub">{dayOf(g)} · {g.mins} minutes</p>
      <p className="tip-nums num">{lensOf(by).name} {g.s[by].toFixed(1)}{did && ` · ${did}`}</p>
    </>
  );
}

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

/** Two players' form on one line: the average of their last five matches, as the season went. */
export function FormRace({ w, a, b, names, by }: { w: number; a: Game[]; b: Game[]; names: [string, string]; by: LensId }) {
  const H = 280;
  const m = { l: 30, r: w > 560 ? 120 : 40, t: 14, b: 30 };
  const run = (gs: Game[]) => gs.map((g, i) => ({ t: dateOf(g), v: mean(gs.slice(Math.max(0, i - 4), i + 1).map((q) => q.s[by])), g }));
  const [A, B] = useMemo(() => [run(a), run(b)], [a, b, by]); // eslint-disable-line react-hooks/exhaustive-deps
  const ts = [...A, ...B].map((p) => p.t);
  const svg = useRef<SVGSVGElement>(null);
  const [hot, setHot] = useState<[0 | 1, number] | null>(null);
  if (!ts.length) return <p className="hint">No matches to draw.</p>;
  const x = scaleUtc().domain([Math.min(...ts), Math.max(...ts)]).range([m.l, w - m.r]);
  const y = scaleLinear().domain([0, 10]).range([H - m.b, m.t]);
  const path = (s: typeof A) => line().x((p: any) => x(p.t)).y((p: any) => y(p.v)).curve(curveMonotoneX)(s as any) ?? '';
  const look = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
    let best: [0 | 1, number] | null = null;
    let d = 40;
    ([A, B] as const).forEach((s, k) => s.forEach((p, i) => {
      const q = Math.hypot(x(p.t) - mx, y(p.v) - my);
      if (q < d) {
        d = q;
        best = [k as 0 | 1, i];
      }
    }));
    setHot(best);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return setHot(null);
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const swap = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    if (!step && !swap) return;
    e.preventDefault();
    setHot((h) => {
      const k = (h ? (swap ? 1 - h[0] : h[0]) : 0) as 0 | 1;
      return [k, Math.max(0, Math.min((k ? B : A).length - 1, (h ? h[1] : 0) + step))];
    });
  };
  const h = hot ? (hot[0] ? B : A)[hot[1]] : null;
  const ends = [A, B].map((s) => s[s.length - 1]);
  const gap = ends[0] && ends[1] ? y(ends[0].v) - y(ends[1].v) : 99;
  return (
    <figure className="fchart race">
      <svg ref={svg} width={w} height={H} role="application" tabIndex={0} aria-label={`The average of their last five matches. ${names[0]} ends on ${ends[0]?.v.toFixed(1)}, ${names[1]} on ${ends[1]?.v.toFixed(1)}. Arrow keys read the matches.`}
        onPointerMove={look} onPointerDown={look} onPointerLeave={() => setHot(null)} onKeyDown={key} onBlur={() => setHot(null)}>
        <g className="grid" aria-hidden="true">{[0, 2.5, 5, 7.5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} />)}</g>
        <g className="axis" aria-hidden="true">
          {[0, 5, 10].map((t) => <text key={t} x={m.l - 8} y={y(t) + 4} textAnchor="end">{t}</text>)}
          {x.ticks(w > 560 ? 5 : 3).map((d: Date) => <text key={+d} x={x(d)} y={H - 10} textAnchor="middle">{d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</text>)}
        </g>
        <path className="run b" d={path(B)} />
        <path className="run a" d={path(A)} />
        {([B, A] as const).map((s, k) => <g key={k} className={`goals ${k ? 'a' : 'b'}`} aria-hidden="true">{s.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.v)} r={2.5} />)}</g>)}
        {ends.map((p, k) => p && <text key={k} className={`endlabel ${k ? 'b' : 'a'}`} x={x(p.t) + 9} y={y(p.v) + 4 + (Math.abs(gap) < 16 ? ((k ? -1 : 1) * Math.sign(gap || 1) * (16 - Math.abs(gap))) / 2 : 0)}>{p.v.toFixed(1)}{w > 560 ? ` ${names[k].split(' ').slice(-1)[0]}` : ''}</text>)}
        {h && <circle className={`dot ${hot![0] ? 'b' : 'a'}`} cx={x(h.t)} cy={y(h.v)} r={6} />}
      </svg>
      {h && <Tip x={x(h.t)} y={y(h.v)} w={w}><GameTip g={h.g} by={by} name={names[hot![0]]} /><p className="tip-sub">Last five: {h.v.toFixed(1)}</p></Tip>}
      <figcaption className="chart-key"><span><i className="k-run a" />{names[0]}</span><span><i className="k-run b" />{names[1]}</span><span className="muted">5 is an ordinary match</span></figcaption>
    </figure>
  );
}
