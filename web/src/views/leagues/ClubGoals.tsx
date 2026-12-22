/** A club's goals played back: its scorers' moves, and from the shot alone where a goal has none here (a penalty, or a move not in today's copy). */
import { useEffect, useMemo, useState } from 'react';
import type { Goal, OutRow } from '../../out.ts';
import { loadMoves, loadStruck, personOf, sameGoal } from '../../out.ts';
import { Measure } from '../../charts/kit.tsx';
import { useBug } from '../../charts/GoalMoves.tsx';
import { MoveKey, MovePitch } from '../../charts/MovePitch.tsx';
import { closeFrame, crowded, layout, read, wholeFrame } from '../../charts/moves.ts';
import { scoreOf } from '../../scores.ts';
import { Popup } from '../../spatial/components/Popup.tsx';
import { readTier } from '../../theme/quality.ts';
import { GoalCard } from '../../ui/preview/GoalCard.tsx';
import { view } from '../../ui/preview/view.ts';

const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const id = (g: Goal) => `${g.d}|${g.m}|${g.s}|${g.e.length}`;

export function ClubGoals({ club, squad, nameOf }: { club: string; squad: readonly OutRow[]; nameOf: (pid: number) => string }) {
  const [got, setGot] = useState<{ goals: Goal[]; lost: number } | null>(null);
  const [turn, setTurn] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const bug = useBug();
  useEffect(() => {
    let on = true;
    setGot(null);
    // a goal is in its scorer's file whoever else touched the ball, so the scorers' files hold them all
    const who = squad.filter((o) => o.c.gs > 0 || o.c.gls > 0);
    Promise.all(who.map(async (o) => {
      const [m, s] = await Promise.allSettled([loadMoves(o.pid), loadStruck(personOf(o))]);
      const moves = m.status === 'fulfilled' ? m.value.filter((g) => g.s === o.pid && g.t === club) : [];
      const alone = s.status === 'fulfilled' ? s.value.filter((g) => !moves.some((q) => sameGoal(q, g))) : [];
      return { goals: [...moves, ...alone], lost: m.status === 'rejected' || s.status === 'rejected' };
    })).then((all) => on && setGot({ goals: all.flatMap((a) => a.goals).sort((a, b) => b.d.localeCompare(a.d) || b.m - a.m), lost: all.filter((a) => a.lost).length }));
    return () => { on = false; };
  }, [club, squad, turn]);
  if (!got) return <p className="hint">Loading the goals…</p>;
  const again = got.lost > 0 && <p className="hint">Some goals did not load. <button type="button" className="link" onClick={() => setTurn((t) => t + 1)}>Try again</button></p>;
  if (!got.goals.length) return again || <p className="hint">No goal of theirs is on record yet.</p>;
  // it opens on the longest move of the lot
  const g = got.goals.find((x) => id(x) === pick) ?? got.goals.reduce((a, b) => (b.e.length > a.e.length ? b : a));
  return (
    <>
      {again}
      <div className="gm-grid">
        <div className="gm-list" role="group" aria-label={`${club}’s goals, the latest first`}>
          {got.goals.map((x) => (
            <button key={id(x)} type="button" aria-pressed={x === g} aria-describedby={bug.shown?.g === x ? bug.id : undefined} {...bug.on(x)} onClick={() => setPick(id(x))}>
              <span>{nameOf(x.s)}<span className="club">{x.o ? `${x.o}, ` : ''}{dayText(x.d)}, {x.m}′</span></span>
              <span className="num">{x.only === 'pen' ? 'Penalty' : x.only ? 'Shot only' : x.e.length === 1 ? '1 touch' : `${x.e.length} touches`}</span>
            </button>
          ))}
        </div>
        <Popup spot={bug.spot} id={bug.id} view={view} tilts>
          {bug.shown && <GoalCard key={id(bug.shown.g)} g={bug.shown.g} score={scoreOf(bug.scores, bug.shown.g)} full={(q) => nameOf(q) || (bug.shown!.g.e.find((e) => e[0] === q)?.[1] ?? '')} />}
        </Popup>
        <div className="gm-map"><Move key={id(g)} g={g} nameOf={nameOf} /></div>
      </div>
    </>
  );
}

function Move({ g, nameOf }: { g: Goal; nameOf: (pid: number) => string }) {
  const n = g.e.length;
  /** Where the move has got to: touch k at k, the goal at n. */
  const [t, setT] = useState(n);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const still = readTier() !== 'full';
    let raf = 0;
    let before = performance.now();
    let now = t >= n ? 0 : t;
    const show = () => setT(still ? Math.floor(now + 1e-6) : now);
    show();
    const step = (ms: number) => {
      now = Math.min(n, now + (Math.max(0, ms - before) / 1000) * 1.15);
      before = ms;
      show();
      if (now >= n) setPlaying(false); else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (v: number) => { setPlaying(false); setT(Math.max(0, Math.min(n, v))); };
  const step = (d: number) => go(d > 0 ? Math.floor(t + 1e-6) + 1 : Math.ceil(t - 1e-6) - 1);
  const at = Math.min(n - 1, Math.floor(t + 1e-6));
  const who = (k: number) => nameOf(g.e[k][0]) || g.e[k][1];
  const label = useMemo(() => `${g.t}${g.o ? ` against ${g.o}` : ''}, ${g.m} minutes: ${g.e.map((q, j) => `${j + 1}, ${q[1]}, ${read(g.e, j)}`).join('; ')}.`, [g]);
  return (
    <>
      <p className="gm-which"><b>{g.t}{g.o ? ` against ${g.o}` : ''}</b>, {dayText(g.d)}, {g.m}′. <span className="muted">{g.only === 'pen' ? `A penalty, scored by ${nameOf(g.s)}.` : `Scored by ${nameOf(g.s)}${g.a && nameOf(g.a) ? `, from ${nameOf(g.a)}` : ''}.`}</span></p>
      <Measure>{(w) => {
        const whole = wholeFrame(w);
        const f = (w < 520 || crowded(g.e, whole) ? closeFrame(w, g.e) : null) ?? whole;
        return (
          <>
            <MovePitch g={g} f={f} t={t} gold={(p) => p === g.s} hot={null} scored={t >= n} label={label} />
            <div className="mv-under"><MoveKey g={g} name="The scorer’s touches" off={layout(g.e, f).nodes.some((q) => q.off)} /></div>
          </>
        );
      }}</Measure>
      {n > 1 && (
        <div className="replay-row gm-play">
          <button type="button" className="pill solid" onClick={() => setPlaying((v) => !v)}>{playing ? 'Pause' : t >= n || t <= 0 ? 'Play the move' : 'Play on'}</button>
          <button type="button" className="pill icon" onClick={() => step(-1)} aria-label="One touch back" disabled={t <= 0}>‹</button>
          <input type="range" className="scrub" min={0} max={n} step={0.01} value={t} aria-label="Through the move" aria-valuetext={t >= n ? 'The goal' : `Touch ${at + 1} of ${n}, ${g.e[at][1]}`}
            onKeyDown={(e) => {
              const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
              if (d) { e.preventDefault(); step(d); }
            }} onChange={(e) => go(Number(e.target.value))} />
          <button type="button" className="pill icon" onClick={() => step(1)} aria-label="One touch on" disabled={t >= n}>›</button>
        </div>
      )}
      <p className="vs-read" aria-live={playing ? 'off' : 'polite'}><b>{who(at)}</b> <span className="muted">{read(g.e, at)}</span></p>
    </>
  );
}
