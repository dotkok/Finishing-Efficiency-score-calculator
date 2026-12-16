/**
 * Shots (Round R2, plan §5.000 items 9–11 and 20): the shot maps, in their
 * own view.
 * - A player (2025/26): any player's season on a large half pitch, filtered by
 *   situation, outcome and body part; the season replayed shot by shot with
 *   cumulative goals against cumulative xG; their shots broken down by
 *   situation, body part, distance and minute.
 * - A league (both seasons): where shots came from and how they went, zone
 *   by zone, with the season's breakdowns. 2015/16 adds what StatsBomb
 *   records and Understat does not (pressure, first time, one-on-one,
 *   technique, where in the goal), as league aggregates only (licence).
 *   Conversion needs no xG model, so the two seasons can sit side by side.
 * - 2026/27 (Bzzoiro, plan §9.11): both, as 2025/26, plus where each shot on
 *   target crossed the line and its xG on target (xGOT), shown beside the
 *   score, never in it.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Meta, Shot } from '../data.ts';
import { loadZones, shotsFor } from '../data.ts';
import type { Filters, Ranked, SeasonId, ZoneDoc } from '../model.ts';
import { isEurope, isLive, SEASON_LABEL } from '../model.ts';
import type { ShotsMode } from '../state.ts';
import { FesBar, fmt, LeagueTag, Segmented } from '../ui/primitives.tsx';
import { Picker } from '../ui/Picker.tsx';
import { ChanceMap } from '../ui/ChanceMap.tsx';
import { byDate, ShotMap } from '../ui/ShotMap.tsx';
import { BODY_ORDER, bodyOf, DIST, distOf, minOf, MINS, SIT_ORDER, sitOf } from '../ui/shotwords.tsx';
import { Measure, useWidth } from '../charts/kit.tsx';
import { LookSwitch, useLook } from '../charts/Heat.tsx';
import type { ZoneMetric } from '../charts/ShotCharts.tsx';
import {
  Breakdown, Cumulative, GoalMouth, pctFmt, PlayerMouth, ReplayControls, rowsFrom, useReplay, ZONE_METRICS, ZoneKey, ZoneMap, zoneMax,
} from '../charts/ShotCharts.tsx';

/** The four tables a player's shots break down into; a row of one filters the other three and the map. */
type Dim = 'sit' | 'body' | 'dist' | 'min';
const DIMS: Record<Dim, { title: string; of: (s: Shot) => string; order: string[] }> = {
  sit: { title: 'By situation', of: sitOf, order: SIT_ORDER },
  body: { title: 'By body part', of: bodyOf, order: BODY_ORDER },
  dist: { title: 'By distance from goal', of: distOf, order: DIST },
  min: { title: 'By minute', of: minOf, order: MINS },
};
type Cross = Partial<Record<Dim, string>>;
const passes = (s: Shot, x: Cross, skip?: Dim) =>
  (Object.keys(x) as Dim[]).every((d) => d === skip || DIMS[d].of(s) === x[d]);
const without = (x: Cross, d: Dim): Cross => {
  const n = { ...x };
  delete n[d];
  return n;
};

type Sit = 'all' | 'open' | 'set' | 'pen';
type Out = 'all' | 'goal' | 'saved' | 'off' | 'blocked';
type Body = 'all' | 'RightFoot' | 'LeftFoot' | 'Head';

function keep(s: Shot, f: { sit: Sit; out: Out; body: Body }) {
  if (f.sit === 'open' && s.situation !== 'OpenPlay') return false;
  if (f.sit === 'set' && !['FromCorner', 'SetPiece', 'DirectFreekick'].includes(s.situation)) return false;
  if (f.sit === 'pen' && s.situation !== 'Penalty') return false;
  if (f.out === 'goal' && s.outcome !== 'goal') return false;
  if (f.out === 'saved' && !(s.on_target && s.outcome !== 'goal')) return false;
  if (f.out === 'off' && !(s.outcome === 'miss' || s.outcome === 'post')) return false;
  if (f.out === 'blocked' && s.outcome !== 'blocked') return false;
  if (f.body !== 'all' && s.shot_type !== f.body) return false;
  return true;
}

