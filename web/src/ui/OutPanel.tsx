/**
 * A player, opened (Inchstone): FES's player panel (PlayerPanel.tsx)
 * with every score in it. Press a score to see everyone on it and what it is
 * made of; the pitch shows where they were in each match, as dots or as heat.
 * Someone under 450 minutes opens here too: their numbers, how few minutes
 * they come from, and no rank.
 */
import { useMemo, useState } from 'react';
import { NEED } from '../find.ts';
import type { Ranked } from '../model.ts';
import type { LensId, OutData } from '../out.ts';
import { LENSES, lensOf, PART_NAMES, PART_W, SKILLS } from '../out.ts';
import { Measure, median } from '../charts/kit.tsx';
import { MatchHeat, MatchSpots, SeasonSpot } from '../charts/field.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import { GameTip, MATCH_LENSES, useGames } from '../charts/matches.tsx';
import { MiniStrip } from '../charts/MiniStrip.tsx';
import { Hex } from '../charts/WholePitch.tsx';
import { Bust } from './Bust.tsx';
import { Tag } from './OutBoard.tsx';
import { CloseButton, FesBar, LeagueTag, ord, say } from './primitives.tsx';

const one = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(1));

export function OutPanel({ p, board, out, by, setBy, onSelect, onClose, onCompare, onFinishing }: {
  p: Ranked; board: readonly Ranked[]; out: OutData; by: LensId; setBy: (l: LensId) => void;
  onSelect: (key: string) => void; onClose: () => void; onCompare: (key: string) => void; onFinishing: (key: string) => void;
}) {
  const o = p.o!;
  const role = out.roles[o.role];
  const games = useGames(o.pid);
  const [hot, setHot] = useState<number | null>(null);
  const [open, setOpen] = useState<LensId | null>(null);
  const [look, setLook] = useLook('played');
  const place = (i: number) => {
    const v = o.s[i];
    if (v === null || v === undefined) return NaN;
    const all = board.map((r) => r.o!.s[i]).filter((x): x is number => x !== null && x !== undefined);
    return all.length > 1 ? (100 * all.filter((x) => x < v).length) / (all.length - 1) : NaN;
  };
  const ticks = useMemo(() => {
    const l = open ? lensOf(open) : null;
    return l ? board.filter((r) => r.o!.s[l.i] !== null && r.o!.s[l.i] !== undefined).map((r) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, v: r.o!.s[l.i]! })) : [];
  }, [open, board]);
  const at = board.findIndex((r) => r.key === p.key);
  const around = at < 0 ? [] : board.slice(Math.max(0, at - 3), at + 4);
  const med = useMemo(() => SKILLS.map((l) => median(board.map((r) => r.o!.s[l.i] ?? NaN))), [board]);
  const best = SKILLS.filter((l) => o.s[l.i] !== null && o.s[l.i] !== undefined).sort((a, b) => o.s[b.i]! - o.s[a.i]!);
  const built = o.c.gm + o.c.ga + o.c.gs;
  const name = lensOf(by).id === 'fin' ? 'FES' : lensOf(by).name;
  let i = 0;
  const step = () => ({ '--i': i++ } as React.CSSProperties);
  const placed = games?.filter((g) => g.x !== null).length ?? 0;
  const heat = look === 'heat' && placed > 1;
  const mBy = MATCH_LENSES.some((l) => l.id === by) ? by : 'all';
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
            <h2>{p.name}</h2>
            <p className="sub"><Tag r={p} />{p.squad} · <LeagueTag league={p.league} /></p>
          </div>
          <div className="big"><span className="num">{say(p)}</span><span className="kicker">{name}</span></div>
        </div>
        {p.few ? (
          <div className="few-bar">
            <p className="rankline num">{Math.round(o.c.min)} of the {NEED} minutes a rank needs</p>
            <span className="track" aria-hidden="true"><span style={{ width: `${Math.min(100, (100 * o.c.min) / NEED)}%` }} /></span>
          </div>
        ) : <p className="rankline num">#{p.rank} of {board.length} · {ord(Math.round(p.pct))} percentile</p>}
      </header>

      {p.few && <p className="few-note reveal" style={step()}>{Math.round(o.c.min)} minutes is too little to judge a player on, so every score here is pulled towards 5, the average. It shows what they have done so far, and nobody’s rank changes because of it.</p>}

      <section className="reveal" style={step()} aria-label="Season facts">
        <ul className="facts-list">
          {best[0] && <li><span className="lead">Best at {best[0].name.toLowerCase()}</span><span className="detail num">{one(o.s[best[0].i])}, {ord(Math.round(place(best[0].i)))} percentile</span></li>}
          {best.length > 1 && <li><span className="lead">Weakest at {best[best.length - 1].name.toLowerCase()}</span><span className="detail num">{one(o.s[best[best.length - 1].i])}</span></li>}
          {built > 0 && <li><span className="lead">In {built} of their team’s goals</span><span className="detail num">{o.c.gm} built, {o.c.ga} assisted, {o.c.gs} scored</span></li>}
          <li><span className="lead">Team’s xG difference with them on</span><span className="detail num">{o.c.xgd > 0 ? '+' : '−'}{Math.abs(o.c.xgd).toFixed(2)} a game</span></li>
          {p.all !== undefined && p.all.toFixed(1) === '5.0' && <li><span className="lead">Exactly average</span><span className="detail">the line the others are measured from</span></li>}
          {o.also.length > 0 && <li><span className="lead">Also listed at</span><span className="detail">{o.also.join(', ')}</span></li>}
        </ul>
      </section>

      <section className="reveal" style={step()} aria-labelledby="op-six">
        <h3 id="op-six" className="kicker">Against other {role.many}</h3>
        <ul className="pbars six">
          {SKILLS.map((l, k) => {
            const v = o.s[l.i];
            const on = open === l.id;
            return (
              <li key={l.id} className={`opener${on ? ' open' : ''}`} onClick={(e) => { if (!(e.target as Element).closest('.ministrip, button, .parts')) setOpen(on ? null : l.id); }}>
                <span className="l"><button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : l.id)}>{l.name}</button></span>
                <span className="v num">{one(v)}</span>
                <span className="track" aria-hidden="true"><span style={{ width: `${(v ?? 0) * 10}%`, animationDelay: `${k * 70}ms` }} /></span>
                <span className="p num">{Number.isFinite(place(l.i)) ? Math.round(place(l.i)) : '—'}<span className="sr"> out of 100: their percentile</span></span>
                {on && (
                  <div className="opened">
                    <Measure>{(w) => <MiniStrip w={w} ticks={ticks} f={(x) => x.toFixed(1)} label={l.name} mark={v} markLabel={p.name} dom={[0, 10]} onSelect={(key) => key !== p.key && onSelect(key)} />}</Measure>
                    <ul className="pbars parts">
                      {PART_NAMES[l.i].map((n, j) => (
                        <li key={n}>
                          <span className="l">{n}</span>
                          <span className="v num">×{PART_W[l.i][j]}</span>
                          <span className="track" aria-hidden="true"><span style={{ width: `${o.p[l.i]?.[j] ?? 0}%` }} /></span>
                          <span className="p num">{o.p[l.i]?.[j] ?? '—'}</span>
                        </li>
                      ))}
                    </ul>
                    {by !== l.id && <button type="button" className="link" onClick={() => setBy(l.id)}>Rank everyone by {l.name.toLowerCase()}</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="hint">5 is the position’s average. Press a score to see everyone on it and what it is made of.</p>
      </section>

      <section className="reveal" style={step()} aria-labelledby="op-shape">
        <h3 id="op-shape" className="kicker">Their shape</h3>
        <Hex size={240} series={[{ id: 'm', label: `Median ${role.many.slice(0, -1)}`, values: med, tone: 'median' }, { id: 'p', label: p.name, values: o.s.map((v) => v ?? NaN), tone: 'gold' }]} />
      </section>

      <section className="reveal" style={step()} aria-labelledby="op-where">
        <div className="look-head">
          <h3 id="op-where" className="kicker">Where they play</h3>
          {placed > 1 && <LookSwitch look={look} set={setLook} label="Draw where they play as" />}
        </div>
        {!games ? <p className="hint">Loading the matches…</p> : placed ? (
          heat ? <Measure key="heat">{(w) => <MatchHeat w={w} games={games} by={mBy} about />}</Measure> : <>
            <Measure>{(w) => <MatchSpots w={w} sets={[{ games, tone: 'a' }]} hot={hot === null ? null : [0, hot]} setHot={(h) => setHot(h ? h[1] : null)} tip={(g) => <GameTip g={g} by={mBy} />} />}</Measure>
            <p className="hint">A dot a match, attacking to the right. Point at one to read it.</p>
          </>
        ) : Number.isFinite(o.c.ax) ? (
          <>
            <Measure>{(w) => <SeasonSpot w={w} at={[{ x: o.c.ax, y: o.c.ay, tone: 'a' }]} />}</Measure>
            <p className="hint">Their average position over the season, attacking to the right. {p.few ? `Match by match is kept from ${NEED} minutes up, so there is no heatmap yet.` : 'No match has a position of its own.'}</p>
          </>
        ) : <p className="hint">The data has no position for them yet.</p>}
      </section>

      {around.length > 1 && (
        <section className="reveal" style={step()} aria-labelledby="op-near">
          <h3 id="op-near" className="kicker">Around them</h3>
          <ol className="ladder">
            {around.map((r, k) => (
              <li key={r.key} style={{ '--k': k } as React.CSSProperties}>
                <button type="button" className={r.key === p.key ? 'me' : undefined} aria-current={r.key === p.key ? 'true' : undefined} onClick={() => r.key !== p.key && onSelect(r.key)}>
                  <span className="num r">{r.rank}</span><span className="n">{r.name}</span><FesBar v={r.fes} dp={by === 'fin' ? 2 : 1} />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer className="panel-actions reveal" style={step()}>
        <button type="button" className="pill solid" onClick={() => onCompare(p.key)}>Compare with…</button>
        {Number.isFinite(o.c.fes) && <button type="button" className="pill" onClick={() => onFinishing(p.key)}>Their finishing</button>}
      </footer>
    </article>
  );
}
export const scoreNames = LENSES.map((l) => l.name);
