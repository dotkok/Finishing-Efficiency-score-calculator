/**
 * The ways the app compares: one set of dots, a dot a player, that rearranges
 * itself for each. Against everyone in their job, one other player, their own
 * season, another league, and what their chances were worth.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Delaunay, scaleLinear } from 'd3';
import type { Ranked } from '../model.ts';
import type { OutData } from '../out.ts';
import { rankOut, SKILLS } from '../out.ts';
import type { View } from '../state.ts';
import { Picker } from '../ui/Picker.tsx';
import { ord, Segmented } from '../ui/primitives.tsx';
import { Measure, Tip } from './kit.tsx';
import { dayOf, GameTip, useGames } from './matches.tsx';
import { dodge } from './WholePitch.tsx';

type Way = 'job' | 'one' | 'past' | 'league' | 'luck';
const WAYS: { id: Way; name: string; what: string; go: View; open: string }[] = [
  { id: 'job', name: 'With everyone in their job', what: 'A forward is measured against forwards, a centre-back against centre-backs. 5 is an average one.', go: 'overview', open: 'Overview' },
  { id: 'one', name: 'With one other player', what: 'Two players, every score, side by side.', go: 'compare', open: 'Compare' },
  { id: 'past', name: 'With their own season', what: 'Each match against the average of all of them.', go: 'charts', open: 'Charts' },
  { id: 'league', name: 'League with league', what: 'The same job in five countries. The tick is the player in the middle.', go: 'leagues', open: 'Leagues' },
  { id: 'luck', name: 'With what was expected', what: 'The goals they scored against the goals their chances were worth.', go: 'finishing', open: 'Finishing' },
];
const LEAGUES = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1'];
const mid = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : NaN;
};
const at = (x: number, y: number): React.CSSProperties => ({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` });
type Pt = { r: Ranked; x: number; y: number };

function Figure({ w, board, way, a, b, games, label, onSelect }: {
  w: number; board: Ranked[]; way: Way; a: Ranked; b: Ranked; games: ReturnType<typeof useGames>; label: string; onSelect: (k: string) => void;
}) {
  const narrow = w < 520;
  const H = narrow ? 350 : 430;
  const m = { l: narrow ? 30 : 46, r: narrow ? 20 : 34, t: 26, b: 34 };
  const [x0, x1, y0, y1] = [m.l, w - m.r, m.t, H - m.b];
  const X = useMemo(() => scaleLinear().domain([0, 10]).range([x0, x1]), [x0, x1]);
  // a season that never drops below average is not drawn over an empty half
  const low = Math.max(0, Math.min(5, Math.floor(Math.min(5, ...(games ?? []).map((g) => g.s.all)))));
  const Y = useMemo(() => scaleLinear().domain([low, 10]).range([y1, y0]), [low, y0, y1]);
  const yTicks = [0, 5, 10].filter((t) => t >= low);
  const LX = narrow ? 92 : 120;
  const RX = useMemo(() => scaleLinear().domain([0, 10]).range([LX, w - 56]), [LX, w]);
  const gx = Math.max(1, ...board.map((r) => r.o!.c.xg || 0)) * 1.03;
  const gy = Math.max(1, ...board.map((r) => r.o!.c.gls || 0)) * 1.03;
  const same = Math.min(gx, gy);
  const [GX, GY] = useMemo(() => [scaleLinear().domain([0, gx]).range([x0, x1]), scaleLinear().domain([0, gy]).range([y1, y0])], [gx, gy, x0, x1, y0, y1]);
  const rowH = (y1 - y0) / LEAGUES.length;

  // where the crowd stands, for each way of looking at it
  const crowd = useMemo(() => {
    const swarm = (rs: Ranked[], cy: number, rad: number, lim: number): Pt[] => {
      const xs = rs.map((r) => X(r.fes));
      const ys = dodge(xs, rad);
      return rs.map((r, k) => ({ r, x: xs[k], y: cy + Math.max(-lim, Math.min(lim, ys[k])) }));
    };
    const job = swarm(board, (y0 + y1) / 2, narrow ? 2.9 : 5.3, (y1 - y0) / 2);
    const league = LEAGUES.flatMap((l, k) => swarm(board.filter((r) => r.league === l), y0 + rowH * (k + 0.58), narrow ? 2 : 3.3, rowH / 2 - 8));
    const luck = board.map((r, k): Pt => ({ r, x: GX(r.o!.c.xg || 0), y: GY(r.o!.c.gls || 0) + (((k * 7) % 5) - 2) * 0.9 }));
    const map = (v: Pt[]) => new Map(v.map((p) => [p.r.key, p]));
    return { job: map(job), league: map(league), luck: map(luck) };
  }, [board, X, GX, GY, y0, y1, rowH, narrow]);
  const here = way === 'league' ? crowd.league : way === 'luck' ? crowd.luck : crowd.job;
  const seen = way !== 'one' && way !== 'past';
  const pts = useMemo(() => [...here.values()], [here]);
  const del = useMemo(() => Delaunay.from(pts, (p: Pt) => p.x, (p: Pt) => p.y), [pts]);
  const [hot, setHot] = useState<Pt | null>(null);
  const [match, setMatch] = useState<number | null>(null);
  useEffect(() => { setHot(null); setMatch(null); }, [way, a.key]);

  const A = here.get(a.key) ?? { x: w / 2, y: H / 2 };
  const B = here.get(b.key) ?? A;
  const n = games?.length ?? 0;
  const MX = (i: number) => x0 + ((x1 - x0) * (i + 0.5)) / Math.max(1, n);
  const avg = n ? games!.reduce((s, g) => s + g.s.all, 0) / n : NaN;
  const SY = (i: number) => y0 + ((y1 - y0) * (SKILLS.length - 1 - i + 0.5)) / SKILLS.length;
  const prof = (r: Ranked) => SKILLS.map((l) => r.o!.s[l.i]);
  const run = (r: Ranked) => {
    let pen = 'M';
    return SKILLS.map((l) => {
      const v = r.o!.s[l.i];
      if (v === null || v === undefined) return '';
      const s = `${pen}${RX(v).toFixed(1)} ${SY(l.i).toFixed(1)}`;
      pen = 'L';
      return s;
    }).join('');
  };
  const meds = LEAGUES.map((l) => mid(board.filter((r) => r.league === l).map((r) => r.fes)));
  const point = (e: React.PointerEvent) => {
    const q = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - q.left, e.clientY - q.top];
    if (way === 'past' && n) {
      const i = Math.max(0, Math.min(n - 1, Math.floor(((x - x0) / (x1 - x0)) * n)));
      setMatch(x > x0 - 10 && x < x1 + 10 ? i : null);
    } else if (seen && pts.length) {
      const p = pts[del.find(x, y)];
      setHot(p && Math.hypot(p.x - x, p.y - y) < 22 ? p : null);
    }
  };
  const show = (w_: Way) => `wx${way === w_ ? ' on' : ''}`;
  return (
    <div className={`fchart ways-fig${seen ? '' : ' apart'}`}>
      <svg width={w} height={H} role="img" aria-label={label} onPointerMove={point} onPointerDown={point} onPointerLeave={() => { setHot(null); setMatch(null); }}
        onClick={() => { if (hot) onSelect(hot.r.key); }} style={hot ? { cursor: 'pointer' } : undefined}>
        {/* the ground each comparison stands on */}
        <g className={show('job')} aria-hidden="true">
          <g className="grid">{[0, 5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={X(t)} x2={X(t)} y1={y0} y2={y1} />)}</g>
          <g className="axis"><text x={X(0)} y={H - 10}>lowest</text><text x={X(5)} y={H - 10} textAnchor="middle">average, 5</text><text x={X(10)} y={H - 10} textAnchor="end">highest</text></g>
        </g>
        <g className={show('one')} aria-hidden="true">
          <g className="grid">{[0, 5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={RX(t)} x2={RX(t)} y1={y0} y2={y1} />)}</g>
          <g className="axis">
            {SKILLS.map((l) => <text key={l.id} className="rowname" x={LX - 16} y={SY(l.i) + 4} textAnchor="end">{l.name}</text>)}
            {[0, 5, 10].map((t) => <text key={t} x={RX(t)} y={H - 10} textAnchor="middle">{t}</text>)}
          </g>
          <text className="who" x={RX(0)} y={15}>{a.name} <tspan className="b" dx={14}>{b.name}</tspan></text>
          <path className="run b" d={run(b)} /><path className="run a" d={run(a)} />
          {SKILLS.map((l) => {
            const [p, q] = [a.o!.s[l.i], b.o!.s[l.i]];
            return (
              <g key={l.id}>
                <text className="v" x={w - 46} y={SY(l.i) - 2}>{p?.toFixed(1) ?? '–'}</text>
                <text className="v b" x={w - 46} y={SY(l.i) + 13}>{q?.toFixed(1) ?? '–'}</text>
              </g>
            );
          })}
        </g>
        <g className={show('past')} aria-hidden="true">
          <g className="grid">{yTicks.map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={x0} x2={x1} y1={Y(t)} y2={Y(t)} />)}</g>
          <g className="axis">
            {yTicks.map((t) => <text key={t} x={x0 - 10} y={Y(t) + 4} textAnchor="end">{t}</text>)}
            {n > 0 && <><text x={MX(0)} y={H - 10} textAnchor="middle">{dayOf(games![0])}</text><text x={MX(n - 1)} y={H - 10} textAnchor="middle">{dayOf(games![n - 1])}</text></>}
          </g>
          {n > 0 && games!.map((g, i) => <line key={i} className="stem" x1={MX(i)} x2={MX(i)} y1={Y(avg)} y2={Y(g.s.all)} />)}
          {n > 0 && <line className="level" x1={x0} x2={x1} y1={Y(avg)} y2={Y(avg)} />}
          {n > 0 && <text className="v b" x={w - 2} y={Y(avg) + 4} textAnchor="end">{avg.toFixed(1)}</text>}
        </g>
        <g className={show('league')} aria-hidden="true">
          <g className="grid">{[0, 5, 10].map((t) => <line key={t} className={t === 5 ? 'zero' : undefined} x1={X(t)} x2={X(t)} y1={y0} y2={y1} />)}</g>
          <g className="axis">
            {LEAGUES.map((l, k) => <text key={l} className="rowname" x={x0} y={y0 + rowH * k + 12}>{l}</text>)}
            <text x={X(0)} y={H - 10}>lowest</text><text x={X(5)} y={H - 10} textAnchor="middle">average, 5</text><text x={X(10)} y={H - 10} textAnchor="end">highest</text>
          </g>
        </g>
        <g className={show('luck')} aria-hidden="true">
          <g className="grid"><line x1={x0} x2={x1} y1={y1} y2={y1} /><line x1={x0} x2={x0} y1={y0} y2={y1} /></g>
          <line className="parity" x1={GX(0)} y1={GY(0)} x2={GX(same)} y2={GY(same)} />
          <g className="axis">
            <text x={x1} y={H - 10} textAnchor="end">expected goals →</text><text x={x0} y={y0 - 10}>↑ goals</text>
            <text x={GX(gx * 0.04)} y={GY(gy * 0.93)}>scored more than expected</text><text x={x1} y={GY(gy * 0.05)} textAnchor="end">scored fewer</text>
          </g>
        </g>

        {/* everyone */}
        <g className="crowd" aria-hidden="true">
          {board.map((r) => {
            const p = here.get(r.key);
            return p && <circle key={r.key} r={way === 'league' ? (narrow ? 1.9 : 3.2) : way === 'luck' ? (narrow ? 2.6 : 4) : narrow ? 2.8 : 5.1} style={at(p.x, p.y)} />;
          })}
        </g>
        <g className={show('league')} aria-hidden="true">
          {meds.map((v, k) => Number.isFinite(v) && <line key={k} className="med" x1={X(v)} x2={X(v)} y1={y0 + rowH * (k + 0.58) - 13} y2={y0 + rowH * (k + 0.58) + 13} />)}
        </g>
        {/* the player on show, and what comes out of their dot */}
        <g aria-hidden="true">
          {prof(b).map((v, k) => <circle key={k} className={`wd b${way === 'one' && v !== null ? ' on' : ''}`} r={5.5} style={way === 'one' && v !== null ? at(RX(v), SY(SKILLS[k].i)) : at(B.x, B.y)} />)}
          {prof(a).map((v, k) => <circle key={k} className={`wd${way === 'one' && v !== null ? ' on' : ''}`} r={5.5} style={way === 'one' && v !== null ? at(RX(v), SY(SKILLS[k].i)) : at(A.x, A.y)} />)}
          {games?.map((g, i) => <circle key={i} className={`wd${way === 'past' ? ' on' : ''}${g.s.all < avg ? ' low' : ''}`} r={match === i ? 8 : 6} style={way === 'past' ? at(MX(i), Y(g.s.all)) : at(A.x, A.y)} />)}
          <g className={`star${seen ? ' on' : ''}`} style={at(A.x, A.y)}>
            <circle r={6.5} />
            <text x={A.x > w - 150 ? -12 : 12} y={-8} textAnchor={A.x > w - 150 ? 'end' : 'start'}>{a.name}</text>
          </g>
        </g>
        {hot && seen && <circle className="hover" cx={hot.x} cy={hot.y} r={7} />}
      </svg>
      {hot && seen && (
        <Tip x={hot.x} y={hot.y} w={w}>
          <p className="tip-name">{hot.r.name}</p>
          <p className="tip-sub">{hot.r.squad} · {hot.r.league}</p>
          <p className="tip-nums num">{way === 'luck' ? `${hot.r.o!.c.gls} goals from ${(hot.r.o!.c.xg || 0).toFixed(1)} expected` : `${hot.r.fes.toFixed(1)}, ${ord(hot.r.rank)} of ${board.length}`}</p>
        </Tip>
      )}
      {match !== null && way === 'past' && games?.[match] && <Tip x={MX(match)} y={Y(games[match].s.all)} w={w}><GameTip g={games[match]} by="all" /></Tip>}
    </div>
  );
}

