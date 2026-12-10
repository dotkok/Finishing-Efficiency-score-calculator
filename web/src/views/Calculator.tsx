/**
 * The calculator (Round R layout; the engine path is unchanged from Round 2).
 * The player is added to the population and scored by the same
 * rankPopulation() as the board, so a real player's own numbers return their
 * board score exactly (tests/test_parity.py, hold-one-out 2,060 / 2,060).
 * Population: every forward, midfielder and defender with a shot (named).
 *
 * 2026-12-09: every number can be dragged as well as typed; the score is
 * placed on a line of everyone's; and "what one more would do" scores the
 * next goal, or the next few shots, before they happen.
 */
import { useDeferredValue, useMemo, useState } from 'react';
import type { PlayerRow, CalculatorInput } from '../engine/fes.ts';
import { inputFromRow, queryPlayers, rankPopulation, scoreCandidate, WEIGHTS } from '../engine/fes.ts';
import { keyOf, unitOf } from '../model.ts';
import { fmt, ord } from '../ui/primitives.tsx';
import { Combo } from '../ui/Picker.tsx';
import type { Option } from '../ui/Picker.tsx';
import { Measure } from '../charts/kit.tsx';
import { MiniStrip } from '../charts/MiniStrip.tsx';

type Field = 'goals' | 'xG' | 'shots' | 'games' | 'sot' | 'npgxg' | 'bc' | 'bcg';
const FIELDS: { id: Field; label: string; hint: string; step: string; need?: boolean; col: (r: PlayerRow) => number }[] = [
  { id: 'goals', label: 'Goals', hint: 'All goals', step: '1', need: true, col: (r) => r.Gls },
  { id: 'xG', label: 'xG', hint: 'Expected goals', step: '0.1', need: true, col: (r) => r.xG },
  { id: 'shots', label: 'Shots', hint: 'More than 0', step: '1', need: true, col: (r) => r.Sh },
  { id: 'games', label: 'Games', hint: 'More than 0', step: '1', need: true, col: (r) => r.Games },
  { id: 'sot', label: 'On target', hint: 'Optional', step: '1', col: (r) => r.SoT },
  { id: 'npgxg', label: 'npG − xG', hint: 'Optional; blank = no penalties', step: '0.1', col: (r) => r['np:G-xG'] },
  { id: 'bc', label: 'Big chances', hint: 'xG ≥ 0.35; optional', step: '1', col: (r) => r.BC },
  { id: 'bcg', label: 'Big-chance goals', hint: 'Optional', step: '1', col: (r) => r.BC_Goals },
];
type Values = Record<Field, string>;
const EMPTY: Values = { goals: '', xG: '', shots: '', games: '', sot: '', npgxg: '', bc: '', bcg: '' };
const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));
const COMPS = [['WGP', 'Goal overperformance'], ['SSQ', 'Shot selection'], ['CE', 'Conversion'], ['BCC', 'Big-chance finishing']] as const;

/** What a few more of something would do to the season as typed. */
const add = (v: Values, id: Field, d: number): Values => ({ ...v, [id]: String(Math.round(((num(v[id]) ?? 0) + d) * 100) / 100) });
const WHATIF: { id: string; label: string; to: (v: Values) => Values }[] = [
  { id: 'g', label: 'One more goal, same chances', to: (v) => {
    // the same shot, gone in: it was on target, and the goals no penalty gave rise with it
    const n = add(add(v, 'goals', 1), 'npgxg', v.npgxg === '' ? 0 : 1);
    return v.npgxg === '' ? { ...n, npgxg: '' } : n;
  } },
  { id: 's', label: 'Five more shots, none in', to: (v) => {
    const xps = (num(v.xG) ?? 0) / Math.max(1, num(v.shots) ?? 1);
    const n = add(add(v, 'shots', 5), 'xG', xps * 5);
    return v.npgxg === '' ? n : add(n, 'npgxg', -xps * 5);
  } },
  { id: 'w', label: 'Five fewer wasted shots', to: (v) => {
    const spare = Math.min(5, Math.max(0, (num(v.shots) ?? 0) - (num(v.goals) ?? 0) - 1));
    return add(v, 'shots', -spare);
  } },
];

