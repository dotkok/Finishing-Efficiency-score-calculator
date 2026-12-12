/**
 * The goals behind the goals: every touch of a move that ended in one. Play
 * it, drag through it, point at any touch; press a team-mate to follow theirs;
 * or lay a player's goals over each other and drag a box to keep the ones that
 * passed through it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { Goal, OutData, Touch } from '../out.ts';
import { loadGoals } from '../out.ts';
import { readTier } from '../theme/quality.ts';
import { Segmented } from '../ui/primitives.tsx';
import { Measure, Tip } from './kit.tsx';
import type { Zone } from './field.tsx';
import { Field, fieldH, inZone, px, py, useBox } from './field.tsx';
import { setHot, useHot } from './link.ts';

type Kind = 'all' | 'move' | 'assist' | 'goal';
const KIND: Record<Exclude<Kind, 'all'>, string> = { move: 'In the move', assist: 'Assisted', goal: 'Scored' };
const kindOf = (g: Goal, pid: number): Exclude<Kind, 'all'> => (g.s === pid ? 'goal' : g.a === pid ? 'assist' : 'move');
const WORD: Record<string, string> = {
  pass: 'Pass', cross: 'Cross', 'ball-movement': 'Carry', 'ball-touch': 'Touch', tackle: 'Tackle', save: 'Saved', miss: 'Missed', 'throw-in': 'Throw-in',
  interception: 'Interception', clearance: 'Clearance', post: 'Hit the post', goal: 'Goal', block: 'Block', 'free-kick': 'Free kick', 'penalty-save': 'Penalty saved',
};
interface Way { x: number; y: number; k: number }
/** Where the ball goes: to each touch, and on from it. */
function ways(e: readonly Touch[]): Way[] {
  const out: Way[] = [];
  e.forEach((t, k) => {
    out.push({ x: t[2], y: t[3], k });
    if (t[5] !== undefined && t[6] !== undefined) out.push({ x: t[5], y: t[6], k });
    else if (t[4] === 'goal') out.push({ x: 100, y: 50, k });
  });
  return out;
}
const metres = (x0: number, y0: number, x1: number, y1: number) => Math.hypot((x1 - x0) * 1.05, (y1 - y0) * 0.68);
function read(t: Touch): string {
  const w = WORD[t[4]] ?? 'Touch';
  if (t[5] === undefined || t[6] === undefined) return w;
  const d = metres(t[2], t[3], t[5], t[6]);
  const on = metres(t[2], t[3], 100, 50) - metres(t[5], t[6], 100, 50);
  return `${w}, ${Math.round(d)} m${Math.abs(on) >= 3 ? `, ${Math.round(Math.abs(on))} m ${on > 0 ? 'nearer goal' : 'further back'}` : ''}`;
}
const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function GoalMoves({ out, role, board, selected, onSelect, onPick }: {
  out: OutData; role: number; board: readonly Ranked[]; selected: string | null; onSelect: (k: string) => void;
  /** Follow anyone, whatever their position. */
  onPick: (pid: number) => void;
}) {
  const [data, setData] = useState<{ lead: Set<number>; total: number; goals: Goal[] } | null>(null);
  useEffect(() => {
    loadGoals().then(setData, () => setData({ lead: new Set(), total: 0, goals: [] }));
  }, []);
  const [kind, setKind] = useState<Kind>('all');
  const [mode, setMode] = useState<'one' | 'all'>('one');
  const [at, setAt] = useState(0);
  const [zone, setZone] = useState<Zone | null>(null);
  const leads = useMemo(() => (data ? board.filter((r) => data.lead.has(r.o!.pid)) : []), [data, board]);
  // the player on show: the one chosen, if their moves are here; otherwise whoever built most
  const asked = board.find((r) => r.key === selected) ?? null;
  const p = (asked && data?.lead.has(asked.o!.pid) ? asked : null) ?? [...leads].sort((x, y) => y.o!.c.gm - x.o!.c.gm)[0] ?? null;
  const pid = p?.o?.pid ?? 0;
  const mine = useMemo(() => (data?.goals ?? []).filter((g) => g.e.some((t) => t[0] === pid)).sort((a, b) => b.d.localeCompare(a.d)), [data, pid]);
  const list = useMemo(() => mine.filter((g) => (kind === 'all' || kindOf(g, pid) === kind) && (!zone || ways(g.e).some((w) => inZone(zone, w.x, w.y)))), [mine, kind, pid, zone]);
  useEffect(() => {
    setKind('all');
    setZone(null);
    // open on the longest move the player only helped to build
    const q = mine.map((g, i) => ({ i, s: (kindOf(g, pid) === 'move' ? 100 : 0) + g.e.length }));
    setAt(q.sort((a, b) => b.s - a.s)[0]?.i ?? 0);
  }, [pid, mine]);
  const g = list[Math.min(at, list.length - 1)] ?? null;
  if (!data) return <p className="hint">Loading the goals…</p>;
  if (!p) return <p className="hint">Nobody in this view has a move on record.</p>;
  const n = (k: Exclude<Kind, 'all'>) => mine.filter((x) => kindOf(x, pid) === k).length;
  const open = (i: number) => {
    setAt(i);
    setMode('one');
  };
  return (
    <>
      <div className="cctl gm-ctl">
        <label className="mpick" htmlFor="gm-who"><span className="f-label">Whose goals</span>
          <select id="gm-who" className="input" value={p.key} onChange={(e) => onSelect(e.target.value)}>
            {leads.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        <Segmented label="Their part" value={kind} onChange={(k) => { setKind(k); setAt(0); }}
          options={[{ value: 'all', label: `All ${mine.length}` }, { value: 'move', label: `In the move ${n('move')}` }, { value: 'assist', label: `Assisted ${n('assist')}` }, { value: 'goal', label: `Scored ${n('goal')}` }]} />
        <Segmented label="Show" value={mode} onChange={setMode} options={[{ value: 'one', label: 'One goal' }, { value: 'all', label: 'All together' }]} />
      </div>
      {asked && asked.key !== p.key && <p className="hint">Inchstone keeps whole moves for the leading players only, so here is {p.name}. Everyone is counted below.</p>}
      <div className="gm-grid">
        <div>
          {mode === 'one' && g ? <OneGoal key={`${pid}${g.d}${g.m}${g.s}`} g={g} pid={pid} out={out} onPick={onPick} />
            : <AllGoals goals={list} pid={pid} zone={zone} setZone={(z) => { setZone(z); setAt(0); }} onOpen={open} />}
        </div>
        <div className="gm-list" role="group" aria-label="Their goals" tabIndex={0}>
          {list.map((x, i) => {
            const k = kindOf(x, pid);
            return (
              <button key={`${x.d}${x.m}${x.s}`} type="button" aria-pressed={mode === 'one' && g === x} onClick={() => open(i)}>
                <span>Against {x.o}<span className="club">{dayText(x.d)}, {x.m}′ · {x.e.length} touches</span></span>
                <span className={`num${k === 'move' ? ' gold' : ''}`}>{KIND[k]}</span>
              </button>
            );
          })}
          {!list.length && <p className="hint">None of their goals fit.</p>}
        </div>
      </div>
      <h4 className="kicker gm-h">Who builds them</h4>
      <Builders board={board} role={out.roles[role].many} selected={p.key} lead={data.lead} onSelect={onSelect} />
    </>
  );
}

function OneGoal({ g, pid, out, onPick }: { g: Goal; pid: number; out: OutData; onPick: (pid: number) => void }) {
  const W = useMemo(() => ways(g.e), [g]);
  const last = W.length - 1;
  const [t, setT] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    const still = readTier() !== 'full';
    let id = 0;
    let before = performance.now();
    let now = t >= last ? 0 : t;
    setT(now);
    const step = (ms: number) => {
      now = Math.min(last, now + (Math.max(0, ms - before) / 1000) * 1.7);
      before = ms;
      setT(still ? Math.floor(now + 1e-6) : now);
      if (now >= last) setPlaying(false);
      else id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const i = Math.min(last, Math.floor(t));
  const f = t - i;
  const ball = i < last ? { x: W[i].x + (W[i + 1].x - W[i].x) * f, y: W[i].y + (W[i + 1].y - W[i].y) * f } : W[last];
  const step = (d: number) => {
    setPlaying(false);
    setT((v) => Math.max(0, Math.min(last, d > 0 ? Math.floor(v + 1e-6) + 1 : Math.ceil(v - 1e-6) - 1)));
  };
  const now = g.e[hover ?? W[i].k];
  return (
    <>
      <Measure>{(w) => {
        const P = (q: { x: number; y: number }) => [px(q.x, w), py(q.y, w)] as const;
        // each name once, and none on top of another
        const names: { k: number; x: number; y: number; end: boolean }[] = [];
        g.e.forEach((q, j) => {
          const [x, y] = [px(q[2], w), py(q[3], w)];
          if (g.e.findIndex((z) => z[0] === q[0]) !== j) return;
          if (names.some((m) => Math.abs(m.x - x) < 80 && Math.abs(m.y - y) < 17)) return;
          names.push({ k: j, x, y, end: x > w - 100 });
        });
        return (
          <div className="fchart move">
            <svg width={w} height={fieldH(w)} role="img" aria-label={`${g.t} against ${g.o}, ${g.m} minutes: ${g.e.map((q) => `${q[1]}, ${read(q)}`).join('; ')}.`} onPointerLeave={() => setHover(null)}>
              <Field w={w} />
              {W.slice(0, -1).map((q, j) => {
                const z = W[j + 1];
                const [x0, y0] = P(q);
                const [x1, y1] = P(z);
                const e = g.e[q.k];
                const own = q.k === z.k;
                const sort = own ? (e[4] === 'ball-movement' ? 'carry' : e[4] === 'goal' ? 'shot' : 'pass') : e[5] === undefined ? 'pass' : 'carry';
                const cls = `${sort}${e[0] === pid ? ' me' : ''}`;
                const done = t >= j + 1;
                const part = !done && t > j;
                return (
                  <g key={j}>
                    <line className={`${cls} next`} x1={x0} y1={y0} x2={x1} y2={y1} />
                    {(done || part) && <line className={cls} x1={x0} y1={y0} x2={done ? x1 : px(ball.x, w)} y2={done ? y1 : py(ball.y, w)} />}
                  </g>
                );
              })}
              {g.e.map((q, j) => (
                <circle key={j} className={`touch${q[0] === pid ? ' me' : ''}${W[i].k < j ? ' next' : ''}${hover === j ? ' on' : ''}`} cx={px(q[2], w)} cy={py(q[3], w)} r={hover === j ? 8 : 6} />
              ))}
              <circle className="ball" cx={px(ball.x, w)} cy={py(ball.y, w)} r={4} />
              {names.map((m) => <text key={m.k} className={g.e[m.k][0] === pid ? 'me' : undefined} x={m.x + (m.end ? -10 : 10)} y={m.y - 8} textAnchor={m.end ? 'end' : 'start'} aria-hidden="true">{g.e[m.k][1]}</text>)}
              {g.e.map((q, j) => (
                <circle key={`h${j}`} className="hit" cx={px(q[2], w)} cy={py(q[3], w)} r={16}
                  onPointerEnter={() => setHover(j)} onPointerDown={() => setHover(j)} onClick={() => { if (q[0] !== pid && out.byPid.has(q[0])) onPick(q[0]); }} />
              ))}
            </svg>
            {hover !== null && (
              <Tip x={px(g.e[hover][2], w)} y={py(g.e[hover][3], w)} w={w}>
                <p className="tip-name">{g.e[hover][1]}</p>
                <p className="tip-nums num">{hover + 1} of {g.e.length} · {read(g.e[hover])}</p>
                {g.e[hover][0] !== pid && out.byPid.has(g.e[hover][0]) && <p className="tip-sub">Press to follow their goals</p>}
              </Tip>
            )}
          </div>
        );
      }}</Measure>
      <div className="replay-row gm-play">
        <button type="button" className="pill solid" onClick={() => setPlaying((v) => !v)}>{playing ? 'Pause' : t >= last ? 'Play the move' : 'Play on'}</button>
        <button type="button" className="pill icon" onClick={() => step(-1)} aria-label="One touch back" disabled={t <= 0}>‹</button>
        <input type="range" className="scrub" min={0} max={last} step={0.01} value={t} aria-label="Through the move" onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }} />
        <button type="button" className="pill icon" onClick={() => step(1)} aria-label="One touch on" disabled={t >= last}>›</button>
      </div>
      <p className="vs-read" aria-live={playing ? 'off' : 'polite'}><b>{now[1]}</b> <span className="muted">{read(now)}</span></p>
    </>
  );
}

