/**
 * A player's page (Inchstone, 2026-12-16): everything the panel has
 * (OutPanel.tsx, whose parts these are), with the room to read it. The seven
 * scores stand open, each on a line with everyone in the position and its
 * parts beside it; the season answers the pitch next to it; their chances and
 * the goals they were in, which lived on other pages, are here as well.
 * On a phone the same things come one after another.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Shot } from '../data.ts';
import type { Ranked } from '../model.ts';
import type { LensId, OutData } from '../out.ts';
import { lensOf, loadShots, outMeasure, SKILLS } from '../out.ts';
import { GoalMoves } from '../charts/GoalMoves.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import { HeatSeatSwitch } from '../charts/stand/seat.tsx';
import { Measure } from '../charts/kit.tsx';
import { Season, useGames, useRun, WhichMatches } from '../charts/matches.tsx';
import { MiniStrip } from '../charts/MiniStrip.tsx';
import { isHeld, putDown } from '../spatial/core/carry.ts';
import { Bust } from './Bust.tsx';
import { ChanceMap } from './ChanceMap.tsx';
import { CopyLink } from './Focus.tsx';
import { Tag } from './OutBoard.tsx';
import { Around, Facts, FewNote, matchBy, one, Parts, pctOn, Place, placedIn, ScoreRows, Shape, ticksOn, Where } from './OutPanel.tsx';
import { LeagueTag, ord, say, useNarrow } from './primitives.tsx';
import { ShotMap } from './ShotMap.tsx';
import { NameHead } from './NameHead.tsx';
import { Later } from './Later.tsx';

type Board = readonly Ranked[];
/** The numbers behind their chances: how many, how good, and what came of them. */
const CHANCES = ['npx90', 'nsh90', 'xps', 'big', 'gls', 'gmx'];

function ScoreLine({ p, board, l, by, setBy, onSelect }: { p: Ranked; board: Board; l: (typeof SKILLS)[number]; by: LensId; setBy: (l: LensId) => void; onSelect: (key: string) => void }) {
  const ticks = useMemo(() => ticksOn(board, l.i), [board, l.i]);
  const v = p.o!.s[l.i];
  const pct = pctOn(board, p, l.i);
  return (
    <li className={by === l.id ? 'on' : undefined}>
      <div className="sl-name">
        <h4>{l.name}</h4>
        {by === l.id ? <span className="sl-by">the score chosen above</span> : <button type="button" className="link sl-by" onClick={() => setBy(l.id)} aria-label={`Rank everyone by ${l.name.toLowerCase()}`}>Rank by this</button>}
      </div>
      <p className="sl-v num">{one(v)}</p>
      <div className="sl-strip"><Measure>{(w) => <MiniStrip w={w} ticks={ticks} f={(x) => x.toFixed(1)} label={l.name} mark={v} markLabel={p.name} dom={[0, 10]} onSelect={(key) => key !== p.key && onSelect(key)} />}</Measure></div>
      <p className="sl-p num">{Number.isFinite(pct) ? ord(Math.round(pct)) : '—'}<span className="sr"> percentile</span></p>
      <div className="sl-parts"><Parts p={p} i={l.i} /></div>
    </li>
  );
}

