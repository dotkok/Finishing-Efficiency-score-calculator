/** Club by club: a league's clubs as a table that sorts; a name opens the club's own page (ClubPage.tsx). */
import { useMemo, useState } from 'react';
import type { LensId } from '../../out.ts';
import { SKILLS } from '../../out.ts';
import { fmt } from '../../ui/primitives.tsx';
import { UNSTEADY } from './club.ts';
import { signed2 } from './Even.tsx';
import type { Club, Strength } from './figures.ts';
import { avg, spreadOf } from './figures.ts';

export interface Col { id: string; head: string; title: string; get: (c: Club) => number; f: (v: number) => string; tint?: boolean; /** Shown, and no order made of it. */ loose?: boolean }
const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const sum = (c: Club, k: 'gls' | 'xg' | 'sh') => c.rows.reduce((t, r) => t + (r.totals?.[k] ?? NaN), 0);

/** What the clubs are told by: the scores this season, the finishing in any other. */
export function columns(clubs: readonly Club[], strong: ReadonlyMap<string, Strength> | null, scored: boolean, nBest: number): Col[] {
    const best: Col = { id: 'best', head: `Top ${nBest}`, title: `Players among the best ${nBest}`, get: (c) => c.best, f: String };
    if (scored) return [
      best,
      ...(strong ? [{ id: 'xgd', head: 'xG diff', title: 'Expected goals less the other side’s, a game', get: (c: Club) => strong.get(c.name)?.v ?? NaN, f: signed2 }] : []),
      { id: 'all', head: 'All', title: 'Overall', get: (c) => c.all, f: n1, tint: true },
      ...SKILLS.map((l) => ({ id: l.id as string, head: l.col, title: l.name, get: (c: Club) => c.s[l.i], f: n1, tint: !UNSTEADY.includes(l.id), loose: UNSTEADY.includes(l.id) })),
    ];
    const totals = clubs.some((c) => c.rows.some((r) => r.totals));
    return [
      best,
      { id: 'all', head: 'FES', title: 'Average finishing score of its players here', get: (c) => c.all, f: fmt.fes, tint: true },
      ...(totals ? [
        { id: 'gls', head: 'Goals', title: 'Goals by its players here', get: (c: Club) => sum(c, 'gls'), f: (v: number) => String(Math.round(v)) },
        { id: 'xg', head: 'xG', title: 'Their expected goals', get: (c: Club) => sum(c, 'xg'), f: fmt.xg },
        { id: 'gmx', head: 'G − xG', title: 'Goals less expected goals', get: (c: Club) => sum(c, 'gls') - sum(c, 'xg'), f: fmt.signed, tint: true },
        { id: 'conv', head: 'Conv.', title: 'Goals a shot', get: (c: Club) => sum(c, 'gls') / sum(c, 'sh'), f: fmt.rate, tint: true },
      ] : []),
    ];
}

export function Clubs({ clubs, strong, by, nBest, openClub }: { clubs: Club[]; strong: ReadonlyMap<string, Strength> | null; by: LensId | null; nBest: number; openClub: (c: string) => void }) {
  const cols = useMemo(() => columns(clubs, strong, by !== null, nBest), [clubs, strong, by, nBest]);
  const [picked, setPicked] = useState<string | null>(null);
  const sort = cols.find((c) => c.id === picked) ?? cols.find((c) => c.id === by && !c.loose) ?? cols.find((c) => c.id === 'all')!;
  // a club with too few players here goes under the ones that can be placed
  const rows = useMemo(() => [...clubs].sort((a, b) => Number(a.thin) - Number(b.thin) || (sort.get(b) || -99) - (sort.get(a) || -99)), [clubs, sort]);
  const scale = useMemo(() => new Map(cols.map((c) => { const v = clubs.filter((k) => !k.thin).map(c.get); return [c.id, { m: avg(v), sd: spreadOf(v) || 1 }]; })), [clubs, cols]);
  const tint = (c: Col, k: Club) => {
    if (!c.tint || k.thin || !Number.isFinite(c.get(k))) return undefined;
    const s = scale.get(c.id)!;
    const z = Math.max(0, Math.min(2, (c.get(k) - s.m) / s.sd));
    return z > 0.25 ? { background: `color-mix(in srgb, var(--gold) ${Math.round(z * 19)}%, transparent)` } : undefined;
  };
  if (!rows.length) return <p className="empty">No clubs on these filters.</p>;
  return (
    <div className="lx-clubs">
      <p className="hint lx-slide">Slide the table sideways for the other scores.</p>
      <div className="lx-scroll" tabIndex={0} role="region" aria-label="Clubs">
        <table>
          <thead><tr>
            <th scope="col" className="club">Club</th>
            {cols.map((c) => (
              <th key={c.id} scope="col" aria-sort={c === sort ? 'descending' : undefined}>{c.loose ? <span title={`${c.title}: changes too much from match to match to put clubs in order by`}>{c.head}*</span>
                : <button type="button" title={c.title} aria-label={`Sort by ${c.title}`} onClick={() => setPicked(c.id)}>{c.head}</button>}</th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((k) => (
              <tr key={k.name} className={k.thin ? 'thin' : undefined} onClick={() => openClub(k.name)}>
                <th scope="row" className="club"><button type="button" onClick={(e) => { e.stopPropagation(); openClub(k.name); }}>{k.name}</button></th>
                {cols.map((c) => <td key={c.id} className={`num${c === sort ? ' by' : ''}${c.loose ? ' loose' : ''}`} style={tint(c, k)}>{c.f(c.get(k))}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cols.some((c) => c.loose) && <p className="hint">* A club’s duels change so much from match to match that an order made of them would be mostly chance.</p>}
    </div>
  );
}