function AllGoals(p: { goals: readonly Goal[]; pid: number; zone: Zone | null; setZone: (z: Zone | null) => void; onOpen: (i: number) => void }) {
  return <Measure>{(w) => <AllPitch w={w} {...p} />}</Measure>;
}
function AllPitch({ w, goals, pid, zone, setZone, onOpen }: { w: number; goals: readonly Goal[]; pid: number; zone: Zone | null; setZone: (z: Zone | null) => void; onOpen: (i: number) => void }) {
  const h = fieldH(w);
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const B = useBox(svg, (b) => setZone([(b[0] / w) * 100, (b[2] / w) * 100, 100 - (b[3] / h) * 100, 100 - (b[1] / h) * 100]));
  const paths = useMemo(() => goals.map((g) => ways(g.e).map((q) => [px(q.x, w), py(q.y, w)] as const)), [goals, w]);
  const near = (e: React.PointerEvent | React.MouseEvent): number | null => {
    const [x, y] = B.at(e);
    let best = -1;
    let d = 14;
    paths.forEach((ps, i) => {
      for (let k = 0; k < ps.length - 1; k++) {
        const [ax, ay] = ps[k];
        const [bx, by] = ps[k + 1];
        const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
        const q = Math.hypot(ax + u * (bx - ax) - x, ay + u * (by - ay) - y);
        if (q < d) {
          d = q;
          best = i;
        }
      }
    });
    return best < 0 ? null : best;
  };
  const g = hover !== null ? goals[hover] : null;
  return (
    <div className="fchart move all">
      <svg ref={svg} width={w} height={h} role="img" aria-label={`${goals.length} goals laid over each other.`}
        onPointerDown={B.down} onPointerUp={B.up} onPointerCancel={B.up} onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => { if (!B.move(e)) setHover(near(e)); }}
        onClick={(e) => {
          if (B.wasDrag()) return;
          const i = near(e);
          if (i !== null) onOpen(i);
          else if (zone) setZone(null);
        }}>
        <Field w={w} />
        {paths.map((ps, i) => <polyline key={i} className={hover === i ? 'on' : hover !== null ? 'dim' : undefined} points={ps.map((p) => p.join(',')).join(' ')} />)}
        {goals.map((x, i) => x.e.filter((t) => t[0] === pid).map((t, k) => <circle key={`${i}-${k}`} className={`touch me${hover !== null && hover !== i ? ' next' : ''}`} cx={px(t[2], w)} cy={py(t[3], w)} r={4} />))}
        {zone && !B.box && <rect className="zoombox" x={px(zone[0], w)} y={py(zone[3], w)} width={px(zone[1] - zone[0], w)} height={py(zone[2], w) - py(zone[3], w)} />}
        {B.box && <rect className="zoombox" x={B.box[0]} y={B.box[1]} width={B.box[2] - B.box[0]} height={B.box[3] - B.box[1]} />}
      </svg>
      {g && (
        <Tip x={paths[hover!][0][0]} y={paths[hover!][0][1]} w={w}>
          <p className="tip-name">Against {g.o}, {g.m}′</p>
          <p className="tip-nums num">{KIND[kindOf(g, pid)]} · {g.e.length} touches</p>
          <p className="tip-sub">Press to watch it</p>
        </Tip>
      )}
      <p className="hint">{zone ? <>{goals.length} of their goals passed through there. <button type="button" className="link" onClick={() => setZone(null)}>Show them all</button></> : 'Gold dots are their own touches. Point at a line to pick out one goal; drag a box to keep the ones that passed through it.'}</p>
    </div>
  );
}

