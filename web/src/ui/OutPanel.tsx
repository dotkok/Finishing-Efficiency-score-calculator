/**
 * A player, opened (Inchstone): FES's player panel (PlayerPanel.tsx)
 * with every score in it. Press a score to see everyone on it and what it is
 * made of; the pitch shows where they were in each match, as dots or as heat.
 * Someone under 450 minutes opens here too: their numbers, how few minutes
 * they come from, and no rank.
 *
 * Its parts are shared: this is the narrow column the charts open beside
 * themselves, and OutFocus.tsx lays the same parts out on a page of their own.
 * `board` is always the player's own position, whatever the page is showing.
 */
import { useMemo, useState } from 'react';
import { NEED } from '../find.ts';
import type { Ranked } from '../model.ts';
import type { Game, LensId, OutData } from '../out.ts';
import { lensOf, PART_NAMES, PART_W, SKILLS } from '../out.ts';
import { Measure, median } from '../charts/kit.tsx';
import { MatchHeat, MatchSpots, SeasonSpot } from '../charts/field.tsx';
import type { Look } from '../charts/Heat.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import { HeatSeatSwitch } from '../charts/stand/seat.tsx';
import { GameTip, MATCH_LENSES, useGames } from '../charts/matches.tsx';
import { easeHot, setHot, useBeside, useHot } from '../charts/link.ts';
import { Strip } from '../charts/Strip.tsx';
import { Hex } from '../charts/WholePitch.tsx';
import { Bust } from './Bust.tsx';
import { Tag } from './OutBoard.tsx';
import { askNear, askPart, leave, peek, useCards } from './preview/peek.ts';
import { CloseButton, FesBar, LeagueTag, ord, say } from './primitives.tsx';
import { NameHead } from './NameHead.tsx';

export const one = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(1));
type Board = readonly Ranked[];

/** Their percentile on one of the seven scores, among their own position. */
export function pctOn(board: Board, p: Ranked, i: number) {
  const v = p.o!.s[i];
  if (v === null || v === undefined) return NaN;
  const all = board.map((r) => r.o!.s[i]).filter((x): x is number => x !== null && x !== undefined);
  return all.length > 1 ? (100 * all.filter((x) => x < v).length) / (all.length - 1) : NaN;
}
/** Each of the seven scores, read off a player; NaN where they have none. */
export const scoreOn = [0, 1, 2, 3, 4, 5, 6].map((i) => (r: Ranked) => r.o!.s[i] ?? NaN);
const TEN = [0, 10] as const;

/** Their place, or how far they are from having one. */
export function Place({ p, many, by }: { p: Ranked; many: string; by: LensId }) {
  const { min } = p.o!.c;
  if (p.few) {
    return (
      <div className="few-bar">
        <p className="rankline num">{Math.round(min)} of the {NEED} minutes a rank needs</p>
        <span className="track" aria-hidden="true"><span style={{ width: `${Math.min(100, (100 * min) / NEED)}%` }} /></span>
      </div>
    );
  }
  if (p.off) return <p className="rankline">{by === 'fin' && !Number.isFinite(p.fes) ? `Not placed: ten shots or fewer, too few for a Finishing score` : `Not placed: outside the minutes or leagues chosen on the board`}</p>;
  return <p className="rankline num">#{p.rank} of {p.of} {many} · {ord(Math.round(p.pct))} percentile</p>;
}
export const FewNote = ({ p }: { p: Ranked }) => <>{Math.round(p.o!.c.min)} minutes is too little to judge a player on, so every score here is pulled towards 5, the average. It shows what they have done so far, and nobody’s rank changes because of it.</>;

