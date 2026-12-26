/** Where the best play: a dot a player, best first, each league beside the share an even split between clubs would give it. */
import { useMemo } from 'react';
import type { Ranked } from '../../model.ts';
import { say, sayName } from '../../ui/primitives.tsx';
import { evenShare, theBest } from './figures.ts';
import { usePoint, walk } from './point.tsx';

export function Best({ board, n, leagues, clubs, groups, onOpen, onLeague }: {
  board: readonly Ranked[]; n: number; leagues: string[]; clubs: ReadonlyMap<string, number>;
  /** The positions side by side, or one group of everyone listed. */
  groups: { name: string; role: number | null }[];
  onOpen: (key: string) => void; onLeague: (lg: string) => void;
}) {
  const best = useMemo(() => theBest(board, n), [board, n]);
  const even = useMemo(() => evenShare(best.length, clubs), [best, clubs]);
  const p = usePoint<Ranked>();
  const count = (lg: string) => best.filter((r) => r.league === lg).length;
  const top = Math.max(...leagues.map(count), ...even.values(), 1);
  return (
    <div className="lx-best" ref={p.box} style={{ ['--groups' as string]: groups.length }}>
      <div className="row head kicker" aria-hidden="true"><span />{groups.map((g) => <span key={g.name}>{g.name}</span>)}<span>Of {best.length}</span></div>
      {leagues.map((lg, li) => (
        <div key={lg} className="row" data-lg={li} role="group" aria-label={`${lg}: ${count(lg)} of the best ${best.length}; an even share would be ${Math.round(even.get(lg) ?? 0)}`} onKeyDown={walk}>
          <button type="button" className="link lx-name" onClick={() => onLeague(lg)}>{lg}</button>
          {groups.map((g, gi) => {
            const rows = best.filter((r) => r.league === lg && (g.role === null || r.o?.role === g.role));
            const first = groups.slice(0, gi).every((h) => !best.some((r) => r.league === lg && r.o?.role === h.role));
            return (
              <span key={g.name} className="cell">
                {groups.length > 1 && <span className="kicker g">{g.name}</span>}
                <span className="dots">
                  {rows.map((r, i) => (
                    <button key={r.key} type="button" data-mark tabIndex={first && i === 0 ? 0 : -1} className={r.rank <= 10 ? 'top10' : undefined}
                      aria-label={`${r.name}, ${r.squad}, ${r.rank} in ${g.role === null ? 'the list' : g.name.toLowerCase()}`} {...p.on(r.key, r, () => onOpen(r.key))}><i /></button>
                  ))}
                  {!rows.length && <span className="none">none</span>}
                </span>
              </span>
            );
          })}
          <span className="sum">
            <b className="num">{count(lg)}</b>
            <span className="bar" aria-hidden="true"><i style={{ width: `${(100 * count(lg)) / top}%` }} /><s style={{ left: `${(100 * (even.get(lg) ?? 0)) / top}%` }} /></span>
            <span className="even num">even: {Math.round(even.get(lg) ?? 0)}</span>
          </span>
        </div>
      ))}
      {p.tip((r) => (
        <>
          <p className="tip-name">{r.name}</p>
          <p className="tip-sub">{r.squad} · {r.league}</p>
          <p className="tip-nums num">#{r.rank}{r.mix ? ` ${r.mix}` : ''} · {sayName(r)} {say(r)}</p>
        </>
      ))}
    </div>
  );
}
