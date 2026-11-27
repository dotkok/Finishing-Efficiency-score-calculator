/**
 * The calculator (pages/calculator.py), on the engine: the player is added to
 * the population and scored by the SAME rankPopulation() as the board, so a
 * real player's numbers return their board score exactly (test_parity.py:
 * 2,060 / 2,060). That needs the league (CE compares with its average) and,
 * optionally, big chances (without them only 865 of 2,060 match the board).
 */
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts } from '../data.ts';
import { queryPlayers, scoreCandidate } from '../engine/fes.ts';
import type { CalculatorInput } from '../engine/fes.ts';
import { PageHead } from '../components/ui.tsx';

type Field = 'goals' | 'xG' | 'shots' | 'games' | 'sot' | 'npgxg' | 'bc' | 'bcg';

const FIELDS: { id: Field; label: string; placeholder: string; hint: string; step: string }[] = [
  { id: 'goals', label: 'Goals', placeholder: 'e.g. 12', hint: 'Total goals scored', step: '1' },
  { id: 'xG', label: 'xG', placeholder: 'e.g. 9.5', hint: 'Expected goals', step: '0.1' },
  { id: 'shots', label: 'Shots', placeholder: 'e.g. 65', hint: 'Total shots attempted', step: '1' },
  { id: 'games', label: 'Games', placeholder: 'e.g. 30', hint: 'Matches played', step: '1' },
  { id: 'sot', label: 'Shots on target', placeholder: 'e.g. 28', hint: 'Optional: improves SSQ', step: '1' },
  { id: 'npgxg', label: 'npG − xG', placeholder: 'e.g. 1.5', hint: 'Optional: non-penalty goals minus xG; blank assumes no penalties', step: '0.1' },
  { id: 'bc', label: 'Big chances', placeholder: 'e.g. 14', hint: 'Optional: shots with xG ≥ 0.35', step: '1' },
  { id: 'bcg', label: 'Big-chance goals', placeholder: 'e.g. 7', hint: 'Optional: goals from those shots', step: '1' },
];

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));

function Result({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <div>
      <p className="kicker">{label}</p>
      <p className={`v${gold ? ' gold' : ''}`} aria-live="polite">{value}</p>
    </div>
  );
}

export function Calculator({ ds, setBoard }: PageProps) {
  const [v, setV] = useState<Record<Field, string>>({
    goals: '', xG: '', shots: '', games: '', sot: '', npgxg: '', bc: '', bcg: '' });
  const [league, setLeague] = useState(ds.leagues.includes('Premier League') ? 'Premier League' : ds.leagues[0]);

  // the old /calculator's population: F+M+D, all leagues, Sh > 0
  const population = useMemo(() => queryPlayers(ds.players, { positions: ['F', 'M', 'D'] }), [ds]);
  const board = useMemo(() => rankForCharts(population), [population]);
  useEffect(() => setBoard(board), [board, setBoard]);
  const datasetAvg = useMemo(
    () => board.reduce((s, p) => s + Number(p['Finishing Efficiency'] ?? 0), 0) / (board.length || 1), [board]);

  const result = useMemo(() => {
    const goals = num(v.goals);
    const xG = num(v.xG);
    const shots = num(v.shots);
    const games = num(v.games);
    if (goals === null || xG === null || !shots || !games) return null; // shots and games must be > 0
    if ([goals, xG, shots, games].some((x) => !Number.isFinite(x))) return null;
    const input: CalculatorInput = {
      league, goals, xG, shots, games,
      shotsOnTarget: num(v.sot), npGMinusXg: num(v.npgxg), bigChances: num(v.bc), bigChanceGoals: num(v.bcg),
    };
    try {
      return scoreCandidate(population, input);
    } catch {
      return null;
    }
  }, [v, league, population]);

  const f3 = (x: number | undefined) => (x === undefined || Number.isNaN(x) ? '—' : x.toFixed(3));
  const s = result?.scored;
  const bcWarn = num(v.bc) !== null && num(v.bcg) !== null && Number(v.bcg) > Number(v.bc);

  return (
    <div className="wrap page calc">
      <PageHead kicker="Calculator" title={<>Calculate a <em>score</em></>}
        lede="Enter a player's season and score it against every forward, midfielder and defender with a shot, by the same code as the board." />

      <div className="stack">
        <section className="plate plate-pad" aria-label="Player stats">
          <h2 className="plate-title">The <em>season</em></h2>
          <div className="calc-grid">
            <div className="field">
              <label htmlFor="calc-league" className="kicker">League</label>
              <select id="calc-league" className="input" value={league} onChange={(e) => setLeague(e.target.value)}>
                {ds.leagues.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <p className="hint">Conversion is compared with this league&apos;s average</p>
            </div>
            {FIELDS.map((fd) => (
              <div key={fd.id} className="field">
                <label htmlFor={`calc-${fd.id}`} className="kicker">{fd.label}</label>
                <input id={`calc-${fd.id}`} type="number" inputMode="decimal" min={fd.id === 'npgxg' ? undefined : 0}
                  step={fd.step} placeholder={fd.placeholder} value={v[fd.id]} className="input num"
                  onChange={(e) => setV((o) => ({ ...o, [fd.id]: e.target.value }))} />
                <p className="hint">{fd.hint}</p>
              </div>
            ))}
          </div>
          {bcWarn && <p className="hint warn">Big-chance goals cannot exceed big chances.</p>}
        </section>

        <section className="plate plate-pad" aria-label="Result">
          <h2 className="plate-title">The <em>breakdown</em></h2>
          <div className="results">
            <Result label="WGP · 35%" value={s ? f3(s.WGP) : '—'} />
            <Result label="SSQ · 25%" value={s ? f3(s.SSQ) : '—'} />
            <Result label="CE · 25%" value={s ? f3(s.CE) : '—'} />
            <Result label="BCC · 15%" value={s ? f3(s.BCC) : '—'} />
          </div>
          <hr className="rule" />
          <div className="results">
            <Result label="FES" value={s && !Number.isNaN(s.fes) ? s.fes.toFixed(2) : '—'} gold />
            <Result label="Dataset average" value={datasetAvg.toFixed(2)} />
            <Result label="Percentile" value={s ? `${s.percentile.toFixed(0)}th` : '—'} />
          </div>
          {result && (
            <p className="hint" style={{ textAlign: 'center', marginTop: 14 }}>
              Ranked <span className="num">#{s!.rank}</span> of <span className="num">{result.n}</span>: every forward,
              midfielder and defender with a shot, plus yours. Components are 0–1 within that group.
            </p>
          )}
        </section>

        <section className="plate plate-pad method" aria-label="How FES works">
          <h2 className="plate-title">How FES <em>works</em></h2>
          <p className="num">FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC</p>
          <ul>
            <li>WGP, goal overperformance: (goals − xG) × a shot-difficulty boost</li>
            <li>SSQ, shot selection quality: xG per shot × accuracy</li>
            <li>CE, conversion efficiency: goals per shot against the league average</li>
            <li>BCC, clinical finishing: big-chance conversion, or npG − xG per game</li>
          </ul>
          <p className="hint" style={{ marginTop: 10 }}>
            Each component is min-max normalised, then the weighted sum is rescaled to 0–10. Your player is scored
            inside the same population as the leaderboard, by the same code.
          </p>
        </section>
      </div>
    </div>
  );
}
