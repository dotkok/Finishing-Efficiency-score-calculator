/**
 * The goals behind the goals: every touch of a move that ended in one. Find
 * anyone by name; play a move, drag through it, or go to any touch; follow a
 * team-mate from inside it; or lay a player's goals over each other and drag a
 * box to keep the ones that passed through it.
 *
 * 2026-12-15, after real use. Whoever is chosen is who is shown: a position,
 * league or minutes filter moves the list of who builds goals, never the
 * player on the map, and the page says so. Anyone in the five leagues can be
 * found, with a score or without. Every goal a player scored is here, from
 * its whole move where that is published and from the shot alone where it is
 * not; whatever is counted and not drawn is said in as many words.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import type { Goal, Goals, OutData, OutRow, Person } from '../out.ts';
import { loadGoals, loadOthers, loadStruck, personOf, sameGoal } from '../out.ts';
import { readTier } from '../theme/quality.ts';
import type { Option } from '../ui/Picker.tsx';
import { Combo } from '../ui/Picker.tsx';
import { Segmented } from '../ui/primitives.tsx';
import { Measure, Tip } from './kit.tsx';
import type { Zone } from './field.tsx';
import { Field, fieldH, px, py, useBox } from './field.tsx';
import { setHot, useHot } from './link.ts';
import { MoveKey, MovePitch } from './MovePitch.tsx';
import type { Frame } from './moves.ts';
import { closeFrame, crowded, dOf, layout, read, throughZone, trail, wholeFrame } from './moves.ts';

type Part = 'move' | 'assist' | 'goal';
type Kind = 'all' | Part;
type Lens = 'auto' | 'whole' | 'close';
const PARTS: Part[] = ['move', 'assist', 'goal'];
const KIND: Record<Part, string> = { move: 'In the move', assist: 'Assisted', goal: 'Scored' };
const SAID: Record<Part, string> = { move: 'helped to build', assist: 'assisted', goal: 'scored' };
const partOf = (g: Goal, pid: number): Part => (g.s === pid ? 'goal' : g.a === pid ? 'assist' : 'move');
/** Which goal to open on: the longest move they only helped to build; one told by its shot alone comes last. */
const weigh = (g: Goal, pid: number) => (g.only ? -50 : 0) + (partOf(g, pid) === 'move' ? 100 : 0) + g.e.length;
const goalKey = (g: Goal) => `${g.d}|${g.m}|${g.s}|${g.e.length}|${g.e[0][2]}|${g.e[0][3]}`;

const dayText = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const single = (many: string) => many.slice(0, -1);
const count = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const touches = (g: Goal) => (g.only === 'pen' ? 'penalty' : g.only ? 'shot only' : `${g.e.length} ${g.e.length === 1 ? 'touch' : 'touches'}`);
const listed = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');
const num = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? v : 0);
/** Goals they had a hand in, penalties included. */
const handIn = (r: OutRow) => r.c.gm + r.c.ga + Math.max(r.c.gs, num(r.c.gls));