const ROWS: { k: 'gm' | 'ga' | 'gs'; name: string; fill: string }[] = [
  { k: 'gm', name: 'In the move', fill: 'var(--gold)' }, { k: 'ga', name: 'Assisted', fill: 'var(--ink-soft)' }, { k: 'gs', name: 'Scored', fill: 'color-mix(in srgb, var(--ink) 30%, var(--paper-2))' },
];
type Part = 'all' | 'gm' | 'ga' | 'gs';
const count = (r: Ranked, k: Part) => (k === 'all' ? r.o!.c.gm + r.o!.c.ga + r.o!.c.gs : r.o!.c[k]);
/** Counted for everyone in the position, whoever's moves can be drawn. */
function Builders({ board, role, selected, lead, onSelect }: { board: readonly Ranked[]; role: string; selected: string; lead: Set<number>; onSelect: (k: string) => void }) {
  const [by, setBy] = useState<Part>('gm');
  const hot = useHot();
  const rows = useMemo(() => [...board].sort((a, b) => count(b, by) - count(a, by) || count(b, 'all') - count(a, 'all')).slice(0, 10), [board, by]);
  const max = Math.max(1, ...rows.map((r) => count(r, 'all')));
  const order = by === 'all' ? ROWS : [...ROWS.filter((r) => r.k === by), ...ROWS.filter((r) => r.k !== by)];
  return (
    <div className="builders">
      <div className="chart-key above keys" role="group" aria-label="Rank by their part">
        {ROWS.map((r) => <button key={r.k} type="button" aria-pressed={by === r.k} onClick={() => setBy(by === r.k ? 'all' : r.k)}><i style={{ background: r.fill }} />{r.name}</button>)}
        {by !== 'all' && <button type="button" className="clear" onClick={() => setBy('all')}>Rank by all three</button>}
      </div>
      <ol>
        {rows.map((r, i) => (
          <li key={r.key}>
            <button type="button" className={`${r.key === selected ? 'me' : ''}${hot === r.key ? ' hot' : ''}`.trim() || undefined} onClick={() => onSelect(r.key)}
              onPointerEnter={() => setHot(r.key)} onPointerLeave={() => setHot(null)} title={`${r.o!.c.gm} in the move, ${r.o!.c.ga} assisted, ${r.o!.c.gs} scored${lead.has(r.o!.pid) ? '' : ' (moves not drawn in this picture)'}`}>
              <span className="num r">{i + 1}</span>
              <span className="n">{r.name}</span>
              <span className="stack" aria-hidden="true">{order.map((q) => <i key={q.k} style={{ width: `${(r.o!.c[q.k] / max) * 100}%`, background: q.fill }} />)}</span>
              <span className="num">{count(r, by)}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="hint">Goals from open play with at least one touch on record, for all {role} in view.</p>
    </div>
  );
}