function Chances({ p, board, many, onSelect }: { p: Ranked; board: Board; many: string; onSelect: (key: string) => void }) {
  const o = p.o!;
  const [shots, setShots] = useState<{ key: string; list: Shot[] | null | 'failed' } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let on = true;
    const keep = (list: Shot[] | null | 'failed') => { if (on) setShots({ key: p.key, list }); };
    loadShots(o).then(keep, () => keep('failed'));
    return () => { on = false; };
  }, [p.key, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const [look, setLook] = useLook('shots');
  const got = shots?.key === p.key ? shots.list : undefined;
  const list = Array.isArray(got) ? got : null;
  const Shown = look === 'heat' ? ChanceMap : ShotMap;
  const lines = useMemo(() => CHANCES.map(outMeasure).filter((m) => Number.isFinite(m.get(p))).map((m) => {
    const ticks = board.filter((r) => Number.isFinite(m.get(r))).map((r) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, v: m.get(r) }));
    const v = m.get(p);
    return { m, v, ticks, place: 1 + ticks.filter((t) => t.v > v).length };
  }), [board, p]);
  return (
    <section className="plate pad reveal pf-chances" aria-labelledby="pf-chances">
      <header className="look-head">
        <h3 id="pf-chances" className="ctitle">{look === 'heat' ? <>Where their <em>chances come</em></> : <>The season’s <em>shots</em></>}</h3>
        {list && list.length > 0 && <LookSwitch look={look} set={setLook} dots="Shots" label="Draw the shots as" />}
      </header>
      <div className="pf-chances-grid">
        <div>
          {got === undefined && <p className="hint">Loading the shots…</p>}
          {got === null && <p className="hint">They have not had a shot this season.</p>}
          {got === 'failed' && <p className="hint">Their shots did not load. <button type="button" className="link" onClick={() => { setShots(null); setTurn((t) => t + 1); }}>Try again</button></p>}
          {list && <Measure>{(w) => <Shown key={p.key} shots={list} width={w} />}</Measure>}
        </div>
        {lines.length > 0 && (
          <div>
            <h4 className="kicker">Against other {many}</h4>
            <ul className="numlines">
              {lines.map(({ m, v, ticks, place }) => (
                <li key={m.id}>
                  <span className="l">{m.label}</span>
                  <span className="v num">{m.f(v)}</span>
                  <span className="pl num">{p.few ? '' : `${ord(place)} of ${ticks.length}`}</span>
                  <Measure className="nl-strip">{(w) => <MiniStrip w={w} ticks={ticks} f={m.f} label={m.label} mark={v} markLabel={p.name} onSelect={(key) => key !== p.key && onSelect(key)} />}</Measure>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** Opened from a card or a row (views/OutOverview.tsx), the page's heading starts from where they were on it. */
function useCarried() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !isHeld('player')) return;
    el.dataset.carried = '';
    // a frame on: the window has been put at the top by then, and nothing has been painted
    const id = requestAnimationFrame(() => {
      const find = (s: string) => el.querySelector(s);
      if (!putDown('player', { card: find('.pf-who'), face: find('.pf-id .bust'), name: find('#pf-name'), score: find('.pf-id .big .num') }, { words: ['name', 'score'], surface: 'card' })) delete el.dataset.carried;
    });
    return () => cancelAnimationFrame(id);
  }, []);
  return ref;
}

export function OutFocus({ p, board, field, out, by, setBy, onSelect, onCompare, onFinishing, onGoals, onProfile }: {
  p: Ranked;
  /** Their own position in order of the score chosen; it leaves out whoever has none. */
  board: Board;
  /** Everyone in it, whichever score is chosen: what the rest of the page is measured against. */
  field: Board; out: OutData; by: LensId; setBy: (l: LensId) => void;
  onSelect: (key: string) => void; onCompare: (key: string) => void; onFinishing: (key: string) => void; onGoals: (key: string) => void; onProfile: (pid: number) => void;
}) {
  const narrow = useNarrow();
  const carried = useCarried();
  const o = p.o!;
  const role = out.roles[o.role];
  const games = useGames(o.pid);
  const r = useRun(games, p.key);
  const [look, setLook] = useLook('played');
  const mBy = matchBy(by);
  // someone followed through the goals is followed there: the page stays on whose it is
  const [follow, setFollow] = useState(p.key);
  useEffect(() => setFollow(p.key), [p.key]);
  const near = board.some((x) => x.key === p.key) && board.length > 1;
  const single = role.many.slice(0, -1);
  let i = 0;
  const step = () => ({ '--i': i++ } as React.CSSProperties);
  const shape = (
    <section className="plate pad pf-shape reveal" style={step()} aria-labelledby="pf-shape">
      <h3 id="pf-shape" className="ctitle">Their <em>shape</em></h3>
      <Measure>{(w) => <Shape p={p} board={field} many={role.many} size={Math.max(200, Math.min(300, w - 92))} />}</Measure>
    </section>
  );
  const around = near && (
    <section className="plate pad pf-near reveal" style={step()} aria-labelledby="pf-near">
      <Around p={p} board={board} by={by} onSelect={onSelect} each={4} h={<h3 id="pf-near" className="ctitle">Around <em>them</em></h3>} />
    </section>
  );
  const six = (
    <section className="plate pad reveal" style={step()} aria-labelledby="pf-six">
      <h3 id="pf-six" className="ctitle">Against other <em>{role.many}</em></h3>
      {narrow ? <ScoreRows p={p} board={field} by={by} setBy={setBy} onSelect={onSelect} /> : (
        <>
          <p className="cguide">5 is the position’s average, and the gold dot is {p.name}. Every tick is another of the {role.many}: point at one to name it, press it to open them. On the right is what each score is made of, how much each part counts, and the percentile on it.</p>
          <ul className="scorelines">
            {SKILLS.map((l) => <ScoreLine key={l.id} p={p} board={field} l={l} by={by} setBy={setBy} onSelect={onSelect} />)}
          </ul>
        </>
      )}
    </section>
  );
  return (
    <article ref={carried} className="focus" aria-label={`${p.name}, player page`}>
      <div className={`pf-top${near ? '' : ' alone'}`}>
        <header className="plate pad pf-who reveal" style={step()}>
          <div className="pf-id">
            <Bust pid={o.pid} name={p.name} />
            <div className="pf-name">
              <p className="kicker">{p.few ? `${single}, not ranked` : <>Scored among <span>{role.many}</span></>}</p>
              <NameHead id="pf-name" tabIndex={-1} name={p.name} />
              <p className="sub"><Tag r={p} />{p.squad} · <LeagueTag league={p.league} /></p>
            </div>
            <div className="big"><span className="num">{say(p)}</span><span className="kicker">{by === 'fin' ? 'FES' : lensOf(by).name}</span></div>
          </div>
          <Place p={p} many={role.many} by={by} />
          {p.few && <p className="few-note"><FewNote p={p} /></p>}
          <Facts p={p} board={field} />
          <div className="panel-actions">
            <button type="button" className="pill solid" onClick={() => onCompare(p.key)}>Compare with…</button>
            {Number.isFinite(o.c.fes) && <button type="button" className="pill" onClick={() => onFinishing(p.key)}>Their finishing</button>}
            <CopyLink />
          </div>
        </header>
        {!narrow && shape}
        {!narrow && around}
      </div>

      <Later now={!narrow} turn={0}>{six}</Later>
      {narrow && <Later turn={1}>{shape}</Later>}

      <Later now={!narrow} turn={2} tall={620}><div className={`pf-two${games && !games.length ? ' one' : ''}`}>
        <section className="plate pad reveal" style={step()} aria-labelledby="pf-where">
          <header className="look-head">
            <h3 id="pf-where" className="ctitle">Where they <em>play</em></h3>
            {placedIn(games) > 1 && <div className="ctools">{look === 'heat' && <HeatSeatSwitch />}<LookSwitch look={look} set={setLook} label="Draw where they play as" /></div>}
          </header>
          <Where p={p} games={games} look={look} by={mBy} hot={r.hot} setHot={r.setHot} on={r.whole ? undefined : r.on} />
        </section>
        {(!games || games.length > 0) && <section className="plate pad reveal" style={step()} aria-labelledby="pf-match">
          <header className="look-head">
            <h3 id="pf-match" className="ctitle">Match by <em>match</em></h3>
            {!!games?.length && <WhichMatches r={r} />}
          </header>
          {games ? <Season games={games} by={by} r={r} lead={p.name} hint="Choose some of the matches, or drag across the bars for a run of them, and the pitch follows." /> : <p className="hint">Loading the matches…</p>}
        </section>}
      </div></Later>

      <Later now={!narrow} turn={3} tall={520}><Chances p={p} board={field} many={role.many} onSelect={onSelect} /></Later>

      <Later now={!narrow} turn={4} tall={560}><section className="plate pad reveal pf-goals" aria-labelledby="pf-goals">
        <header className="look-head">
          <h3 id="pf-goals" className="ctitle">The goals they were <em>in</em></h3>
          <button type="button" className="pill" onClick={() => onGoals(follow)}>Open on the Goals page</button>
        </header>
        <p className="cguide">Every touch of the move that ended in a goal, in order, attacking to the right. Gold is {follow === p.key ? p.name : 'whoever is followed'}. Play it, stop at any touch, and follow anyone in it.</p>
        {follow !== p.key && <p className="hint">Following someone else in the moves. <button type="button" className="link" onClick={() => setFollow(p.key)}>Back to {p.name}</button></p>}
        <GoalMoves out={out} role={o.role} board={field} selected={follow} onSelect={setFollow} onPick={(pid) => setFollow(out.byPid.get(pid)?.key ?? p.key)} onProfile={follow === p.key ? undefined : onProfile} alone />
      </section></Later>

      {narrow && <Later turn={5}>{around}</Later>}
    </article>
  );
}