/** The moves, once; with a way to ask again when the season's copy did not answer. */
function useGoals() {
  const [data, setData] = useState<Goals | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true;
    setFailed(false);
    loadGoals().then((d) => { if (on) setData(d); }, () => { if (on) setFailed(true); });
    return () => { on = false; };
  }, [turn]);
  return { data, failed, again: () => setTurn((k) => k + 1) };
}
/** One player's goals, newest first: the published moves they touched, then their other goals from the shot alone. */
function useMine(who: Person, data: Goals | null) {
  const [struck, setStruck] = useState<{ pid: number; goals: Goal[]; failed: boolean } | null>(null);
  const { pid } = who;
  useEffect(() => {
    let on = true;
    loadStruck(who).then((goals) => { if (on) setStruck({ pid, goals, failed: false }); }, () => { if (on) setStruck({ pid, goals: [], failed: true }); });
    return () => { on = false; };
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  const got = struck?.pid === pid ? struck : null;
  const goals = useMemo(() => {
    const whole = (data?.goals ?? []).filter((g) => g.e.some((t) => t[0] === pid));
    const left = (got?.goals ?? []).filter((g) => !whole.some((w) => sameGoal(w, g)));
    return [...whole, ...left].sort((x, y) => y.d.localeCompare(x.d) || y.m - x.m);
  }, [data, pid, got]);
  return { goals, ready: !!got, failed: !!got?.failed };
}

export function GoalMoves({ out, role, board, selected, onSelect, onPick, onProfile, onCompare, finder }: {
  out: OutData; role: number;
  /** The players in view: who builds goals is ranked among them. */
  board: readonly Ranked[];
  selected: string | null;
  /** Choose someone by their key, leaving the filters alone. */
  onSelect: (k: string) => void;
  /** Choose anyone who has scores: the filters move to where they are. */
  onPick: (pid: number) => void;
  onProfile?: (pid: number) => void;
  onCompare?: (pid: number) => void;
  /** This is the page's own search. */
  finder?: boolean;
}) {
  const { data, failed, again } = useGoals();
  const [mode, setMode] = useState<'one' | 'all'>('one');
  const [lens, setLens] = useState<Lens>('auto');
  /** The goal on show when someone in it was followed: it stays on show for them. */
  const [from, setFrom] = useState<Goal | null>(null);
  const [others, setOthers] = useState<Person[] | 'asked' | 'failed' | null>(null);
  const look = () => {
    if (others !== null && others !== 'failed') return;
    setOthers('asked');
    loadOthers(out).then(setOthers, () => setOthers('failed'));
  };
  // whoever is chosen, in view or not; someone without scores is in the longer list
  const scored = selected ? out.byKey.get(selected) : undefined;
  const lost = !!selected && !scored;
  useEffect(() => { if (lost) look(); }, [lost]); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen: Person | null = useMemo(() => (scored ? personOf(scored) : lost && Array.isArray(others) ? others.find((p) => p.key === selected) ?? null : null), [scored, lost, others, selected]);
  const waiting = lost && !chosen && (others === null || others === 'asked');
  // with nobody chosen, whoever in view built most, from those whose moves are kept
  const first: Person | null = useMemo(() => {
    const by = [...board].sort((x, y) => y.o!.c.gm - x.o!.c.gm);
    const r = by.find((x) => data?.lead.has(x.o!.pid)) ?? by[0];
    return r ? personOf(r.o!) : null;
  }, [board, data]);
  const who = chosen ?? (waiting ? null : first);

  const options: Option[] = useMemo(() => {
    const mine = out.rows.map((r) => ({ r, n: handIn(r) })).sort((x, y) => y.n - x.n || x.r.name.localeCompare(y.r.name))
      .map(({ r, n }) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, tail: n ? count(n, 'goal') : 'none yet' }));
    const rest = Array.isArray(others) ? others.map((p) => ({ key: p.key, name: p.name, sub: `${p.squad} · ${p.keeper ? 'goalkeeper' : 'under 450 minutes'}`, tail: p.goals ? `${p.goals} scored` : undefined })) : [];
    return [...mine, ...rest];
  }, [out, others]);
  const choose = (k: string) => {
    const r = out.byKey.get(k);
    setFrom(null);
    if (r) onPick(r.pid);
    else onSelect(k);
  };
  const follow = (pid: number, g: Goal) => {
    setFrom(g);
    if (out.byPid.has(pid)) {
      onPick(pid);
      return;
    }
    // no scores, so no row: the longer list knows them
    loadOthers(out).then((all) => {
      setOthers(all);
      const p = all.find((q) => q.pid === pid);
      if (p) onSelect(p.key);
    }, () => setOthers('failed'));
  };

  if (!data) {
    return failed ? <p className="hint">The goals did not load. <button type="button" className="link" onClick={again}>Try again</button></p>
      : <p className="hint">Loading the goals…</p>;
  }
  const many = out.roles[role].many;
  const own = chosen?.row ? out.roles[chosen.row.role].many : '';
  const away = !!chosen?.row && !board.some((r) => r.key === chosen.key);
  return (
    <>
      <div className="cctl gm-ctl">
        <Combo id="gm-who" label="Whose goals" options={options} onChange={choose} onOpen={look} finder={finder} placeholder="Type any player’s name" among="in the five leagues"
          value={who ? { key: chosen ? who.key : '', name: who.name, sub: '' } : null /* shown, but nobody's choice yet: it can still be chosen */}
          busy={others === 'asked'} note={others === 'asked' ? 'Looking through everyone else…' : others === 'failed' ? 'The players without a score could not be fetched.' : undefined} />
        <Segmented label="Show" value={mode} onChange={setMode} options={[{ value: 'one', label: 'One goal' }, { value: 'all', label: 'All together' }]} />
      </div>
      <div className="gm-say" aria-live="polite">
        {waiting && <p className="hint">Looking for them…</p>}
        {lost && !chosen && !waiting && <p className="hint">{others === 'failed' ? 'The player asked for could not be looked up just now' : 'The player asked for is not in this season’s five leagues'}{first ? `, so here is ${first.name}.` : '.'}</p>}
        {!selected && first && <p className="hint">Nobody is chosen yet, so this is {first.name}, who built most of the {many} in view. Type any name above.</p>}
        {away && (
          <p className="hint gm-away">
            {chosen!.row!.role !== role ? <>{chosen!.name} plays with the {own}, so is not among the {many} in view. You chose them, so they stay. </>
              : <>{chosen!.name} is outside the leagues or minutes chosen above. You chose them, so they stay. </>}
            <button type="button" className="link" onClick={() => onPick(chosen!.pid)}>{chosen!.row!.role !== role ? `Show the ${own}` : 'Bring them into view'}</button>
            {first && <> · <button type="button" className="link" onClick={() => choose(first.key)}>Switch to {first.name}, who built most here</button></>}
          </p>
        )}
      </div>
      {who ? <Player key={who.pid} who={who} out={out} data={data} mode={mode} setMode={setMode} lens={lens} setLens={setLens} from={from} onFollow={follow} onProfile={onProfile} onCompare={onCompare} />
        : !waiting && <p className="hint">Nobody fits these filters. Type a name above, or widen them.</p>}
      {board.length > 0 && (
        <>
          <h4 className="kicker gm-h" aria-level={finder ? 2 : 4}>Who builds them</h4>
          <Builders board={board} role={many} selected={who?.key ?? ''} onSelect={(k) => { setFrom(null); onSelect(k); }} />
        </>
      )}
    </>
  );
}

