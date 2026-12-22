/** Club by club: a league's clubs as a table that sorts, and the chosen one beside it with its players. */
import { useMemo, useState } from 'react';
import type { Ranked } from '../../model.ts';
import type { LensId } from '../../out.ts';
import { lensOf, SKILLS } from '../../out.ts';
import { fmt, ord, say } from '../../ui/primitives.tsx';
import { Measure } from '../../charts/kit.tsx';
import { MiniStrip } from '../../charts/MiniStrip.tsx';
import { signed2 } from './Even.tsx';
import type { Club, Strength } from './figures.ts';
import { avg, placeIn, spreadOf } from './figures.ts';

interface Col { id: string; head: string; title: string; get: (c: Club) => number; f: (v: number) => string; tint?: boolean }
const n1 = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const sum = (c: Club, k: 'gls' | 'xg' | 'sh') => c.rows.reduce((t, r) => t + (r.totals?.[k] ?? NaN), 0);

export function Clubs({ clubs, strong, by, nBest, unit, club, setClub, onOpen, onClub }: {
  clubs: Club[]; strong: ReadonlyMap<string, Strength> | null; by: LensId | null; nBest: number; unit: string;
  club: string | null; setClub: (c: string) => void; onOpen: (key: string) => void; onClub: (c: string) => void;
}) {
  const scored = by !== null;
  const cols: Col[] = useMemo(() => {
    const best: Col = { id: 'best', head: `Top ${nBest}`, title: `Players among the best ${nBest}`, get: (c) => c.best, f: String };
    if (scored) return [
      best,
      ...(strong ? [{ id: 'xgd', head: 'xG diff', title: 'Expected goals less the other side’s, a game', get: (c: Club) => strong.get(c.name)?.v ?? NaN, f: signed2 }] : []),
      { id: 'all', head: 'All', title: 'Overall', get: (c) => c.all, f: n1, tint: true },
      ...SKILLS.map((l) => ({ id: l.id as string, head: l.col, title: l.name, get: (c: Club) => c.s[l.i], f: n1, tint: true })),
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
  }, [scored, clubs, strong, nBest]);
  const [picked, setPicked] = useState<string | null>(null);
  const sort = cols.find((c) => c.id === picked) ?? cols.find((c) => c.id === by) ?? cols.find((c) => c.id === 'all')!;
  // a club with too few players here goes under the ones that can be placed
  const rows = useMemo(() => [...clubs].sort((a, b) => Number(a.thin) - Number(b.thin) || (sort.get(b) || -99) - (sort.get(a) || -99)), [clubs, sort]);
  const scale = useMemo(() => new Map(cols.map((c) => { const v = clubs.filter((k) => !k.thin).map(c.get); return [c.id, { m: avg(v), sd: spreadOf(v) || 1 }]; })), [clubs, cols]);
  const tint = (c: Col, k: Club) => {
    if (!c.tint || k.thin || !Number.isFinite(c.get(k))) return undefined;
    const s = scale.get(c.id)!;
    const z = Math.max(0, Math.min(2, (c.get(k) - s.m) / s.sd));
    return z > 0.25 ? { background: `color-mix(in srgb, var(--gold) ${Math.round(z * 19)}%, transparent)` } : undefined;
  };
  const chosen = clubs.find((c) => c.name === club) ?? rows[0];
  if (!chosen) return <p className="empty">No clubs on these filters.</p>;
  return (
    <div className="lx-clubs">
      <p className="hint lx-slide">Slide the table sideways for the other scores.</p>
      <div className="lx-scroll" tabIndex={0} role="region" aria-label="Clubs">
        <table>
          <thead><tr>
            <th scope="col" className="club">Club</th>
            {cols.map((c) => (
              <th key={c.id} scope="col" aria-sort={c === sort ? 'descending' : undefined}><button type="button" title={c.title} aria-label={`Sort by ${c.title}`} onClick={() => setPicked(c.id)}>{c.head}</button></th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((k) => (
              <tr key={k.name} className={`${k === chosen ? 'on' : ''}${k.thin ? ' thin' : ''}`} onClick={() => setClub(k.name)}>
                <th scope="row" className="club"><button type="button" aria-pressed={k === chosen} onClick={(e) => { e.stopPropagation(); setClub(k.name); }}>{k.name}</button></th>
                {cols.map((c) => <td key={c.id} className={`num${c === sort ? ' by' : ''}`} style={tint(c, k)}>{c.f(c.get(k))}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ClubCard key={chosen.name} club={chosen} clubs={clubs} cols={cols.filter((c) => c.tint)} nBest={nBest} unit={unit} by={by} setClub={setClub} onOpen={onOpen} onClub={onClub} />
    </div>
  );
}

function ClubCard({ club, clubs, cols, nBest, unit, by, setClub, onOpen, onClub }: {
  club: Club; clubs: Club[]; cols: Col[]; nBest: number; unit: string; by: LensId | null;
  setClub: (c: string) => void; onOpen: (key: string) => void; onClub: (c: string) => void;
}) {
  const [every, setEvery] = useState(false);
  const placed = clubs.filter((c) => !c.thin);
  const place = placeIn(clubs, club, (c) => c.all);
  const vals = cols.flatMap((c) => placed.map(c.get)).filter(Number.isFinite);
  const same = by !== null;
  const shown = every ? club.rows : club.rows.slice(0, 6);
  return (
    <aside className="lx-club" aria-label={club.name}>
      <h4>{club.name}</h4>
      <p className="lx-sub">{club.thin ? 'Too few players here to place' : `${ord(place)} of ${placed.length} in the ${unit}`} · {club.rows.length} players · {club.best} of the best {nBest}</p>
      <div className="lines">
        {cols.map((c) => {
          const n = placeIn(clubs, club, c.get);
          return (
            <div key={c.id}>
              <span>{c.title.startsWith('Average') ? 'Finishing' : c.title}</span>
              <Measure>{(w) => <MiniStrip w={w} f={c.f} label={`${c.title}, every club`} mark={c.get(club)} markLabel={club.name} dom={same ? [Math.min(...vals), Math.max(...vals)] : undefined}
                ticks={placed.map((k) => ({ key: `club:${k.name}`, name: k.name, sub: c.title, v: c.get(k) }))} onSelect={(k) => setClub(k.slice(5))} />}</Measure>
              <span className="num">{n ? ord(n) : '—'}</span>
            </div>
          );
        })}
      </div>
      <h5 className="kicker">Its players{by && by !== 'all' ? `, by ${lensOf(by).name.toLowerCase()}` : ''}</h5>
      <ol>
        {shown.map((r: Ranked) => (
          <li key={r.key}><button type="button" onClick={() => onOpen(r.key)} className={r.rank <= 10 ? 'top10' : undefined}>
            <span className="name">{r.name}</span><span className="num pl">#{r.rank}{r.mix ? ` ${r.mix}` : ''}</span><b className="num">{say(r)}</b>
          </button></li>
        ))}
      </ol>
      <p className="lx-acts">
        {club.rows.length > 6 && <button type="button" className="pill" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'First six' : `All ${club.rows.length}`}</button>}
        <button type="button" className="pill" onClick={() => onClub(club.name)}>Open on the board</button>
      </p>
    </aside>
  );
}