/** Where "Open …" takes you, with the players and the position on show. */
export type OpenWith = (v: View, who: { a: string; b: string; role: number }) => void;

export function Ways({ out, go }: { out: OutData; go: OpenWith }) {
  const [role, setRole] = useState(3);
  const [way, setWay] = useState<Way>('job');
  const [who, setWho] = useState<string | null>(null);
  const board = useMemo<Ranked[]>(() => rankOut(out, { role, by: 'all', leagues: [], mins: 450 }), [out, role]);
  const a = board.find((r) => r.key === who) ?? board[0];
  const b = useMemo(() => {
    const far = (r: Ranked) => SKILLS.reduce((t, l) => t + ((r.o!.s[l.i] ?? 5) - (a.o!.s[l.i] ?? 5)) ** 2, 0);
    return board.filter((r) => r.key !== a.key).sort((p, q) => far(p) - far(q))[0];
  }, [board, a]);
  const games = useGames(a.o!.pid);
  // on a narrow phone the positions scroll; keep the one that is on in sight
  const ctl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seg = ctl.current?.querySelector<HTMLElement>('.seg');
    const on = seg?.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]');
    if (seg && on) seg.scrollLeft = on.offsetLeft + on.offsetWidth - seg.clientWidth + 6;
  }, [role]);
  const R = out.roles[role];
  const W = WAYS.find((x) => x.id === way)!;

  let say = '';
  if (way === 'job') say = `${a.name} scores ${a.fes.toFixed(1)}: ${ord(a.rank)} of ${board.length} ${R.many}.`;
  else if (way === 'one') {
    const lead = SKILLS.filter((l) => (a.o!.s[l.i] ?? -1) > (b.o!.s[l.i] ?? -1)).length;
    say = `Of all ${board.length} ${R.many}, ${b.name} is the most like ${a.name}, who leads on ${lead} of the seven scores.`;
  } else if (way === 'past') {
    const s = [...(games ?? [])].sort((p, q) => p.s.all - q.s.all);
    const where = (g: (typeof s)[number]) => `${g.home ? 'at home to' : 'away at'} ${g.opp}`;
    say = s.length > 1 ? `The average is ${(s.reduce((t, g) => t + g.s.all, 0) / s.length).toFixed(1)}, from ${s[0].s.all.toFixed(1)} ${where(s[0])} to ${s[s.length - 1].s.all.toFixed(1)} ${where(s[s.length - 1])}.` : 'Loading the matches…';
  } else if (way === 'league') {
    const the = (l: string) => (/Premier|Bundes/.test(l) ? `the ${l}` : l);
    const best = LEAGUES.map((l) => ({ l, v: mid(board.filter((r) => r.league === l).map((r) => r.fes)) })).sort((p, q) => q.v - p.v);
    say = `The middle ${R.many.replace(/s$/, '')} does best in ${the(best[0].l)}, ${best[0].v.toFixed(1)}, and worst in ${the(best[4].l)}, ${best[4].v.toFixed(1)}.`;
  } else say = `${a.name} has ${a.o!.c.gls} goals from chances worth ${(a.o!.c.xg || 0).toFixed(1)}.`;

  return (
    <div className="ways">
      <div className="ways-list" role="group" aria-label="Ways to compare">
        {WAYS.map((x) => (
          <button key={x.id} type="button" aria-pressed={way === x.id} onClick={() => setWay(x.id)}>
            <b>{x.name}</b><span>{x.what}</span>
          </button>
        ))}
      </div>
      <div className="plate chart-plate ways-plate">
        <div className="cctl" ref={ctl}>
          <Segmented label="Position" value={String(role)} onChange={(v) => { setRole(Number(v)); setWho(null); }} options={out.roles.map((r, i) => ({ value: String(i), label: r.name }))} />
          <Picker id="ways-p" label="Player" board={board} value={a} onChange={setWho} />
        </div>
        <p className="ways-what">{W.what}</p>
        <Measure>{(w) => <Figure w={w} board={board} way={way} a={a} b={b} games={games} label={say} onSelect={setWho} />}</Measure>
        <div className="ways-foot">
          <p className="stone-say" aria-live="polite">{say}</p>
          <button type="button" className="pill" onClick={() => go(W.go, { a: a.key, b: b.key, role })}>Open {W.open}</button>
        </div>
      </div>
    </div>
  );
}
