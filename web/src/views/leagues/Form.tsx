/** A league's clubs through the season: each line is a club's average over its last five matches. */
import { useEffect, useMemo, useState } from 'react';
import { curveMonotoneX, line, scaleLinear, scaleTime, timeFormat, timeMonth } from 'd3';
import type { Game, LensId, OutData } from '../../out.ts';
import { dateOf, dayOf, loadGames } from '../../out.ts';
import type { ClubGame } from './figures.ts';
import { formOf, movedClub, moveOf, RUN } from './figures.ts';
import { usePoint } from './point.tsx';

const mon = timeFormat('%b');
export function Form({ out, league, by, club, setClub, w }: { out: OutData; league: string; by: LensId; club: string | null; setClub: (c: string) => void; w: number }) {
  const [games, setGames] = useState<Map<number, Game[]> | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { let on = true; loadGames().then((g) => on && setGames(g), () => on && setBad(true)); return () => { on = false; }; }, []);
  const forms = useMemo(() => {
    if (!games) return [];
    const m = new Map<string, number[]>();
    for (const o of out.rows) if (o.league === league && !movedClub(o.squad)) m.set(o.squad, [...(m.get(o.squad) ?? []), o.pid]);
    return [...m].map(([name, pids]) => ({ name, g: formOf(pids, games, by, dateOf) })).filter((f) => f.g.length >= RUN).map((f) => ({ ...f, move: moveOf(f.g) }));
  }, [games, out, league, by]);
  const p = usePoint<{ name: string; g: ClubGame }>();
  if (bad) return <p className="hint">The matches could not be loaded. Reload the page to try again.</p>;
  if (!games) return <p className="hint">Loading the matches…</p>;
  if (!forms.length) return <p className="hint">No club has five matches on record yet.</p>;

  const on = forms.find((f) => f.name === club) ?? [...forms].sort((a, b) => b.g[b.g.length - 1].run - a.g[a.g.length - 1].run)[0];
  // the first four points of a five-match average stand on fewer matches, so a line starts at the fifth
  const runs = forms.map((f) => ({ ...f, g: f.g.slice(RUN - 1) }));
  const pts = runs.flatMap((f) => f.g.map((g) => ({ name: f.name, g })));
  const H = w < 520 ? 260 : 320;
  const right = w < 520 ? 12 : 150;
  const x = scaleTime().domain([Math.min(...pts.map((q) => q.g.date)), Math.max(...pts.map((q) => q.g.date))]).range([30, w - right]);
  const y = scaleLinear().domain([Math.min(...pts.map((q) => q.g.run)), Math.max(...pts.map((q) => q.g.run))]).nice(5).range([H - 26, 12]);
  const path = line().x((g: ClubGame) => x(g.date)).y((g: ClubGame) => y(g.run)).curve(curveMonotoneX);
  const mine = runs.find((f) => f.name === on.name)!;
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    const [px, py] = [e.clientX - r.left, e.clientY - r.top];
    let best = pts[0];
    let d = Infinity;
    for (const q of pts) {
      // the chosen club's own line wins a near tie, so it can be read through the others
      const k = Math.hypot(x(q.g.date) - px, (y(q.g.run) - py) * 1.6) - (q.name === on.name ? 10 : 0);
      if (k < d) { d = k; best = q; }
    }
    return best;
  };
  const look = (e: React.PointerEvent) => { const q = near(e); p.show(`${q.name}|${q.g.day}`, q, x(q.g.date), y(q.g.run)); };
  const hot = p.item && runs.find((f) => f.name === p.item!.name);
  const moved = forms.filter((f) => Number.isFinite(f.move)).sort((a, b) => b.move - a.move);
  const say = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
  const chip = (f: (typeof moved)[number]) => <button key={f.name} type="button" className="chip" aria-pressed={f.name === on.name} onClick={() => setClub(f.name)}>{f.name} <span className="num">{say(f.move)}</span></button>;
  return (
    <>
      <div className="lx-form" ref={p.box}>
        <svg width={w} height={H} role="img" aria-label={`${on.name}: ${mine.g.map((g) => `${dayOf({ day: g.day } as Game)} ${g.run.toFixed(1)}`).join(', ')}.`}
          onPointerMove={look} onPointerDown={look} onPointerLeave={p.hide} onClick={(e) => setClub(near(e).name)}>
          {y.ticks(5).map((t: number) => <g key={t} className={t === 5 ? 'grid five' : 'grid'}><line x1={30} x2={w - right} y1={y(t)} y2={y(t)} /><text x={24} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {x.ticks(timeMonth).map((t: Date) => <text key={+t} className="axis" x={x(t)} y={H - 6}>{mon(t)}</text>)}
          {runs.filter((f) => f !== mine).map((f) => <path key={f.name} className={`run${f === hot ? ' hot' : ''}`} d={path(f.g) ?? ''} />)}
          <path className="run on" d={path(mine.g) ?? ''} />
          {mine.g.map((g) => <circle key={g.day} className="on" cx={x(g.date)} cy={y(g.run)} r={3} />)}
          {p.item && <circle className="at" cx={x(p.item.g.date)} cy={y(p.item.g.run)} r={5.5} />}
          {right > 100 && <text className="end" x={x(mine.g[mine.g.length - 1].date) + 10} y={y(mine.g[mine.g.length - 1].run) + 4}>{on.name}</text>}
        </svg>
        {p.tip(({ name, g }) => (
          <>
            <p className="tip-name">{name}</p>
            <p className="tip-sub">{dayOf({ day: g.day } as Game)}, {g.home ? 'home to' : 'away to'} {g.opp}</p>
            <p className="tip-nums num">last five {g.run.toFixed(1)} · this match {g.v.toFixed(1)}</p>
          </>
        ))}
      </div>
      {moved.length > 3 && (
        <div className="lx-moved">
          <p><span className="kicker">Furthest up</span>{moved.slice(0, 3).map(chip)}</p>
          <p><span className="kicker">Furthest down</span>{moved.slice(-3).reverse().map(chip)}</p>
        </div>
      )}
    </>
  );
}
export const clubNames = (out: OutData, league: string) => [...new Set(out.rows.filter((o) => o.league === league && !movedClub(o.squad)).map((o) => o.squad))].sort((a, b) => a.localeCompare(b));