export function Facts({ p, board }: { p: Ranked; board: Board }) {
  const o = p.o!;
  // their best and their weakest, and what each is made of
  const asks = useCards('player-sides');
  const lead = (l: (typeof SKILLS)[number], words: string) => (
    <span className="lead">{asks ? <button type="button" onBlur={leave}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) peek.now({ kind: 'score', key: l.id, of: p, from: 'part', el: e.currentTarget.closest('ul')!, keyed: true }); }}>{words}</button> : words}</span>
  );
  const best = SKILLS.filter((l) => o.s[l.i] !== null && o.s[l.i] !== undefined).sort((a, b) => o.s[b.i]! - o.s[a.i]!);
  const built = o.c.gm + o.c.ga + o.c.gs;
  // the three counts leave penalties out; their list of goals does not, so the two are squared here
  const pens = (o.c.gls ?? 0) - o.c.gs;
  return (
    <ul className={`facts-list${asks ? ' carded' : ''}`}>
      {best[0] && <li {...(asks && askPart(best[0].id, undefined, p))}>{lead(best[0], `Best at ${best[0].name.toLowerCase()}`)}<span className="detail num">{one(o.s[best[0].i])}, {ord(Math.round(pctOn(board, p, best[0].i)))} percentile</span></li>}
      {best.length > 1 && <li {...(asks && askPart(best[best.length - 1].id, undefined, p))}>{lead(best[best.length - 1], `Weakest at ${best[best.length - 1].name.toLowerCase()}`)}<span className="detail num">{one(o.s[best[best.length - 1].i])}</span></li>}
      {built > 0 && <li><span className="lead">In {built} of their team’s goals</span><span className="detail num">{o.c.gm} built, {o.c.ga} assisted, {o.c.gs} scored{pens > 0 && `, and ${pens === 1 ? 'a penalty' : `${pens} penalties`}`}</span></li>}
      <li><span className="lead">Team’s xG difference with them on</span><span className="detail num">{o.c.xgd > 0 ? '+' : '−'}{Math.abs(o.c.xgd).toFixed(2)} a game</span></li>
      {p.all !== undefined && p.all.toFixed(1) === '5.0' && <li><span className="lead">Exactly average</span><span className="detail">the line the others are measured from</span></li>}
      {o.also.length > 0 && <li><span className="lead">Also listed at</span><span className="detail">{o.also.join(', ')}</span></li>}
    </ul>
  );
}

/** What a score is made of: each part as a percentile, and how much it counts. */
export function Parts({ p, i }: { p: Ranked; i: number }) {
  const { p: parts } = p.o!;
  // what each part counts, their figure, and a typical one
  const asks = useCards('player-scores');
  const id = SKILLS.find((l) => l.i === i)!.id;
  // Finishing is one part, and that has parts of its own: its card is the whole of it
  const ask = (j: number) => askPart(id, PART_NAMES[i].length > 1 ? j : undefined, p);
  // one stop for the Tab key, and the arrows from there
  const [at, setAt] = useState(0);
  const walk = (e: React.KeyboardEvent, j: number) => {
    const to = { ArrowDown: j + 1, ArrowUp: j - 1 }[e.key];
    if (to === undefined || !PART_NAMES[i][to]) return;
    e.preventDefault();
    e.currentTarget.closest('ul')!.querySelectorAll('button')[to].focus();
  };
  return (
    <ul className={`pbars parts${asks ? ' carded' : ''}`}>
      {PART_NAMES[i].map((n, j) => (
        <li key={n} {...(asks && ask(j))}>
          <span className="l">{asks ? <button type="button" tabIndex={j === at ? 0 : -1} onKeyDown={(e) => walk(e, j)} onBlur={leave}
            onFocus={(e) => { setAt(j); if (e.currentTarget.matches(':focus-visible')) peek.now({ kind: 'score', key: id, part: PART_NAMES[i].length > 1 ? j : undefined, of: p, from: 'part', el: e.currentTarget, keyed: true }); }}>{n}</button> : n}</span>
          <span className="v num">×{PART_W[i][j]}</span>
          <span className="track" aria-hidden="true"><span style={{ width: `${parts[i]?.[j] ?? 0}%` }} /></span>
          <span className="p num">{parts[i]?.[j] ?? '—'}</span>
        </li>
      ))}
    </ul>
  );
}

