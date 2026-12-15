/** Two pictures for About: a goal with the names the score sheet leaves out, and every player on one pitch. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Delaunay } from 'd3';
import type { Goal, OutData } from '../out.ts';
import { loadGoals } from '../out.ts';
import { readTier } from '../theme/quality.ts';
import { Field, fieldH, px, py } from './field.tsx';
import { Measure, Tip } from './kit.tsx';
import { MoveKey, MovePitch } from './MovePitch.tsx';
import { closeFrame, crowded, layout, wholeFrame } from './moves.ts';

const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const list = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');

/** The same drawing as the goals' own page (MovePitch.tsx): gold is whoever the score sheet leaves out. */
function Move({ w, g, play }: { w: number; g: Goal; play: number }) {
  const n = g.e.length;
  const [t, setT] = useState(n);
  useEffect(() => {
    if (!play || readTier() !== 'full') {
      setT(n);
      return;
    }
    let id = 0;
    const t0 = performance.now();
    const step = (ms: number) => {
      const v = Math.min(n, Math.max(0, ms - t0) / 760);   // the first frame can be stamped before t0
      setT(v);
      if (v < n) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [play, g, n]);
  const whole = wholeFrame(w);
  const f = (w < 520 || crowded(g.e, whole) ? closeFrame(w, g.e) : null) ?? whole;
  const off = useMemo(() => layout(g.e, f).nodes.some((q) => q.off), [g, f.s]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <MovePitch g={g} f={f} t={t} gold={(pid) => pid !== g.s && pid !== g.a} label={`${g.t} against ${g.o}, minute ${g.m}: the ball goes ${g.e.map((e) => e[1]).join(', ')}, goal.`} />
      <MoveKey g={g} name="Left off the score sheet" off={off} />
    </>
  );
}

export function TwoNames({ out }: { out: OutData }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(0);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    loadGoals().then((d) => {
      // the moves with most people left off the score sheet, one to a team
      const left = (g: Goal) => new Set(g.e.map((e) => e[0]).filter((p) => p !== g.s && p !== g.a)).size;
      const teams = new Set<string>();
      setGoals(d.some.filter((g) => g.a && g.e.length >= 5 && left(g) >= 3).sort((a, b) => left(b) - left(a) || b.e.length - a.e.length)
        .filter((g) => !teams.has(g.t) && teams.add(g.t)).slice(0, 24));
    }, () => {});
  }, []);
  // it plays itself once, when it is first seen
  const ready = goals.length > 0;
  useEffect(() => {
    if (!ready || !box.current) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setPlay((k) => k || 1);
      io.disconnect();
    }, { threshold: 0.5 });
    io.observe(box.current);
    return () => io.disconnect();
  }, [ready]);
  const g = goals[i % Math.max(1, goals.length)];
  if (!g) return <p className="hint">Loading a goal…</p>;
  const name = (pid: number) => out.byPid.get(pid)?.name ?? g.e.find((e) => e[0] === pid)?.[1] ?? '';
  const all = [...new Set(g.e.map((e) => e[0]))];
  const off = all.filter((p) => p !== g.s && p !== g.a);
  const day = new Date(`${g.d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <figure className="twonames" ref={box}>
      <Measure>{(w) => <Move key={`${g.d}${g.m}${g.s}`} w={w} g={g} play={play} />}</Measure>
      <figcaption>
        <p><b>{g.t} against {g.o}, {day}.</b> On the score sheet: {name(g.s)}, from {name(g.a!)}. Left off it: <span className="gold">{list(off.map(name))}</span>.</p>
        <p className="twonames-do">
          <button type="button" className="pill" onClick={() => { setI((k) => k + 1); setPlay((k) => k + 1); }}>Another goal</button>
          <span className="hint cap">{NUM[all.length] ?? all.length} players, two names</span>
        </p>
      </figcaption>
    </figure>
  );
}

/** Everyone with 450 minutes, a dot where they spend their matches: the words and the four positions on one side, the pitch on the other. */
export function Everyone({ out, children }: { out: OutData; children: React.ReactNode }) {
  const [pick, setPick] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const role = over ?? pick;
  const n = (k: number) => out.rows.filter((x) => x.role === k).length;
  return (
    <>
      <div>
        {children}
      <div className="every-list" role="group" aria-label="Show one position">
        {out.roles.map((r, k) => (
          <button key={r.id} type="button" aria-pressed={pick === k} className={role === k ? 'on' : undefined} onClick={() => setPick(pick === k ? null : k)} onPointerEnter={() => setOver(k)} onPointerLeave={() => setOver(null)}>
            {r.name}<span className="num">{n(k)}</span>
          </button>
        ))}
      </div>
      </div>
      <Measure>{(w) => <Dots w={w} out={out} role={role} setOver={setOver} />}</Measure>
    </>
  );
}
function Dots({ w, out, role, setOver }: { w: number; out: OutData; role: number | null; setOver: (k: number | null) => void }) {
  const pts = useMemo(() => out.rows.filter((r) => Number.isFinite(r.c.ax)).map((r) => ({ r, x: px(r.c.ax, w), y: py(r.c.ay, w) })), [out, w]);
  const del = useMemo(() => Delaunay.from(pts, (p: { x: number }) => p.x, (p: { y: number }) => p.y), [pts]);
  const [hot, setHot] = useState<(typeof pts)[number] | null>(null);
  return (
    <div className="fchart every-map">
      <svg width={w} height={fieldH(w)} role="img" aria-label={`Where ${pts.length} players spend their matches, attacking to the right.`}
        onPointerMove={(e) => {
          const q = e.currentTarget.getBoundingClientRect();
          const p = pts[del.find(e.clientX - q.left, e.clientY - q.top)];
          const near = p && Math.hypot(p.x - e.clientX + q.left, p.y - e.clientY + q.top) < 18 ? p : null;
          setHot(near);
          setOver(near ? near.r.role : null);
        }} onPointerLeave={() => { setHot(null); setOver(null); }}>
        <Field w={w} />
        {[...pts].sort((a, b) => Number(a.r.role === role) - Number(b.r.role === role)).map((p) => (
          <circle key={p.r.key} className={role === null ? undefined : p.r.role === role ? 'on' : 'off'} cx={p.x} cy={p.y} r={w < 520 ? 1.9 : 2.7} />
        ))}
        {hot && <circle className="hover" cx={hot.x} cy={hot.y} r={7} />}
      </svg>
      {hot && <Tip x={hot.x} y={hot.y} w={w}><p className="tip-name">{hot.r.name}</p><p className="tip-sub">{hot.r.squad} · {out.roles[hot.r.role].one.replace(/’s$/, '').replace(/^An? /, '')}</p></Tip>}
    </div>
  );
}