export function Shots({ season, board, filters, population, mode, setMode, player, setPlayer, meta, movers, onProfile }: {
  season: Filters['season'];
  board: readonly Ranked[];
  filters: Filters;
  population: string;
  mode: ShotsMode;
  setMode: (m: ShotsMode) => void;
  player: string | null;
  setPlayer: (k: string) => void;
  meta: Meta | null;
  movers: ReadonlySet<string>;
  onProfile: (k: string) => void;
}) {
  const live = isLive(season);
  const m: ShotsMode = live ? mode : 'league';
  return (
    <div className="shots">
      <div className="shots-bar">
        {live ? (
          <Segmented label="Shots of" value={m} onChange={setMode}
            options={[{ value: 'player', label: 'A player' }, { value: 'league', label: isEurope(season) ? 'A competition' : 'A league' }]} />
        ) : (
          <p className="kicker">2015/16 · league-level analysis only: StatsBomb's licence keeps each player's shots private</p>
        )}
        {m === 'player' && <p className="population kicker">{population}</p>}
      </div>
      {m === 'player'
        ? <PlayerShots board={board} player={player} setPlayer={setPlayer} meta={meta} movers={movers} onProfile={onProfile} />
        : <LeagueShots season={season} initial={filters.leagues.length === 1 ? filters.leagues[0] : 'all'} />}
    </div>
  );
}