/** The seven scores as bars; pressing one opens everyone on it, and its parts. */
export function ScoreRows({ p, board, by, setBy, onSelect }: { p: Ranked; board: Board; by: LensId; setBy: (l: LensId) => void; onSelect: (key: string) => void }) {
  const o = p.o!;
  const [open, setOpen] = useState<LensId | null>(null);
  return (
    <>
      <ul className="pbars six">
        {SKILLS.map((l, k) => {
          const v = o.s[l.i];
          const on = open === l.id;
          const pct = pctOn(board, p, l.i);
          return (
            <li key={l.id} className={`opener${on ? ' open' : ''}`} onClick={(e) => { if (!(e.target as Element).closest('.strip-line, button, .parts')) setOpen(on ? null : l.id); }}>
              <span className="l"><button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : l.id)}>{l.name}</button></span>
              <span className="v num">{one(v)}</span>
              <span className="track" aria-hidden="true"><span style={{ width: `${(v ?? 0) * 10}%`, animationDelay: `${k * 70}ms` }} /></span>
              <span className="p num">{Number.isFinite(pct) ? Math.round(pct) : '—'}<span className="sr"> out of 100: their percentile</span></span>
              {on && (
                <div className="opened">
                  <Measure>{(w) => <Strip w={w} board={board} get={scoreOn[l.i]} f={one} label={l.name} p={p} dom={TEN} skill={l.i} onSelect={onSelect} />}</Measure>
                  <Parts p={p} i={l.i} />
                  {by !== l.id && <button type="button" className="link" onClick={() => setBy(l.id)}>Rank everyone by {l.name.toLowerCase()}</button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="hint">5 is the position’s average. Press a score to see everyone on it and what it is made of.</p>
    </>
  );
}

export function Shape({ p, board, many, size }: { p: Ranked; board: Board; many: string; size: number }) {
  const asks = useCards('player-sides');
  // whoever is pointed at anywhere on the page is laid over it
  const hot = useHot();
  const beside = useBeside();
  const on = beside ?? (asks ? hot : null);
  const them = on && on !== p.key ? board.find((r) => r.key === on) : undefined;
  const med = useMemo(() => SKILLS.map((l) => median(board.map((r) => r.o!.s[l.i] ?? NaN))), [board]);
  return <Hex size={size} asks={asks} guest={them ? them.o!.s.map((v) => v ?? NaN) : null} series={[{ id: 'm', label: `Median ${many.slice(0, -1)}`, values: med, tone: 'median' }, { id: 'p', label: p.name, values: p.o!.s.map((v) => v ?? NaN), tone: 'gold' }]} />;
}

/** The scores a single match can have; finishing needs a season. */
export const matchBy = (by: LensId): LensId => (MATCH_LENSES.some((l) => l.id === by) ? by : 'all');
export const placedIn = (games: readonly Game[] | null) => games?.filter((g) => g.x !== null).length ?? 0;

/** Where they play: a dot a match, or the same matches as heat. `on` keeps some of them. */
export function Where({ p, games, look, by, hot, setHot, on }: {
  p: Ranked; games: readonly Game[] | null; look: Look; by: LensId; hot: number | null; setHot: (i: number | null) => void; on?: (i: number) => boolean;
}) {
  const { c } = p.o!;
  const some = useMemo(() => (on ? games?.filter((_, i) => on(i)) : games) ?? [], [games, on]);
  if (!games) return <p className="hint">Loading the matches…</p>;
  if (!placedIn(games)) {
    return Number.isFinite(c.ax) ? (
      <>
        <Measure>{(w) => <SeasonSpot w={w} at={[{ x: c.ax, y: c.ay, tone: 'a' }]} />}</Measure>
        <p className="hint">Their average position over the season, attacking to the right. {p.few ? `Match by match is kept from ${NEED} minutes up, so there is no heatmap yet.` : 'No match has a position of its own.'}</p>
      </>
    ) : <p className="hint">The data has no position for them yet.</p>;
  }
  if (look === 'heat' && placedIn(some) > 1) return <Measure key="heat">{(w) => <MatchHeat w={w} games={some} by={by} about />}</Measure>;
  return (
    <>
      <Measure>{(w) => <MatchSpots w={w} sets={[{ games, tone: 'a', on }]} hot={hot === null ? null : [0, hot]} setHot={(h) => setHot(h ? h[1] : null)} tip={(g) => <GameTip g={g} by={by} />} />}</Measure>
      <p className="hint">A dot a match, attacking to the right{on && ', and the large one is the average'}. Point at one to read it.</p>
    </>
  );
}

/** The places above them and below: three of each, or `each`. */
export function Around({ p, board, by, onSelect, h, each = 3 }: { p: Ranked; board: Board; by: LensId; onSelect: (key: string) => void; h: React.ReactNode; each?: number }) {
  const asks = useCards('player-sides');
  const at = board.findIndex((r) => r.key === p.key);
  // near an end of the list the window stops there, and stays as long
  const from = Math.max(0, Math.min(at - each, board.length - 2 * each - 1));
  const around = at < 0 ? [] : board.slice(from, from + 2 * each + 1);
  if (around.length < 2) return null;
  return (
    <>
      {h}
      <ol className="ladder">
        {around.map((r, k) => (
          <li key={r.key} style={{ '--k': k } as React.CSSProperties}>
            <button type="button" className={r.key === p.key ? 'me' : undefined} aria-current={r.key === p.key ? 'true' : undefined} onClick={() => r.key !== p.key && onSelect(r.key)}
              {...(asks && r.key !== p.key && {
                onPointerEnter: (e: React.PointerEvent) => { setHot(r.key); askNear(r.key, e); },
                onPointerMove: (e: React.PointerEvent) => askNear(r.key, e),
                onPointerLeave: () => { easeHot(); leave(); },
                onFocus: (e: React.FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) { setHot(r.key); peek.now({ kind: 'player', key: r.key, from: 'list', el: e.currentTarget.closest('ul, ol')!, keyed: true }); } },
                onBlur: () => { setHot(null); leave(); },
              })}>
              <span className="num r">{r.rank}</span><span className="n">{r.name}</span><FesBar v={r.fes} dp={by === 'fin' ? 2 : 1} />
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

export function OutPanel({ p, board, out, by, setBy, onSelect, onClose, onCompare, onFinishing, onPage }: {
  p: Ranked; board: Board; out: OutData; by: LensId; setBy: (l: LensId) => void;
  onSelect: (key: string) => void; onClose: () => void; onCompare: (key: string) => void; onFinishing: (key: string) => void;
  /** The same player on a page of their own. */
  onPage: (key: string) => void;
}) {
  const o = p.o!;
  const role = out.roles[o.role];
  const games = useGames(o.pid);
  const [hot, setHot] = useState<number | null>(null);
  const [look, setLook] = useLook('played');
  const name = lensOf(by).id === 'fin' ? 'FES' : lensOf(by).name;
  const near = board.some((r) => r.key === p.key) && board.length > 1;
  let i = 0;
  const step = () => ({ '--i': i++ } as React.CSSProperties);
  return (
    <article className="panel" aria-label={`${p.name}, player profile`}>
      <header className="panel-head reveal" style={step()}>
        <div className="panel-bar">
          <p className="kicker">Player · {p.few ? `${role.many.slice(0, -1)}, not ranked` : `among ${role.many}`}</p>
          <CloseButton onClick={onClose} label="Close the player" />
        </div>
        <div className="panel-title">
          <Bust pid={o.pid} name={p.name} />
          <div className="panel-who">
            <NameHead name={p.name} />
            <p className="sub"><Tag r={p} />{p.squad} · <LeagueTag league={p.league} /></p>
          </div>
          <div className="big"><span className="num">{say(p)}</span><span className="kicker">{name}</span></div>
        </div>
        <Place p={p} many={role.many} by={by} />
        <button type="button" className="pill panel-page" onClick={() => onPage(p.key)}>See their whole page</button>
      </header>

      {p.few && <p className="few-note reveal" style={step()}><FewNote p={p} /></p>}

      <section className="reveal" style={step()} aria-label="Season facts"><Facts p={p} board={board} /></section>

      <section className="reveal" style={step()} aria-labelledby="op-six">
        <h3 id="op-six" className="kicker">Against other {role.many}</h3>
        <ScoreRows p={p} board={board} by={by} setBy={setBy} onSelect={onSelect} />
      </section>

      <section className="reveal" style={step()} aria-labelledby="op-shape">
        <h3 id="op-shape" className="kicker">Their shape</h3>
        <Shape p={p} board={board} many={role.many} size={240} />
      </section>

      <section className="reveal" style={step()} aria-labelledby="op-where">
        <div className="look-head">
          <h3 id="op-where" className="kicker">Where they play</h3>
          {placedIn(games) > 1 && <div className="ctools">{look === 'heat' && <HeatSeatSwitch />}<LookSwitch look={look} set={setLook} label="Draw where they play as" /></div>}
        </div>
        <Where p={p} games={games} look={look} by={matchBy(by)} hot={hot} setHot={setHot} />
      </section>

      {near && (
        <section className="reveal" style={step()} aria-labelledby="op-near">
          <Around p={p} board={board} by={by} onSelect={onSelect} h={<h3 id="op-near" className="kicker">Around them</h3>} />
        </section>
      )}

      <footer className="panel-actions reveal" style={step()}>
        <button type="button" className="pill solid" onClick={() => onCompare(p.key)}>Compare with…</button>
        {Number.isFinite(o.c.fes) && <button type="button" className="pill" onClick={() => onFinishing(p.key)}>Their finishing</button>}
      </footer>
    </article>
  );
}