function inputOf(v: Values, league: string): CalculatorInput | null {
  const [goals, xG, shots, games] = [num(v.goals), num(v.xG), num(v.shots), num(v.games)];
  if (goals === null || xG === null || !shots || !games) return null;
  if (![goals, xG, shots, games].every(Number.isFinite)) return null;
  return { league, goals, xG, shots, games, shotsOnTarget: num(v.sot), npGMinusXg: num(v.npgxg), bigChances: num(v.bc), bigChanceGoals: num(v.bcg) };
}
const score = (population: readonly PlayerRow[], v: Values, league: string) => {
  const input = inputOf(v, league);
  if (!input) return null;
  try {
    return scoreCandidate(population, input);
  } catch {
    return null;
  }
};

export function Calculator({ players, leagues }: { players: readonly PlayerRow[]; leagues: string[] }) {
  const [v, setV] = useState(EMPTY);
  const [league, setLeague] = useState(leagues.includes('Premier League') ? 'Premier League' : leagues[0]);
  const unit = unitOf(leagues);
  const [from, setFrom] = useState<string | null>(null);
  const population = useMemo(() => queryPlayers(players, { positions: ['F', 'M', 'D'] }), [players]);
  const ranked = useMemo(() => rankPopulation(population), [population]);
  const byKey = useMemo(() => new Map(population.map((r) => [keyOf(r.Player, r.Squad, r.League), r])), [population]);
  const options: Option[] = useMemo(() => ranked.map((s) => ({
    key: keyOf(s.row.Player, s.row.Squad, s.row.League), name: s.row.Player, sub: `${s.row.Squad} · ${s.row.League}`, lead: String(s.rank), tail: fmt.fes(s.fes),
  })), [ranked]);
  const ticks = useMemo(() => ranked.map((s) => ({
    key: keyOf(s.row.Player, s.row.Squad, s.row.League), name: s.row.Player, sub: `${s.row.Squad} · ${s.row.League}`, v: s.fes,
  })), [ranked]);
  /** As far as each slider goes: the most anyone has, and a little beyond. */
  const reach = useMemo(() => {
    const out = {} as Record<Field, [number, number]>;
    for (const f of FIELDS) {
      const vals = population.map(f.col).filter(Number.isFinite);
      const top = Math.max(1, ...vals);
      out[f.id] = [f.id === 'npgxg' ? Math.floor(Math.min(0, ...vals)) : 0, Math.ceil(top * 1.15)];
    }
    return out;
  }, [population]);

  // a drag sends a value a frame; the 2,000-player re-score follows when it can
  const dv = useDeferredValue(v);
  const result = useMemo(() => score(population, dv, league), [dv, league, population]);
  const whatif = useMemo(() => (result ? WHATIF.map((x) => ({ ...x, r: score(population, x.to(dv), league) })) : []), [result, dv, league, population]);

  const startFrom = (key: string) => {
    setFrom(key);
    const r = byKey.get(key);
    if (!r) return;
    const i = inputFromRow(r);
    const s = (x: number | null | undefined) => (x === null || x === undefined || Number.isNaN(x) ? '' : String(Math.round(x * 100) / 100));
    setLeague(i.league);
    setV({ goals: s(i.goals), xG: s(i.xG), shots: s(i.shots), games: s(i.games), sot: s(i.shotsOnTarget),
      npgxg: s(i.npGMinusXg), bc: s(i.bigChances), bcg: s(i.bigChanceGoals) });
  };
  const sc = result?.scored;
  const bcWarn = num(v.bc) !== null && num(v.bcg) !== null && Number(v.bcg) > Number(v.bc);
  const picked = options.find((o) => o.key === from) ?? null;
  // whose score it falls between, among the real players
  const above = sc ? [...ranked].reverse().find((s) => s.fes > sc.fes) : undefined;
  const below = sc ? ranked.find((s) => s.fes < sc.fes) : undefined;

  return (
    <div className="calc">
      <section className="plate pad" aria-label="The season">
        <div className="calc-from">
          <Combo id="calc-from" label="Start from a player" options={options} value={picked} onChange={startFrom} />
          {Object.values(v).some((x) => x !== '') && <button type="button" className="pill" onClick={() => { setV(EMPTY); setFrom(null); }}>Start again</button>}
        </div>
        <div className="calc-grid">
          <div className="field">
            <label htmlFor="calc-league" className="kicker">{unit === 'league' ? 'League' : 'Competition'}</label>
            <select id="calc-league" className="input" value={league} onChange={(e) => setLeague(e.target.value)}>
              {leagues.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>
          {FIELDS.map((f) => (
            <div key={f.id} className="field">
              <label htmlFor={`calc-${f.id}`} className="kicker">{f.label}</label>
              <input id={`calc-${f.id}`} className="input num" type="number" inputMode="decimal" step={f.step}
                min={f.id === 'npgxg' ? undefined : 0} value={v[f.id]} aria-describedby={`calc-${f.id}-h`}
                onChange={(e) => setV((o) => ({ ...o, [f.id]: e.target.value }))} />
              <input type="range" className={`scrub${v[f.id] === '' ? ' blank' : ''}`} min={reach[f.id][0]} max={reach[f.id][1]} step={f.step}
                value={num(v[f.id]) ?? (f.id === 'npgxg' ? 0 : reach[f.id][0])} aria-label={`${f.label}, slider`}
                onChange={(e) => setV((o) => ({ ...o, [f.id]: e.target.value }))} />
              <p id={`calc-${f.id}-h`} className="hint">{f.hint}</p>
            </div>
          ))}
        </div>
        {bcWarn && <p className="hint warn">Big-chance goals cannot exceed big chances.</p>}
      </section>

      <section className="plate pad calc-out" aria-label="Result">
        <p className="kicker">Score</p>
        <p className="calc-fes num" aria-live="polite">{sc ? fmt.fes(sc.fes) : '—'}</p>
        <p className="rankline num">
          {sc && result ? `#${sc.rank} of ${result.n} · ${ord(Math.round(sc.percentile))} percentile` : 'Enter goals, xG, shots and games'}
        </p>
        <div>
          <Measure>{(w) => <MiniStrip w={w} ticks={ticks} f={fmt.fes} label="FES, everyone in the calculator" mark={sc?.fes ?? null} markLabel="yours" dom={[0, 10]} onSelect={startFrom} />}</Measure>
          <p className="hint">{sc
            ? `${above ? `Below ${above.row.Player} (${fmt.fes(above.fes)})` : 'Above everyone'}${below ? `${above ? ', above' : ', the nearest'} ${below.row.Player} (${fmt.fes(below.fes)})` : ''}. Press a tick to start from that player.`
            : 'Every tick is a player. Press one to start from their season.'}</p>
        </div>
        <ul className="pbars comps">
          {COMPS.map(([k, name]) => {
            const c = sc ? sc[k] : NaN;
            return (
              <li key={k}>
                <span className="l" title={`Weight ${WEIGHTS[k]}`}>{name}</span>
                <span className="v num">{fmt.comp(c)}</span>
                <span className="track" aria-hidden="true"><span style={{ width: `${Number.isFinite(c) ? c * 100 : 0}%` }} /></span>
                <span className="p num">{Number.isFinite(c) ? (c * WEIGHTS[k]).toFixed(2) : '—'}</span>
              </li>
            );
          })}
        </ul>
        {sc && whatif.length > 0 && (
          <div className="whatif" role="group" aria-label="What one more would do">
            <p className="kicker">What if</p>
            {whatif.map((x) => {
              const d = x.r ? x.r.scored.fes - sc.fes : NaN;
              return (
                <button key={x.id} type="button" onClick={() => setV(x.to(v))}>
                  <span>{x.label}</span>
                  <span className="num">{x.r ? fmt.fes(x.r.scored.fes) : '—'}</span>
                  <span className={`num d${d > 0.004 ? ' up' : ''}`}>{!Number.isFinite(d) ? '' : Math.abs(d) < 0.005 ? '0.00' : `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}`}</span>
                </button>
              );
            })}
          </div>
        )}
        <p className="hint">Scored against every forward, midfielder and defender with a shot, by the same code as the board.</p>
      </section>
    </div>
  );
}
