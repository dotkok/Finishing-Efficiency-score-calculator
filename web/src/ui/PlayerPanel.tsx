/**
 * The player panel (Round R; the user's 2026-11-23 request): selecting a
 * player brings in, one after another, their rank and score, computed season
 * facts, where they sit against the field (percentiles), the score's make-up,
 * the players around them, and their season of shots. Every number is ranked
 * within the population on screen, which the panel names.
 * On the Finishing page it is a page of its own (`wide`, 2026-12-16): the same
 * sections laid side by side, the measures standing open on everyone's line,
 * and the shots at a size they can be read at. The charts still open it as a
 * narrow column beside themselves.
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
import { CloseButton, FesBar, fmt, LeagueTag, ord, useNarrow } from './primitives.tsx';
import { CopyLink } from './Focus.tsx';
import { Bust, pidOf } from './Bust.tsx';
import { ChanceMap } from './ChanceMap.tsx';
import { ShotMap } from './ShotMap.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import { Radar } from '../charts/Shapes.tsx';
import { Measure, median } from '../charts/kit.tsx';
import { measure } from '../charts/measures.ts';
import { MiniStrip } from '../charts/MiniStrip.tsx';
import { NameHead } from './NameHead.tsx';

const COMPS = [
  { k: 'WGP', name: 'Goal overperformance' },
  { k: 'SSQ', name: 'Shot selection' },
  { k: 'CE', name: 'Conversion' },
  { k: 'BCC', name: 'Big-chance finishing' },
] as const;

const BOTH = 'Covers both of their leagues this season';

export function PlayerPanel({ p, board, population, meta, mover, onSelect, onClose, onCompare, onShots, wide, onPage, onScores }: {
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
  /** On a page of their own, and not in a column beside a chart. */
  wide?: boolean;
  /** In the column: open that page. */
  onPage?: (key: string) => void;
  /** 2026/27: their page among the seven scores. */
  onScores?: (key: string) => void;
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
  const narrow = useNarrow();
  const stand = !!wide && !narrow;
  const [look, setLook] = useLook('shots');
  const Shown = look === 'heat' ? ChanceMap : ShotMap;
  const ticks = useMemo(() => new Map((stand ? bars.map((b) => b.m.id) : field ? [field] : []).map((id) => {
    const m = measure(id, true);
    return [id, board.filter((r) => Number.isFinite(m.get(r))).map((r) => ({ key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, v: m.get(r) }))];
  })), [field, board, stand, bars]);

  const sorted = useMemo(() => [...board].sort((a, b) => a.rank - b.rank), [board]);
  const at = sorted.findIndex((r) => r.key === p.key);
  const each = wide ? 4 : 3;
  const from = Math.max(0, Math.min(at - each, sorted.length - 2 * each - 1));
  const around = at < 0 ? [] : sorted.slice(from, from + 2 * each + 1);
  const parts = COMPS.map((c) => ({ ...c, v: p.comps[c.k], w: WEIGHTS[c.k] }));
  const med = useMemo(() => ({
    WGP: median(board.map((r) => r.comps.WGP)), SSQ: median(board.map((r) => r.comps.SSQ)),
    CE: median(board.map((r) => r.comps.CE)), BCC: median(board.map((r) => r.comps.BCC)),
  }), [board]);

  let i = 0;
  const step = () => ({ '--i': i++ } as React.CSSProperties);
  const sec = (name: string) => `reveal${wide ? ` plate pad pf-${name}` : ''}`;
  const h3 = wide ? 'ctitle' : 'kicker';
  const actions = (
    <>
      <button type="button" className="pill solid" onClick={() => onCompare(p.key)}>Compare with…</button>
      {p.row && onShots && <button type="button" className="pill" onClick={() => onShots(p.key)}>All their shots</button>}
      {onScores && <button type="button" className="pill" onClick={() => onScores(p.key)}>All their scores</button>}
      {wide && <CopyLink />}
    </>
  );

  const who = (
    <header className={`panel-head ${sec('who')}`} style={step()}>
      <div className="panel-bar">
        <p className="kicker">Player · within {population.toLowerCase()}</p>
        {!wide && <CloseButton onClick={onClose} label="Close the player" />}
      </div>
      <div className="panel-title">
        <Bust pid={pidOf(p)} name={p.name} />
        <div className="panel-who">
          <NameHead id={wide ? 'pf-name' : undefined} tabIndex={wide ? -1 : undefined} name={p.name} />
          <p className="sub">{p.squad} · <LeagueTag league={p.league} /></p>
        </div>
        <div className="big">
          <span className="num">{fmt.fes(p.fes)}</span>
          <span className="kicker">FES</span>
        </div>
      </div>
      <p className="rankline num">#{p.rank} of {board.length} · {ord(Math.round(p.pct))} percentile</p>
      {wide ? <div className="panel-actions">{actions}</div> : onPage && <button type="button" className="pill panel-page" onClick={() => onPage(p.key)}>See their whole page</button>}
    </header>
  );
  const said = facts.length > 0 && (
    <section className={sec('facts')} style={step()} aria-label="Season facts">
      {wide && <h3 className="ctitle">What <em>stands out</em></h3>}
      <ul className="facts-list">
        {facts.map((f) => (
          <li key={f.lead}><span className="lead">{f.lead}</span><span className="detail num">{f.detail}</span></li>
        ))}
      </ul>
    </section>
  );
  const against = bars.length > 0 && (
    <section className={sec('field')} style={step()} aria-labelledby="pp-field">
      <h3 id="pp-field" className={h3}>Against {wide ? <>the <em>field</em></> : 'the field'}</h3>
      <ul className={`pbars${stand ? ' stand' : ''}`}>
        {bars.map((b, k) => (
          <li key={b.m.id} className={stand ? undefined : `opener${field === b.m.id ? ' open' : ''}`} onClick={(e) => { if (!stand && !(e.target as Element).closest('.ministrip, button')) setField(field === b.m.id ? null : b.m.id); }}>
            <span className="l">{stand ? b.m.label : <button type="button" aria-expanded={field === b.m.id} title={`Everyone’s ${b.m.label.toLowerCase()}`}
              onClick={() => setField(field === b.m.id ? null : b.m.id)}>{b.m.short}</button>}</span>
            <span className="v num">{b.m.f(b.m.get(p))}</span>
            <span className="track" aria-hidden="true">
              <span style={{ width: `${Number.isFinite(b.pct) ? b.pct : 0}%`, animationDelay: `${k * 70}ms` }} />
            </span>
            <span className="p num">{fmt.pct(b.pct)}<span className="sr"> out of 100: their percentile</span></span>
            {(stand || field === b.m.id) && (
              <div className="opened">
                <Measure>{(w) => <MiniStrip w={w} ticks={ticks.get(b.m.id) ?? []} f={b.m.f} label={b.m.label} mark={b.m.get(p)} markLabel={p.name} onSelect={(key) => key !== p.key && onSelect(key)} />}</Measure>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="hint">{stand ? `Every tick is a player in this view, and the gold dot is ${p.name}. Point at one to name it, press it to open them.` : 'Press a line to see everyone on it.'}</p>
    </section>
  );
  const made = (
    <section className={sec('make')} style={step()} aria-labelledby="pp-make">
      <h3 id="pp-make" className={h3}>The score's {wide ? <em>make-up</em> : 'make-up'}</h3>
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
  );
  const shape = (
    <section className={sec('shape')} style={step()} aria-labelledby="pp-shape">
      <h3 id="pp-shape" className={h3}>Their {wide ? <><em>shape</em> against the field</> : 'shape against the field'}</h3>
      <Radar size={248} series={[
        { id: 'med', label: 'Median in view', values: med, tone: 'median' },
        { id: 'p', label: p.name, values: p.comps, tone: 'gold' },
      ]} />
    </section>
  );
  const near = around.length > 1 && (
    <section className={sec('near')} style={step()} aria-labelledby="pp-near">
      <h3 id="pp-near" className={h3}>Around {wide ? <em>them</em> : 'them'}</h3>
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
  );
  const season = p.row && (
    <section className={sec('shots')} style={step()} aria-labelledby="pp-shots">
      <div className="look-head">
        <h3 id="pp-shots" className={h3}>{look === 'heat' ? <>Where their {wide ? <em>chances come</em> : 'chances come'}</> : <>The season’s {wide ? <em>shots</em> : 'shots'}</>}</h3>
        {shots && shots.length > 0 && <LookSwitch look={look} set={setLook} dots="Shots" label="Draw the shots as" />}
      </div>
      {shots === undefined && <p className="hint">Loading the shots…</p>}
      {shots === null && <p className="hint">No shot record for this player.</p>}
      {shots && (wide ? <Measure>{(w) => <Shown shots={shots} width={w} caption={mover ? BOTH : undefined} />}</Measure> : <Shown shots={shots} width={300} caption={mover ? BOTH : undefined} />)}
    </section>
  );

  return (
    <article className={wide ? 'focus fes' : 'panel'} aria-label={`${p.name}, player ${wide ? 'page' : 'profile'}`}>
      {wide ? (
        <>
          <div className="fes-col">{who}{against}<div className="pf-pair">{made}{shape}</div></div>
          <div className="fes-col">{said}{near}{season}</div>
        </>
      ) : <>{who}{said}{against}{made}{shape}{near}{season}</>}

      {!wide && <footer className="panel-actions reveal" style={step()}>{actions}</footer>}
    </article>
  );
}
