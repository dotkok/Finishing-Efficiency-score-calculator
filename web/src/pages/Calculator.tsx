/**
 * pages/calculator.py, ported, with its maths replaced by the engine.
 *
 * The Dash calculator re-implemented the formula and disagreed with the board
 * by a median 2.52 points (plan section 2.3). This one adds the player to the
 * population and runs the SAME rankPopulation() as the board, so a real
 * player's numbers return their board score exactly (tests/test_parity.py:
 * 2,060 / 2,060). Doing that needs two things the old form did not ask for:
 * the league (conversion is compared with its average) and, optionally, big
 * chances (without them only 865 of 2,060 players match the board).
 */
import { useEffect, useMemo, useState } from 'react';
import type { PageProps } from '../App.tsx';
import { rankForCharts } from '../data.ts';
import { queryPlayers, scoreCandidate } from '../engine/fes.ts';
import type { CalculatorInput } from '../engine/fes.ts';
import { card, MONO, SANS, SectionHeader } from '../components/ui.tsx';

type Field = 'goals' | 'xG' | 'shots' | 'games' | 'sot' | 'npgxg' | 'bc' | 'bcg';

const FIELDS: { id: Field; label: string; placeholder: string; hint: string; step: string }[] = [
  { id: 'goals', label: 'Goals', placeholder: 'e.g. 12', hint: 'Total goals scored', step: '1' },
  { id: 'xG', label: 'xG', placeholder: 'e.g. 9.5', hint: 'Expected goals', step: '0.1' },
  { id: 'shots', label: 'Shots', placeholder: 'e.g. 65', hint: 'Total shots attempted', step: '1' },
  { id: 'games', label: 'Games', placeholder: 'e.g. 30', hint: 'Matches played', step: '1' },
  { id: 'sot', label: 'Shots on Target', placeholder: 'e.g. 28', hint: 'Optional — improves SSQ', step: '1' },
  { id: 'npgxg', label: 'npG-xG', placeholder: 'e.g. 1.5', hint: 'Optional — non-pen goals minus xG; blank assumes no penalties', step: '0.1' },
  { id: 'bc', label: 'Big Chances', placeholder: 'e.g. 14', hint: 'Optional — shots with xG ≥ 0.35', step: '1' },
  { id: 'bcg', label: 'Big-Chance Goals', placeholder: 'e.g. 7', hint: 'Optional — goals from those shots', step: '1' },
];

const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));

function Result({ label, value, color = 'var(--accent)' }: { label: string; value: string; color?: string }) {
  return (
    <div style={{ textAlign: 'center', flex: '1 1 120px' }}>
      <p style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1.4px',
        marginBottom: '4px', fontFamily: MONO }}>{label}</p>
      <p aria-live="polite" style={{ fontSize: '28px', fontWeight: 800, color, lineHeight: 1, fontFamily: SANS }}>{value}</p>
    </div>
  );
}