function PlayerShots({ board, player, setPlayer, meta, movers, onProfile }: {
  board: readonly Ranked[]; player: string | null; setPlayer: (k: string) => void;
  meta: Meta | null; movers: ReadonlySet<string>; onProfile: (k: string) => void;
}) {
  const p = (player && board.find((r) => r.key === player)) || board[0] || null;
  const [shots, setShots] = useState<Shot[] | null | undefined>(undefined);
  useEffect(() => {
    setShots(undefined);
    if (!meta || !p?.row) return;
    let on = true;
    shotsFor(meta, p.row).then((s) => on && setShots(s), () => on && setShots(null));
    return () => {
      on = false;
    };
  }, [p?.key, meta]); // eslint-disable-line react-hooks/exhaustive-deps

  const [f, setF] = useState<{ sit: Sit; out: Out; body: Body }>({ sit: 'all', out: 'all', body: 'all' });
  const [x, setX] = useState<Cross>({});
  const [peek, setPeek] = useState<{ d: Dim; v: string } | null>(null);
  useEffect(() => setX({}), [p?.key]);
  const base = useMemo(() => (shots ?? []).filter((s) => keep(s, f)).sort(byDate), [shots, f]);
  const kept = useMemo(() => base.filter((s) => passes(s, x)), [base, x]);
  const r = useReplay(kept.length);
  const [mapRef, mw] = useWidth<HTMLDivElement>();
  const [look, setLook] = useLook('shots');
  const Shown = look === 'heat' ? ChanceMap : ShotMap;
  if (!p) return <p className="empty">No players match these filters.</p>;

  const crossed = Object.keys(x) as Dim[];
  const anyFilter = crossed.length > 0 || f.sit !== 'all' || f.out !== 'all' || f.body !== 'all';
  /** One table, over the shots every other choice leaves in: its own rows stay put to be chosen between. */
  const table = (d: Dim) => {
    const rows = rowsFrom(base.filter((s) => passes(s, x, d)), DIMS[d].of, DIMS[d].order);
    if (!rows.length) return null;
    return (
      <Breakdown id={`pb-${d}`} title={DIMS[d].title} rows={rows} active={x[d] ?? null}
        onPick={(v) => {
          setPeek(null);
          setX((o) => (v ? { ...o, [d]: v } : without(o, d)));
        }} onPeek={(v) => setPeek(v && x[d] !== v ? { d, v } : null)} />
    );
  };

  const g = kept.filter((s) => s.outcome === 'goal').length;
  const xg = kept.reduce((t, s) => t + (Number(s.xG) || 0), 0);
  const onT = kept.filter((s) => s.on_target).length;
  const current = r.upto ? kept[r.upto - 1] ?? null : null;
  const kpis = [
    { l: 'Shots', v: String(kept.length) },
    { l: 'Goals', v: String(g) },
    { l: 'xG', v: xg.toFixed(1) },
    { l: 'Goals − xG', v: fmt.signed(g - xg) },
    { l: 'Conversion', v: pctFmt(g / Math.max(1, kept.length)) },
    { l: 'xG per shot', v: (xg / Math.max(1, kept.length)).toFixed(2) },
    { l: 'On target', v: pctFmt(onT / Math.max(1, kept.length)) },
  ];
  // 2026/27: xG on target, the chance after the shot, from where it crossed the line
  const got = kept.filter((s) => s.on_target && s.xGOT !== null && s.xGOT !== undefined);
  const gotSum = got.reduce((t, s) => t + Number(s.xGOT), 0);
  const placed = gotSum - got.reduce((t, s) => t + (Number(s.xG) || 0), 0);
  if (got.length) kpis.push({ l: 'xG on target', v: gotSum.toFixed(1) }, { l: 'Placement', v: fmt.signed(placed) });

  return (
    <>
      <div className="plate pad shots-pick">
        <Picker id="shots-p" label="Player" board={board} value={p} onChange={setPlayer} />
        <div className="shots-who">
          <div>
            <p className="who-name">{p.name}</p>
            <p className="sub">{p.squad} · <LeagueTag league={p.league} /> · #{p.rank} of {board.length}</p>
          </div>
          <FesBar v={p.fes} />
          <button type="button" className="pill" onClick={() => onProfile(p.key)}>Profile</button>
        </div>
      </div>
      <div className="plate pad shot-filters" role="group" aria-label="Shot filters">
        <Segmented label="Situation" value={f.sit} onChange={(sit) => setF((x) => ({ ...x, sit }))}
          options={[{ value: 'all', label: 'All' }, { value: 'open', label: 'Open play' }, { value: 'set', label: 'Set pieces' }, { value: 'pen', label: 'Penalties' }]} />
        <Segmented label="Outcome" value={f.out} onChange={(out) => setF((x) => ({ ...x, out }))}
          options={[{ value: 'all', label: 'All' }, { value: 'goal', label: 'Goals' }, { value: 'saved', label: 'Saved' }, { value: 'off', label: 'Off target' }, { value: 'blocked', label: 'Blocked' }]} />
        <Segmented label="Body part" value={f.body} onChange={(body) => setF((x) => ({ ...x, body }))}
          options={[{ value: 'all', label: 'All' }, { value: 'RightFoot', label: 'Right' }, { value: 'LeftFoot', label: 'Left' }, { value: 'Head', label: 'Head' }]} />
        {anyFilter && (
          <div className="namechips picked-filters">
            {crossed.map((d) => (
              <button key={d} type="button" className="chip" aria-pressed="true" aria-label={`${DIMS[d].title}: ${x[d]}. Remove`}
                onClick={() => setX((o) => without(o, d))}>{x[d]} <span aria-hidden="true">×</span></button>
            ))}
            <button type="button" className="chip" onClick={() => { setX({}); setF({ sit: 'all', out: 'all', body: 'all' }); }}>Clear all</button>
            <span className="hint num" role="status">{kept.length} of {shots?.length ?? 0} shots</span>
          </div>
        )}
      </div>

      <div className="shots-grid">
        <section className="plate pad" aria-label={`${p.name}'s shot map`}>
          {shots && kept.length > 0 && (
            <div className="look-head">
              <h2 className="kicker">{look === 'heat' ? 'Where their chances come' : 'Every shot'}</h2>
              <LookSwitch look={look} set={setLook} dots="Shots" label="Draw the shots as" />
            </div>
          )}
          <div ref={mapRef} className="map-box">
            {shots === undefined && <p className="hint">Loading the shots…</p>}
            {shots === null && <p className="hint">No shot record for this player.</p>}
            {shots && mw > 0 && (
              <Shown key={`${p.key}|${f.sit}|${f.out}|${f.body}|${JSON.stringify(x)}`} shots={kept} width={Math.min(mw, 560)} upto={r.upto}
                lit={peek ? (s) => DIMS[peek.d].of(s) === peek.v : null}
                caption={movers.has(p.key) ? 'Covers both of their leagues this season' : undefined} />
            )}
          </div>
          {shots && kept.length > 0 && (
            <>
              <ReplayControls r={r} n={kept.length} current={current} />
              <Measure>{(cw) => <Cumulative w={cw} ordered={kept} upto={r.upto} onScrub={r.scrub} />}</Measure>
            </>
          )}
          {shots && !kept.length && <p className="hint">No shots match these filters.</p>}
          {/* sits under the season's timeline, which it reads with */}
          {table('min')}
        </section>
        <section className="plate pad shots-side" aria-label="The shots in numbers">
          <dl className="kpis">
            {kpis.map((k) => <div key={k.l}><dt className="kicker">{k.l}</dt><dd className="num">{k.v}</dd></div>)}
          </dl>
          {got.length > 0 && (
            <p className="hint">Placement is xG on target minus the xG of those shots: above zero, the shots went
              where keepers are beaten more often than the chances alone suggest. Beside the score, not in it.</p>
          )}
          {meta?.goalFrame && got.length > 0 && (
            <>
              <h3 className="kicker">Where in the goal</h3>
              <Measure>{(w) => <PlayerMouth width={w} shots={kept} frame={meta.goalFrame!} />}</Measure>
            </>
          )}
          {base.length > 0 && <p className="hint">Press a row to keep only those shots: the map, the season and the other tables follow.</p>}
          {table('sit')}
          {table('body')}
          {table('dist')}
        </section>
      </div>
    </>
  );
}

