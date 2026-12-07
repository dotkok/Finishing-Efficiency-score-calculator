/**
 * The calculator (Round R layout; the engine path is unchanged from Round 2).
 * The player is added to the population and scored by the same
 * rankPopulation() as the board, so a real player's own numbers return their
 * board score exactly (tests/test_parity.py, hold-one-out 2,060 / 2,060).
 * Population: every forward, midfielder and defender with a shot (named).
 */
import { useMemo, useState } from 'react';
import type { PlayerRow, CalculatorInput } from '../engine/fes.ts';
import { inputFromRow, queryPlayers, scoreCandidate, WEIGHTS } from '../engine/fes.ts';
import { fmt } from '../ui/primitives.tsx';

type Field = 'goals' | 'xG' | 'shots' | 'games' | 'sot' | 'npgxg' | 'bc' | 'bcg';
const FIELDS: { id: Field; label: string; hint: string; step: string; need?: boolean }[] = [
  { id: 'goals', label: 'Goals', hint: 'All goals', step: '1', need: true },
  { id: 'xG', label: 'xG', hint: 'Expected goals', step: '0.1', need: true },
  { id: 'shots', label: 'Shots', hint: 'More than 0', step: '1', need: true },
  { id: 'games', label: 'Games', hint: 'More than 0', step: '1', need: true },
  { id: 'sot', label: 'On target', hint: 'Optional', step: '1' },
  { id: 'npgxg', label: 'npG − xG', hint: 'Optional; blank = no penalties', step: '0.1' },
  { id: 'bc', label: 'Big chances', hint: 'xG ≥ 0.35; optional', step: '1' },
  { id: 'bcg', label: 'Big-chance goals', hint: 'Optional', step: '1' },
];
const EMPTY: Record<Field, string> = { goals: '', xG: '', shots: '', games: '', sot: '', npgxg: '', bc: '', bcg: '' };
const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));
const COMPS = [['WGP', 'Goal overperformance'], ['SSQ', 'Shot selection'], ['CE', 'Conversion'], ['BCC', 'Big-chance finishing']] as const;

export function Calculator({ players, leagues }: { players: readonly PlayerRow[]; leagues: string[] }) {
  const [v, setV] = useState(EMPTY);
  const [league, setLeague] = useState(leagues.includes('Premier League') ? 'Premier League' : leagues[0]);
  const [from, setFrom] = useState('');
  const population = useMemo(() => queryPlayers(players, { positions: ['F', 'M', 'D'] }), [players]);
  const byName = useMemo(() => new Map(population.map((r) => [`${r.Player} — ${r.Squad}`, r])), [population]);

  const result = useMemo(() => {
    const [goals, xG, shots, games] = [num(v.goals), num(v.xG), num(v.shots), num(v.games)];
    if (goals === null || xG === null || !shots || !games) return null;
    if (![goals, xG, shots, games].every(Number.isFinite)) return null;
    const input: CalculatorInput = { league, goals, xG, shots, games, shotsOnTarget: num(v.sot),
      npGMinusXg: num(v.npgxg), bigChances: num(v.bc), bigChanceGoals: num(v.bcg) };
    try {
      return scoreCandidate(population, input);
    } catch {
      return null;
    }
  }, [v, league, population]);

  const startFrom = (key: string) => {
    setFrom(key);
    const r = byName.get(key);
    if (!r) return;
    const i = inputFromRow(r);
    const s = (x: number | null | undefined) => (x === null || x === undefined || Number.isNaN(x) ? '' : String(x));
    setLeague(i.league);
    setV({ goals: s(i.goals), xG: s(i.xG), shots: s(i.shots), games: s(i.games), sot: s(i.shotsOnTarget),
      npgxg: s(i.npGMinusXg), bc: s(i.bigChances), bcg: s(i.bigChanceGoals) });
  };
  const sc = result?.scored;
  const bcWarn = num(v.bc) !== null && num(v.bcg) !== null && Number(v.bcg) > Number(v.bc);

  return (
    <div className="calc">
      <section className="plate pad" aria-label="The season">
        <div className="field">
          <label htmlFor="calc-from" className="kicker">Start from a player</label>
          <input id="calc-from" className="input" type="search" list="calc-from-l" value={from} autoComplete="off"
            placeholder="Search a player…" onChange={(e) => startFrom(e.target.value)} />
          <datalist id="calc-from-l">{[...byName.keys()].map((k) => <option key={k} value={k} />)}</datalist>
        </div>
        <div className="calc-grid">
          <div className="field">
            <label htmlFor="calc-league" className="kicker">League</label>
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
              <p id={`calc-${f.id}-h`} className="hint">{f.hint}</p>
            </div>
          ))}
        </div>
        {bcWarn && <p className="hint warn">Big-chance goals cannot exceed big chances.</p>}
      </section>

      <section className="plate pad calc-out" aria-label="Result" aria-live="polite">
        <p className="kicker">Score</p>
        <p className="calc-fes num">{sc ? fmt.fes(sc.fes) : '—'}</p>
        <p className="rankline num">
          {sc && result ? `#${sc.rank} of ${result.n} · ${fmt.pct(sc.percentile)}th percentile` : 'Enter goals, xG, shots and games'}
        </p>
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
        <p className="hint">Scored against every forward, midfielder and defender with a shot, by the same code as the board.</p>
      </section>
    </div>
  );
}