/** Everything about one player's goals. Mounted afresh for each, so nothing chosen for the last one lingers. */
function Player({ who, out, data, mode, setMode, lens, setLens, from, onFollow, onProfile, onCompare }: {
  who: Person; out: OutData; data: Goals; mode: 'one' | 'all'; setMode: (m: 'one' | 'all') => void; lens: Lens; setLens: (l: Lens) => void;
  from: Goal | null; onFollow: (pid: number, g: Goal) => void; onProfile?: (pid: number) => void; onCompare?: (pid: number) => void;
}) {
  const { pid, name, row } = who;
  const { goals: mine, ready, failed } = useMine(who, data);
  const [kind, setKind] = useState<Kind>('all');
  const [zone, setZone] = useState<Zone | null>(null);
  const [cur, setCur] = useState<Goal | null>(from);
  const drawn = (k: Part) => mine.filter((g) => partOf(g, pid) === k).length;
  // what is counted for them, over every goal of the season; never fewer than are here to be seen
  const n: Record<Part, number> = {
    move: Math.max(num(row?.c.gm), drawn('move')), assist: Math.max(num(row?.c.ga), drawn('assist')), goal: Math.max(num(row?.c.gs), num(row?.c.gls), drawn('goal')),
  };
  const total = n.move + n.assist + n.goal;
  const kindly = useMemo(() => mine.filter((g) => kind === 'all' || partOf(g, pid) === kind), [mine, kind, pid]);
  const shown = useMemo(() => (zone ? kindly.filter((g) => throughZone(g.e, zone)) : kindly), [kindly, zone]);
  const best = useMemo(() => [...shown].sort((x, y) => weigh(y, pid) - weigh(x, pid))[0] ?? null, [shown, pid]);
  // the goal on show stays on show for as long as the choices above still hold it
  const g = (cur && (shown.find((x) => x === cur) ?? shown.find((x) => sameGoal(x, cur)))) || best;
  const open = (x: Goal) => {
    setCur(x);
    setMode('one');
  };
  // its place in the list is kept in sight, without moving the page
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current;
    const el = b?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!b || !el) return;
    const [p, q] = [b.getBoundingClientRect(), el.getBoundingClientRect()];
    if (q.left < p.left || q.right > p.right) b.scrollLeft += q.left - p.left - 12;
    if (q.top < p.top || q.bottom > p.bottom) b.scrollTop += q.top - p.top - 12;
  }, [g, kind, zone]);

  const alone = mine.filter((x) => x.only === 'shot').length;
  const pens = mine.filter((x) => x.only === 'pen').length;
  const gone = PARTS.map((k) => [k, n[k] - drawn(k)] as const).filter(([k, v]) => v > 0 && (k !== 'goal' || ready));
  const unseen = Math.max(0, num(row?.c.a) - num(row?.c.ga));
  const shared = drawn('move') + drawn('assist') > 0;
  return (
    <>
      <div className="cctl gm-ctl gm-part">
        {total > 0 && <Segmented label={`${name}’s part in the goal`} value={kind} onChange={setKind}
          options={[{ value: 'all', label: `All ${total}` }, ...PARTS.map((k) => ({ value: k, label: `${KIND[k]} ${n[k]}`, disabled: !n[k] }))]} />}
        {row && (onProfile || onCompare) && (
          <span className="gm-go">
            {onProfile && <button type="button" className="link" onClick={() => onProfile(pid)}>Their profile</button>}
            {onCompare && <button type="button" className="link" onClick={() => onCompare(pid)}>Compare them</button>}
          </span>
        )}
      </div>
      <div className="gm-notes">
        {gone.length > 0 && <p className="hint"><b>Counted, not drawn:</b> {listed(gone.map(([k, v]) => `${count(v, 'goal')} they ${SAID[k]}`))}. Inchstone keeps whole moves for {data.lead.size} leading players so far{data.lead.has(pid) ? ', and a few of theirs are missing from today’s copy.' : shared ? `; ${name} is not one of them, and the moves here are ones they shared with someone who is.` : `, and ${name} is not one of them.`}</p>}
        {alone > 0 && <p className="hint">{alone === 1 ? 'One goal they scored is' : `${alone} goals they scored are`} drawn from the shot alone: the move before {alone === 1 ? 'it' : 'them'} is not kept.</p>}
        {pens > 0 && <p className="hint">{pens === 1 ? 'One was a penalty, which has' : `${pens} were penalties, which have`} no move before the kick.</p>}
        {unseen > 0 && <p className="hint">{unseen === 1 ? 'One more assist of theirs has' : `${unseen} more assists of theirs have`} no touch in the feed’s record of the move, so {unseen === 1 ? 'it is' : 'they are'} not in these counts.</p>}
        {!row && <p className="hint">{who.keeper ? 'Inchstone scores outfield players only' : 'Inchstone scores players from 450 minutes'}, so {name}’s part in other people’s goals is not counted here.{mine.length > 0 && ' What can be drawn is below.'}</p>}
        {failed && <p className="hint">Their own shots did not load, so some goals may be missing here.</p>}
        {zone && <p className="hint gm-zone" aria-live="polite"><b>{shown.length} of {kindly.length}</b> passed through the box you drew. <button type="button" className="link" onClick={() => setZone(null)}>Show them all</button></p>}
      </div>
      {!mine.length ? (
        <div className="gm-none">
          {!ready ? <p className="hint">Loading their goals…</p> : total ? (
            <>
              <p className="gm-none-n"><span className="num">{total}</span> {total === 1 ? `goal with ${name} in it. Its move is not kept.` : `goals with ${name} in them. None of the moves is kept.`}</p>
              <span className="stack gm-side-bar" aria-hidden="true">{ROWS.map((q) => <i key={q.k} style={{ width: `${(n[q.part] / total) * 100}%`, background: q.fill }} />)}</span>
              <p className="hint">{listed(PARTS.filter((k) => n[k]).map((k) => `${n[k]} ${SAID[k]}`))}. They count in “Who builds them”.</p>
            </>
          ) : <p className="hint">{row ? `${name} has not touched the ball in a move to a goal this season.` : `No goal here has a touch of ${name}’s on record.`}</p>}
        </div>
      ) : (
        <div className="gm-grid">
          <div className="gm-list" role="group" aria-label={`${name}’s goals`} ref={box}>
            {shown.map((x) => {
              const k = partOf(x, pid);
              return (
                <button key={goalKey(x)} type="button" aria-pressed={mode === 'one' && g === x} onClick={() => open(x)}>
                  <span>{x.o ? `Against ${x.o}` : `For ${x.t}`}<span className="club">{dayText(x.d)}, {x.m}′ · {touches(x)}</span></span>
                  <span className={`num${k === 'move' ? ' gold' : ''}`}>{KIND[k]}</span>
                </button>
              );
            })}
            {!shown.length && <p className="hint">{zone ? 'None of their goals passed through that box.' : 'Counted, but none is drawn.'}</p>}
          </div>
          <div className="gm-map">
            {mode === 'all' ? <AllGoals goals={shown} pid={pid} zone={zone} setZone={setZone} onOpen={open} />
              : g ? <OneGoal key={goalKey(g)} g={g} who={who} out={out} lens={lens} setLens={setLens} onFollow={onFollow} />
                : <p className="gm-none hint">{zone ? 'Nothing passed through that box.' : 'These are counted above, and their moves are not kept, so there is nothing to draw.'}</p>}
          </div>
        </div>
      )}
    </>
  );
}