const fieldLabel = {
  display: 'block', marginBottom: '6px', fontSize: '9px', fontWeight: 600, color: 'var(--text3)',
  textTransform: 'uppercase', letterSpacing: '1.4px', fontFamily: MONO,
} as const;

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
    if (goals === null || xG === null || !shots || !games) return null; // as on Dash: shots and games must be > 0
    const input: CalculatorInput = {
      league, goals, xG, shots, games,
      shotsOnTarget: num(v.sot), npGMinusXg: num(v.npgxg), bigChances: num(v.bc), bigChanceGoals: num(v.bcg),
    };
    if ([goals, xG, shots, games].some((x) => !Number.isFinite(x))) return null;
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
    <div className="page-container">
      <SectionHeader eyebrow="CALCULATOR" title="Calculate a Finishing Efficiency Score"
        subtitle="Enter player stats to compute a live FES score and compare against the dataset average." />

      <div style={{ ...card, padding: '24px', marginBottom: '18px', maxWidth: '720px' }}>
        <p style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text)', marginBottom: '16px', fontFamily: SANS,
          textTransform: 'uppercase', letterSpacing: '1px' }}>Player Stats</p>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
            <label htmlFor="calc-league" style={fieldLabel}>League</label>
            <select id="calc-league" className="fes-input" value={league} onChange={(e) => setLeague(e.target.value)}
              style={{ width: '100%', padding: '8px 10px' }}>
              {ds.leagues.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <p className="calc-hint">CE compares conversion with this league&apos;s average</p>
          </div>
          {FIELDS.map((fd) => (
            <div key={fd.id} style={{ flex: '1 1 140px', minWidth: '130px' }}>
              <label htmlFor={`calc-${fd.id}`} style={fieldLabel}>{fd.label}</label>
              <input id={`calc-${fd.id}`} type="number" inputMode="decimal" min={fd.id === 'npgxg' ? undefined : 0}
                step={fd.step} placeholder={fd.placeholder} value={v[fd.id]} className="fes-input"
                onChange={(e) => setV((o) => ({ ...o, [fd.id]: e.target.value }))}
                style={{ width: '100%', padding: '8px 12px', fontSize: '13px' }} />
              <p className="calc-hint">{fd.hint}</p>
            </div>
          ))}
        </div>
        {bcWarn && <p className="calc-hint" style={{ color: 'var(--danger)' }}>Big-chance goals cannot exceed big chances.</p>}
      </div>

      <div style={{ ...card, padding: '20px 24px', marginBottom: '18px', maxWidth: '720px' }}>
        <p style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text)', marginBottom: '14px', fontFamily: SANS,
          textTransform: 'uppercase', letterSpacing: '1px' }}>Formula Breakdown</p>
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', justifyContent: 'center', marginBottom: '14px' }}>
          <Result label="WGP (35%)" value={s ? f3(s.WGP) : '—'} color="#00d4ff" />
          <Result label="SSQ (25%)" value={s ? f3(s.SSQ) : '—'} color="#f59e0b" />
          <Result label="CE (25%)" value={s ? f3(s.CE) : '—'} color="#a78bfa" />
          <Result label="BCC (15%)" value={s ? f3(s.BCC) : '—'} color="#34d399" />
        </div>
        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '14px 0' }} />
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
          <Result label="FES Score" value={s && !Number.isNaN(s.fes) ? s.fes.toFixed(2) : '—'} />
          <Result label="Dataset Avg" value={datasetAvg.toFixed(2)} color="var(--text2)" />
          <Result label="Percentile" value={s ? `${s.percentile.toFixed(0)}th` : '—'} color="#fbbf24" />
        </div>
        {result && (
          <p className="calc-hint" style={{ textAlign: 'center', marginTop: '12px' }}>
            Ranked #{s!.rank} of {result.n}: every forward, midfielder and defender with a shot, plus yours.
            Components are 0–1 within that group.
          </p>
        )}
      </div>

      <div style={{ ...card, padding: '20px 24px', maxWidth: '720px' }}>
        <p style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text)', marginBottom: '10px', fontFamily: SANS,
          textTransform: 'uppercase', letterSpacing: '1px' }}>How FES Works</p>
        <div style={{ color: 'var(--text2)', fontSize: '12px', lineHeight: 1.8, fontFamily: MONO }}>
          <p>FES = 0.35×WGP + 0.25×SSQ + 0.25×CE + 0.15×BCC</p>
          <ul style={{ paddingLeft: '18px', marginTop: '8px' }}>
            <li>WGP — Goal Overperformance: (Goals − xG) × shot difficulty boost</li>
            <li>SSQ — Shot Selection Quality: xG/shot × accuracy rate</li>
            <li>CE — Conversion Efficiency: goals/shot vs league average</li>
            <li>BCC — Clinical Finishing: big-chance conversion or npG-xG/games</li>
          </ul>
          <p style={{ marginTop: '8px', color: 'var(--text3)' }}>
            Each component is min-max normalised, then the weighted sum is rescaled to 0–10. Your player is scored
            inside the same population as the leaderboard, by the same code.
          </p>
        </div>
      </div>
    </div>
  );
}
