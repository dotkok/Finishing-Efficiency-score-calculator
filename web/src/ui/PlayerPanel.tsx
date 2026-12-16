/**
 * The player panel (Round R; the user's 2026-11-23 request): selecting a
 * player brings in, one after another, their rank and score, computed season
 * facts, where they sit against the field (percentiles), the score's make-up,
 * the players around them, and their season of shots. Every number is ranked
 * within the population on screen, which the panel names.
 * Motion: sections rise in sequence and bars sweep from zero under Full;
 * Lighter and Still show the end state (styles.css, [data-quality]).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Meta, Shot } from '../data.ts';
import { shotsFor } from '../data.ts';
import { factsFor } from '../facts.ts';
import type { Ranked } from '../model.ts';
import { percentileOf } from '../model.ts';
import { WEIGHTS } from '../engine/fes.ts';
import { CloseButton, FesBar, fmt, LeagueTag, ord } from './primitives.tsx';
import { Bust, pidOf } from './Bust.tsx';
import { ChanceMap } from './ChanceMap.tsx';
import { ShotMap } from './ShotMap.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import { Radar } from '../charts/Shapes.tsx';
import { Measure, median } from '../charts/kit.tsx';
import { measure } from '../charts/measures.ts';
import { MiniStrip } from '../charts/MiniStrip.tsx';

const COMPS = [
  { k: 'WGP', name: 'Goal overperformance' },
  { k: 'SSQ', name: 'Shot selection' },
  { k: 'CE', name: 'Conversion' },
  { k: 'BCC', name: 'Big-chance finishing' },
] as const;

export function PlayerPanel({ p, board, population, meta, mover, onSelect, onClose, onCompare, onShots }: {
  p: Ranked;
  board: readonly Ranked[];
  population: string;
  meta: Meta | null;
  /** Moved between leagues mid-season: the shot list covers both (plan §2.8). */
  mover: boolean;
  onSelect: (key: string) => void;
  onClose: () => void;
  onCompare: (key: string) => void;
  /** Open the Shots view on this player (the live seasons, 2025/26 and 2026/27). */
  onShots?: (key: string) => void;
}) {
  const [shots, setShots] = useState<Shot[] | null | undefined>(undefined);
  useEffect(() => {
    setShots(undefined);
    if (!meta || !p.row) return;
    let live = true;
    shotsFor(meta, p.row).then((s) => live && setShots(s), () => live && setShots(null));
    return () => {
      live = false;
    };
  }, [p.key, meta]); // eslint-disable-line react-hooks/exhaustive-deps

  const facts = useMemo(() => factsFor(p, board), [p, board]);
  const t = p.totals;
  const bars = useMemo(() => (t ? ['gls', 'xg', 'sh', 'conv', 'gmx', 'xgps'].map((id) => {
    const m = measure(id, true);
    return { m, pct: percentileOf(board.map(m.get), m.get(p)) };
  }) : []), [t, board, p]);
  /** The bar opened into the field it is measured against. */
  const [field, setField] = useState<string | null>(null);
  const [look, setLook] = useLook('shots');
  const Shown = look === 'heat' ? ChanceMap : ShotMap;
  const ticks = useMemo(() => {
    const m = field ? measure(field, true) : null;
    return m ? board.filter((r) => Number.isFinite(m.get(r))).map((r) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, v: m.get(r) })) : [];
  }, [field, board]);

  const sorted = useMemo(() => [...board].sort((a, b) => a.rank - b.rank), [board]);
  const at = sorted.findIndex((r) => r.key === p.key);
  const around = at < 0 ? [] : sorted.slice(Math.max(0, at - 3), at + 4);
  const parts = COMPS.map((c) => ({ ...c, v: p.comps[c.k], w: WEIGHTS[c.k] }));
  const med = useMemo(() => ({
    WGP: median(board.map((r) => r.comps.WGP)), SSQ: median(board.map((r) => r.comps.SSQ)),
    CE: median(board.map((r) => r.comps.CE)), BCC: median(board.map((r) => r.comps.BCC)),
  }), [board]);

  let i = 0;
  const step = () => ({ '--i': i++ } as React.CSSProperties);

  return (
    <article className="panel" aria-label={`${p.name}, player profile`}>
      <header className="panel-head reveal" style={step()}>
        <div className="panel-bar">
          <p className="kicker">Player · within {population.toLowerCase()}</p>
          <CloseButton onClick={onClose} label="Close the player" />
        </div>
        <div className="panel-title">
          <Bust pid={pidOf(p)} name={p.name} />
          <div className="panel-who">
            <h2>{p.name}</h2>
            <p className="sub">{p.squad} · <LeagueTag league={p.league} /></p>
          </div>
          <div className="big">
            <span className="num">{fmt.fes(p.fes)}</span>
            <span className="kicker">FES</span>
          </div>
        </div>
        <p className="rankline num">#{p.rank} of {board.length} · {ord(Math.round(p.pct))} percentile</p>
      </header>

      {facts.length > 0 && (
        <section className="reveal" style={step()} aria-label="Season facts">
          <ul className="facts-list">
            {facts.map((f) => (
              <li key={f.lead}><span className="lead">{f.lead}</span><span className="detail num">{f.detail}</span></li>
            ))}
          </ul>
        </section>
      )}

      {bars.length > 0 && (
        <section className="reveal" style={step()} aria-labelledby="pp-field">
          <h3 id="pp-field" className="kicker">Against the field</h3>
          <ul className="pbars">
            {bars.map((b, k) => (
              <li key={b.m.id} className={`opener${field === b.m.id ? ' open' : ''}`} onClick={(e) => { if (!(e.target as Element).closest('.ministrip, button')) setField(field === b.m.id ? null : b.m.id); }}>
                <span className="l"><button type="button" aria-expanded={field === b.m.id} title={`Everyone’s ${b.m.label.toLowerCase()}`}
                  onClick={() => setField(field === b.m.id ? null : b.m.id)}>{b.m.short}</button></span>
                <span className="v num">{b.m.f(b.m.get(p))}</span>
                <span className="track" aria-hidden="true">
                  <span style={{ width: `${Number.isFinite(b.pct) ? b.pct : 0}%`, animationDelay: `${k * 70}ms` }} />
                </span>
                <span className="p num">{fmt.pct(b.pct)}<span className="sr"> out of 100: their percentile</span></span>
                {field === b.m.id && (
                  <div className="opened">
                    <Measure>{(w) => <MiniStrip w={w} ticks={ticks} f={b.m.f} label={b.m.label} mark={b.m.get(p)} markLabel={p.name} onSelect={(key) => key !== p.key && onSelect(key)} />}</Measure>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="hint">Press a line to see everyone on it.</p>
        </section>
      )}

      <section className="reveal" style={step()} aria-labelledby="pp-make">
        <h3 id="pp-make" className="kicker">The score's make-up</h3>
        <ul className="pbars comps">
          {parts.map((c, k) => (
            <li key={c.k}>
              <span className="l" title={`Weight ${c.w}`}>{c.name}</span>
              <span className="v num">{fmt.comp(c.v)}</span>
              <span className="track" aria-hidden="true">
                <span style={{ width: `${Number.isFinite(c.v) ? c.v * 100 : 0}%`, animationDelay: `${k * 70}ms` }} />
              </span>
              <span className="p num">{Number.isFinite(c.v) ? (c.v * c.w).toFixed(2) : '—'}</span>
            </li>
          ))}
        </ul>
        <p className="hint">Each part is 0 (lowest in view) to 1 (highest); weighted and summed, then scaled so the view runs 0–10.</p>
      </section>

      <section className="reveal" style={step()} aria-labelledby="pp-shape">
        <h3 id="pp-shape" className="kicker">Their shape against the field</h3>
        <Radar size={248} series={[
          { id: 'med', label: 'Median in view', values: med, tone: 'median' },
          { id: 'p', label: p.name, values: p.comps, tone: 'gold' },
        ]} />
      </section>

      {around.length > 1 && (
        <section className="reveal" style={step()} aria-labelledby="pp-near">
          <h3 id="pp-near" className="kicker">Around them</h3>
          <ol className="ladder">
            {around.map((r, k) => (
              <li key={r.key} style={{ '--k': k } as React.CSSProperties}>
                <button type="button" className={r.key === p.key ? 'me' : undefined} aria-current={r.key === p.key ? 'true' : undefined}
                  onClick={() => r.key !== p.key && onSelect(r.key)}>
                  <span className="num r">{r.rank}</span>
                  <span className="n">{r.name}</span>
                  <FesBar v={r.fes} />
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      {p.row && (
        <section className="reveal" style={step()} aria-labelledby="pp-shots">
          <div className="look-head">
            <h3 id="pp-shots" className="kicker">{look === 'heat' ? 'Where their chances come' : 'The season’s shots'}</h3>
            {shots && shots.length > 0 && <LookSwitch look={look} set={setLook} dots="Shots" label="Draw the shots as" />}
          </div>
          {shots === undefined && <p className="hint">Loading the shots…</p>}
          {shots === null && <p className="hint">No shot record for this player.</p>}
          {shots && <Shown shots={shots} width={300} caption={mover ? 'Covers both of their leagues this season' : undefined} />}
        </section>
      )}

      <footer className="panel-actions reveal" style={step()}>
        <button type="button" className="pill solid" onClick={() => onCompare(p.key)}>Compare with…</button>
        {p.row && onShots && <button type="button" className="pill" onClick={() => onShots(p.key)}>All their shots</button>}
      </footer>
    </article>
  );
}