function OneGoal({ g, who, out, lens, setLens, onFollow }: {
  g: Goal; who: Person; out: OutData; lens: Lens; setLens: (l: Lens) => void; onFollow: (pid: number, g: Goal) => void;
}) {
  const n = g.e.length;
  /** Where the move has got to: touch k at k, the goal at n. */
  const [t, setT] = useState(n);
  const [playing, setPlaying] = useState(false);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    const still = readTier() !== 'full';
    const show = (v: number) => setT(still ? Math.floor(v + 1e-6) : v);
    let id = 0;
    let before = performance.now();
    let now = t >= n ? 0 : t;
    show(now);
    const step = (ms: number) => {
      now = Math.min(n, now + (Math.max(0, ms - before) / 1000) * 1.15);
      before = ms;
      show(now);
      if (now >= n) setPlaying(false);
      else id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (v: number) => {
    setPlaying(false);
    setT(Math.max(0, Math.min(n, v)));
  };
  const step = (d: number) => go(d > 0 ? Math.floor(t + 1e-6) + 1 : Math.ceil(t - 1e-6) - 1);
  const at = Math.min(n - 1, Math.floor(t + 1e-6));
  const resting = Math.abs(t - Math.round(t)) < 1e-6 && t < n;
  const k = over ?? at;
  const full = (pid: number) => out.byPid.get(pid)?.name ?? g.e.find((q) => q[0] === pid)?.[1] ?? '';
  const now = g.e[k];
  return (
    <>
      <p className="gm-which"><b>{g.t}{g.o ? ` against ${g.o}` : ''}</b>, {dayText(g.d)}, {g.m}′. <span className="muted">{g.only === 'pen' ? `A penalty, scored by ${full(g.s)}.` : `Scored by ${full(g.s)}${g.a && full(g.a) ? `, from ${full(g.a)}` : ''}.`}</span></p>
      <Measure>{(w) => {
        const whole = wholeFrame(w);
        const close = closeFrame(w, g.e);
        // unless told otherwise, as near as the move needs: on a phone, or where touches would cover each other
        const want = lens === 'auto' ? (w < 520 || crowded(g.e, whole) ? 'close' : 'whole') : lens;
        const f = want === 'close' && close ? close : whole;
        const L = layout(g.e, f);
        return (
          <>
            <MovePitch g={g} f={f} t={t} gold={(p) => p === who.pid} hot={over ?? (resting ? at : null)} onHot={setOver} onPress={go} scored={t >= n}
              label={`${g.t}${g.o ? ` against ${g.o}` : ''}, ${g.m} minutes: ${g.e.map((q, j) => `${j + 1}, ${q[1]}, ${read(g.e, j)}`).join('; ')}.`}>
              {over !== null && (
                <Tip x={L.nodes[over].x} y={L.nodes[over].y} w={w}>
                  <p className="tip-name">{full(g.e[over][0])}</p>
                  <p className="tip-nums num">{over + 1} of {n} · {read(g.e, over)}</p>
                  <p className="tip-sub">Press to stop the move here</p>
                </Tip>
              )}
            </MovePitch>
            <div className="mv-under">
              <MoveKey g={g} name={`${who.name}’s touches`} off={L.nodes.some((q) => q.off)} />
              {close && (
                <div className="mv-lens">
                  <Where f={f} />
                  <Segmented label="How much of the pitch" value={f.close ? 'close' : 'whole'} onChange={setLens} options={[{ value: 'whole', label: 'Whole pitch' }, { value: 'close', label: 'Close up' }]} />
                </div>
              )}
            </div>
          </>
        );
      }}</Measure>
      <div className="replay-row gm-play">
        <button type="button" className="pill solid" onClick={() => setPlaying((v) => !v)}>{playing ? 'Pause' : t >= n || t <= 0 ? 'Play the move' : 'Play on'}</button>
        <button type="button" className="pill icon" onClick={() => step(-1)} aria-label="One touch back" disabled={t <= 0}>‹</button>
        <input type="range" className="scrub" min={0} max={n} step={0.01} value={t} aria-label="Through the move" aria-valuetext={t >= n ? 'The goal' : `Touch ${at + 1} of ${n}, ${g.e[at][1]}`}
          onKeyDown={(e) => {
            const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            step(d);
          }}
          onChange={(e) => go(Number(e.target.value))} />
        <button type="button" className="pill icon" onClick={() => step(1)} aria-label="One touch on" disabled={t >= n}>›</button>
      </div>
      <div className="mv-now">
        <p className="vs-read" aria-live={playing ? 'off' : 'polite'}><b>{full(now[0])}</b> <span className="muted">{read(g.e, k)}</span></p>
        {now[0] !== who.pid && <button type="button" className="link" onClick={() => onFollow(now[0], g)}>Follow {full(now[0])}’s goals</button>}
      </div>
      {n > 1 && (
        <ol className="mv-steps" aria-label="The move, touch by touch">
          {g.e.map((q, j) => (
            <li key={j}>
              <button type="button" aria-pressed={j === at && t < n} className={`${q[0] === who.pid ? 'me' : ''}${over === j ? ' hot' : ''}`.trim() || undefined} onClick={() => go(j)}
                onPointerEnter={(e) => { if (e.pointerType !== 'touch') setOver(j); }} onPointerLeave={() => setOver(null)}>
                <i className="num" aria-hidden="true">{j + 1}</i><span className="n">{q[1]}<span className="club">{read(g.e, j)}</span></span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
/** Which part of the pitch the close-up is. */
function Where({ f }: { f: Frame }) {
  const [w, h] = [52, 34];
  const u = w / 105;
  const [x0, y0] = [Math.max(0, (-f.ox / f.s) * u), Math.max(0, (-f.oy / f.s) * u)];
  const [x1, y1] = [Math.min(w, ((f.w - f.ox) / f.s) * u), Math.min(h, ((f.h - f.oy) / f.s) * u)];
  return (
    <svg className="mv-where" width={w} height={h} aria-hidden="true">
      <rect x={0.5} y={0.5} width={w - 1} height={h - 1} /><line x1={w / 2} x2={w / 2} y1={0} y2={h} />
      {f.close && <rect className="at" x={x0 + 1} y={y0 + 1} width={Math.max(4, x1 - x0 - 2)} height={Math.max(4, y1 - y0 - 2)} />}
    </svg>
  );
}

type AllProps = { goals: readonly Goal[]; pid: number; zone: Zone | null; setZone: (z: Zone | null) => void; onOpen: (g: Goal) => void; tone?: 'a' | 'b'; open?: string };
function AllGoals(p: AllProps) {
  return <Measure>{(w) => <AllPitch w={w} {...p} />}</Measure>;
}
function AllPitch({ w, goals, pid, zone, setZone, onOpen, tone = 'a', open = 'watch it' }: AllProps & { w: number }) {
  const h = fieldH(w);
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const B = useBox(svg, (b) => setZone([(b[0] / w) * 100, (b[2] / w) * 100, 100 - (b[3] / h) * 100, 100 - (b[1] / h) * 100]));
  const id = useId().replace(/:/g, '');
  const finger = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  // each goal's way, bent like the passes in one goal
  const lines = useMemo(() => {
    const f: Frame = { w, h, s: w / 105, ox: 0, oy: 0, close: false };
    return goals.map((g) => trail(g.e, f));
  }, [goals, w, h]);
  const near = (e: React.PointerEvent | React.MouseEvent): number | null => {
    const [x, y] = B.at(e);
    let best = -1;
    let d = 14;
    lines.forEach((ps, i) => {
      for (let k = 0; k < ps.length - 1; k++) {
        const [p, q] = [ps[k], ps[k + 1]];
        const l2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 || 1;
        const u = Math.max(0, Math.min(1, ((x - p.x) * (q.x - p.x) + (y - p.y) * (q.y - p.y)) / l2));
        const m = Math.hypot(p.x + u * (q.x - p.x) - x, p.y + u * (q.y - p.y) - y);
        if (m < d) {
          d = m;
          best = i;
        }
      }
    });
    return best < 0 ? null : best;
  };
  const g = hover !== null ? goals[hover] ?? null : null;
  return (
    <div className="fchart move all">
      <svg ref={svg} width={w} height={h} role="img" aria-label={`${goals.length} goals laid over each other.`}
        onPointerDown={B.down} onPointerUp={B.up} onPointerCancel={B.up} onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => { if (!B.move(e)) setHover(near(e)); }}
        onClick={(e) => {
          if (B.wasDrag()) return;
          const i = near(e);
          if (i !== null) onOpen(goals[i]);
          else if (zone) setZone(null);
        }}>
        <Field w={w} />
        <defs>
          {lines.map((l, i) => {
            const [p, q] = [l[0], l[l.length - 1]];
            return <linearGradient key={i} id={`${id}g${i}`} gradientUnits="userSpaceOnUse" x1={p.x} y1={p.y} x2={q.x} y2={q.y}><stop offset="0" className="gs0" /><stop offset="1" className="gs1" /></linearGradient>;
          })}
        </defs>
        {lines.map((l, i) => <path key={i} className={g && hover === i ? 'way on' : g ? 'way dim' : 'way'} d={dOf(l)} stroke={`url(#${id}g${i})`} />)}
        {lines.map((l, i) => { const e = l[l.length - 1]; return <circle key={`e${i}`} className={`end${g && hover === i ? ' on' : g ? ' dim' : ''}`} cx={e.x} cy={e.y} r={2.5} />; })}
        {goals.map((x, i) => x.e.filter((t) => t[0] === pid).map((t, k) => <circle key={`${i}-${k}`} className={`touch me${tone === 'b' ? ' tb' : ''}${g && hover !== i ? ' next' : ''}`} cx={px(t[2], w)} cy={py(t[3], w)} r={4} />))}
        {zone && !B.box && <rect className="zoombox" x={px(zone[0], w)} y={py(zone[3], w)} width={px(zone[1] - zone[0], w)} height={py(zone[2], w) - py(zone[3], w)} />}
        {B.box && <rect className="zoombox" x={B.box[0]} y={B.box[1]} width={B.box[2] - B.box[0]} height={B.box[3] - B.box[1]} />}
      </svg>
      {g && (
        <Tip x={lines[hover!][0].x} y={lines[hover!][0].y} w={w}>
          <p className="tip-name">{g.o ? `Against ${g.o}` : dayText(g.d)}, {g.m}′</p>
          <p className="tip-nums num">{KIND[partOf(g, pid)]} · {touches(g)}</p>
          <p className="tip-sub">Press to {open}</p>
        </Tip>
      )}
      <p className="hint">{tone === 'b' ? 'The dots' : 'Gold dots'} are their own touches. {finger ? `Tap a line to ${open}.` : 'Point at a line to pick out one goal; drag a box to keep the ones that passed through it.'}</p>
    </div>
  );
}

/**
 * One player's goals laid over each other, for Compare: what they had a hand
 * in, counted for everyone, drawn where there is something to draw.
 */
export function GoalsSide({ r, tone, onOpen }: { r: Ranked; tone: 'a' | 'b'; onOpen: () => void }) {
  const { data, failed, again } = useGoals();
  const who = useMemo(() => personOf(r.o!), [r.o]);
  const { pid } = who;
  const { goals: mine, ready } = useMine(who, data);
  const c = r.o!.c;
  const [zone, setZone] = useState<Zone | null>(null);
  const shown = useMemo(() => (zone ? mine.filter((g) => throughZone(g.e, zone)) : mine), [mine, zone]);
  useEffect(() => setZone(null), [pid]);
  // counted as on the Goals page: their penalties too
  const n = { gm: c.gm, ga: c.ga, gs: who.goals };
  const total = n.gm + n.ga + n.gs;
  const whole = mine.filter((g) => !g.only).length;
  const alone = mine.length - whole;
  const left = Math.max(0, total - mine.length);
  return (
    <div className="gm-side">
      <p className="cmp-who"><i className={`k-${tone}`} />{r.name}</p>
      <dl className="gm-side-n">
        {ROWS.map((q) => <div key={q.k}><dt>{q.name}</dt><dd className="num">{n[q.k]}</dd></div>)}
      </dl>
      <span className="stack gm-side-bar" role="img" aria-label={`${total} goals with a hand in them: ${n.gm} in the move, ${n.ga} assisted, ${n.gs} scored`}>
        {ROWS.map((q) => <i key={q.k} style={{ width: `${(n[q.k] / Math.max(1, total)) * 100}%`, background: q.fill }} />)}
      </span>
      {failed && !data ? <p className="hint">The goals did not load. <button type="button" className="link" onClick={again}>Try again</button></p>
        : !data || (!mine.length && !ready) ? <p className="hint">Loading the goals…</p>
          : mine.length ? (
            <>
              <AllGoals goals={shown} pid={pid} zone={zone} setZone={setZone} onOpen={onOpen} tone={tone} open="watch their goals" />
              {zone && <p className="hint">{shown.length} of {mine.length} passed through there. <button type="button" className="link" onClick={() => setZone(null)}>Show them all</button></p>}
              {ready && whole < total && <p className="hint">Of the {total}, {listed([`${whole || 'none'} ${whole > 1 ? 'are' : 'is'} drawn whole`, ...(alone ? [`${alone} from the shot alone`] : []), ...(left ? [`${left} only counted, as ${left === 1 ? 'its move is' : 'their moves are'} not kept`] : [])])}.</p>}
            </>
          ) : <p className="hint gm-side-none">{total ? `Inchstone keeps whole moves for ${data.lead.size} leading players so far, so ${r.name}’s are counted above and not drawn.` : `${r.name} has not touched the ball in a move to a goal this season.`}</p>}
      <button type="button" className="pill" onClick={onOpen}>Watch {r.name}’s goals</button>
    </div>
  );
}

const ROWS: { k: 'gm' | 'ga' | 'gs'; part: Part; name: string; fill: string }[] = [
  { k: 'gm', part: 'move', name: 'In the move', fill: 'var(--gold)' }, { k: 'ga', part: 'assist', name: 'Assisted', fill: 'var(--ink-soft)' }, { k: 'gs', part: 'goal', name: 'Scored', fill: 'color-mix(in srgb, var(--ink) 30%, var(--paper-2))' },
];
type By = 'all' | 'gm' | 'ga' | 'gs';
const tally = (r: Ranked, k: By) => (k === 'all' ? r.o!.c.gm + r.o!.c.ga + r.o!.c.gs : r.o!.c[k]);
/** Counted for everyone in the position, whoever's moves can be drawn. */
function Builders({ board, role, selected, onSelect }: { board: readonly Ranked[]; role: string; selected: string; onSelect: (k: string) => void }) {
  const [by, setBy] = useState<By>('gm');
  const hot = useHot();
  const rows = useMemo(() => [...board].sort((x, y) => tally(y, by) - tally(x, by) || tally(y, 'all') - tally(x, 'all')).slice(0, 10), [board, by]);
  const max = Math.max(1, ...rows.map((r) => tally(r, 'all')));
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
              onPointerEnter={() => setHot(r.key)} onPointerLeave={() => setHot(null)} title={`${r.o!.c.gm} in the move, ${r.o!.c.ga} assisted, ${r.o!.c.gs} scored`}>
              <span className="num r">{i + 1}</span>
              <span className="n">{r.name}</span>
              <span className="stack" aria-hidden="true">{order.map((q) => <i key={q.k} style={{ width: `${(r.o!.c[q.k] / max) * 100}%`, background: q.fill }} />)}</span>
              <span className="num">{tally(r, by)}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="hint">Goals from open play with at least one touch on record, for all {role} in view.</p>
    </div>
  );
}