function LeagueShots({ season, initial }: { season: SeasonId; initial: string }) {
  // the season beside it: the one before 2026/27; 2015/16 and 2025/26 face
  // each other; Europe faces its own season's leagues (the same feed and xG)
  const europe = isEurope(season);
  const other: SeasonId = europe ? '2026' : season === '2025' ? '2015' : '2025';
  const [doc, setDoc] = useState<ZoneDoc | null>(null);
  const [odoc, setOdoc] = useState<ZoneDoc | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lg, setLg] = useState(initial);
  const [metric, setMetric] = useState<ZoneMetric>('conv');
  const [side, setSide] = useState<'one' | 'both'>('one');
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => {
    setOdoc(null);
    loadZones<ZoneDoc>(season).then(setDoc, (e: unknown) => setErr(String(e)));
  }, [season]);
  useEffect(() => {
    if (side === 'both' && !odoc) loadZones<ZoneDoc>(other).then(setOdoc, () => undefined);
  }, [side, odoc, other]);
  if (err) return <p className="empty">Could not load the league analysis: {err}</p>;
  if (!doc) return <p className="empty">Loading the league analysis…</p>;

  const key = doc.agg[lg] ? lg : 'all';
  const a = doc.agg[key];
  const b = side === 'both' && odoc ? odoc.agg[europe ? 'all' : key] ?? null : null;
  const label = (d: ZoneDoc) => {
    const unit = europe && d === doc ? 'competitions' : 'leagues';
    return `${key === 'all' || (europe && d !== doc) ? `All ${d.leagues.length} ${unit}` : key}, ${d.seasonLabel} (${d.source})`;
  };
  const max = zoneMax(metric, b ? [a, b] : [a]);
  const both = side === 'both' && b && odoc;
  const mapW = (w: number) => Math.min(both ? Math.floor((w - 16) / 2) : w, 520);
  const sum = (d: typeof a): { l: string; v: string; sub?: string }[] => [
    { l: 'Matches', v: String(d.matches) },
    { l: 'Shots a match', v: (d.all[0] / Math.max(1, d.matches)).toFixed(1) },
    { l: 'Conversion', v: pctFmt(d.all[1] / d.all[0]), sub: `${d.all[1].toLocaleString('en-GB')} goals` },
    { l: 'xG per shot', v: (d.all[2] / d.all[0]).toFixed(3) },
    ...(d.bigChances ? [{ l: 'Big chances', v: pctFmt(d.bigChances[0] / d.all[0]), sub: `of shots (xG ≥ ${doc.bigChanceXg}), ${pctFmt(d.bigChances[1] / d.bigChances[0])} scored` }] : []),
    { l: 'Headers', v: pctFmt(d.headers[0] / d.all[0]), sub: `of shots, ${pctFmt(d.headers[1] / Math.max(1, d.headers[0]))} scored` },
    ...(d.penalties ? [{ l: 'Penalties', v: pctFmt(d.penalties[1] / d.penalties[0]), sub: `scored, of ${d.penalties[0]}` }] : []),
  ];

  return (
    <>
      <div className="plate pad shot-filters">
        <Segmented label={europe ? 'Competition' : 'League'} value={key} onChange={setLg}
          options={[{ value: 'all', label: 'All' }, ...doc.leagues.map((l) => ({ value: l, label: l }))]} />
        <Segmented label="Colour the zones by" value={metric} onChange={setMetric} options={ZONE_METRICS} />
        <Segmented label={europe ? 'Beside the leagues' : 'Seasons'} value={side} onChange={setSide}
          options={[{ value: 'one', label: europe ? 'Europe' : doc.seasonLabel }, { value: 'both', label: `Beside ${europe ? 'the five leagues' : SEASON_LABEL[other]}` }]} />
      </div>
      {side === 'both' && odoc && !b && <p className="hint">{key} is not in the {odoc.seasonLabel} data{other === '2015' ? ' (the StatsBomb release holds only Leverkusen\'s Bundesliga matches)' : ''}.</p>}

      <dl className="strip league-strip" aria-label={`${label(doc)} at a glance`}>
        {sum(a).map((k) => <div key={k.l}><dt className="kicker">{k.l}</dt><dd className="num">{k.v}{k.sub && <span className="dsub">{k.sub}</span>}</dd></div>)}
      </dl>

      <section className="plate pad" aria-label="Where the shots came from">
        <h3 className="ctitle">Where the shots came <em>from</em></h3>
        <p className="cguide">Non-penalty shots in 5 m × 6.8 m zones over the last 35 m, as the attacker sees the goal.
          {both && europe ? ' Both come from the same feed and the same xG model, so they compare fairly.'
            : metric === 'conv' && both ? ' Conversion needs no xG model, so the two seasons compare fairly; xG per shot does not (each source has its own model).' : ''}</p>
        <Measure className={`zones${both ? ' two' : ''}`}>{(w) => (
          <>
            <ZoneMap width={mapW(w)} doc={doc} agg={a} metric={metric} max={max} label={label(doc)} zone={zone} setZone={setZone} />
            {both && <ZoneMap width={mapW(w)} doc={odoc} agg={b} metric={metric} max={max} label={label(odoc)} zone={zone} setZone={setZone} />}
          </>
        )}</Measure>
        <ZoneKey metric={metric} max={max} min={doc.minShots} />
      </section>

      {(a.mouth.length > 0 || (both && b!.mouth.length > 0)) && (
        <section className="plate pad" aria-label="Where on-target shots went">
          <h3 className="ctitle">Where in the goal</h3>
          <p className="cguide">{a.mouth.length > 0 && doc.source !== 'StatsBomb'
            ? `Where ${doc.source} records each on-target shot crossing the line, in a frame measured from the season's goals.`
            : 'Where StatsBomb records each shot ending.'}{europe ? '' : ' Understat does not record it, so 2025/26 has none.'}</p>
          <Measure>{(w) => (a.mouth.length > 0
            ? <GoalMouth width={w} cells={a.mouth} n={doc.mouthGrid} />
            : b && <GoalMouth width={w} cells={b.mouth} n={odoc!.mouthGrid} />)}</Measure>
        </section>
      )}

      <section className="plate pad" aria-label="How the shots went">
        <h3 className="ctitle">How the shots <em>went</em></h3>
        <p className="cguide">{label(doc)}. {doc.source === 'StatsBomb'
          ? 'StatsBomb also records pressure, first-time shots, one-on-ones and technique.'
          : doc.source === 'Understat' ? 'Situations as Understat records them.' : `Situations as ${doc.source} records them, in Understat's five groups.`}</p>
        <div className="bgrid">
          {a.by.map((d) => <Breakdown key={d.id} id={`lb-${d.id}`} title={d.label} rows={d.rows} />)}
        </div>
      </section>

      <p className="hint">Every figure covers at least {doc.minShots} shots. {doc.licence ?? ''}</p>
      {doc.logo && <p className="credit"><img src={`./${doc.logo}`} alt="StatsBomb" width={160} height={26} /><span className="kicker">{doc.credit}</span></p>}
    </>
  );
}
