/**
 * How each league plays: a line a measure, a mark a league, placed by how far
 * its typical club sits from the average club of all of them. Rows whose gaps
 * chance could have made are said to be so, and step back (figures.ts realGap).
 */
import type { StyleRow } from './figures.ts';
import { standing } from './figures.ts';
import { LEAGUE_ABBR } from '../../model.ts';
import { Measure } from '../../charts/kit.tsx';
import type { Into } from './LeagueMade.tsx';
import { LeagueMade } from './LeagueMade.tsx';
import { usePoint, walk } from './point.tsx';

const W = 30;
/** Marks that would touch go above and below the line by turns, and then aside. */
function lay(marks: { lg: string; x: number }[], w: number) {
  const end = [-Infinity, -Infinity];
  const out = [...marks].sort((a, b) => a.x - b.x).map((m) => {
    const lane = m.x >= end[0] + W ? 0 : m.x >= end[1] + W ? 1 : end[0] <= end[1] ? 0 : 1;
    const at = Math.max(m.x, end[lane] + W);
    end[lane] = at;
    return { ...m, lane, at };
  });
  // the last of a crowded lane may have been pushed off the end: bring the lane back in
  for (const lane of [0, 1]) {
    let edge = w - W / 2;
    for (const m of out.filter((k) => k.lane === lane).reverse()) { m.at = Math.min(m.at, edge); edge = m.at - W; }
  }
  return out;
}

export function Style({ style, a, b, clubs, onPick, into, places = 20, order }: {
  style: StyleRow[];
  /** The league in gold, and the one beside it; without one, the average club is. */
  a: string; b: string | null;
  clubs: number;
  onPick: (lg: string) => void;
  /** What a mark opens into, where the marks have a card; and the most clubs a league has. */
  into?: ((r: StyleRow) => Into) | null; places?: number;
  /** The leagues as the page has them, for a mark to light with the rest of it. */
  order?: readonly string[];
}) {
  const p = usePoint<{ r: StyleRow; lg: string }>({ sides: ['above', 'below'], gap: 10 });
  const far = Math.max(1, ...style.flatMap((r) => [...r.z.values()].map((z) => Math.abs(z)))) * 1.08;
  return (
    <div className="lx-style" ref={p.box}>
      <div className="row head kicker" aria-hidden="true"><span /><span className="ends"><span>Less</span><span>Average club</span><span>More</span></span><span className="vals"><b>{LEAGUE_ABBR[a] ?? a}</b><span>{b ? LEAGUE_ABBR[b] ?? b : 'Avg'}</span></span></div>
      {style.map((r) => (
        <div key={r.m.id} className={`row${r.real ? '' : ' alike'}`}>
          <span className="what">{r.m.label}{!r.real && <small>no real gap</small>}</span>
          <Measure className="plot">{(w) => {
            const x = (z: number) => w / 2 + (z / far) * (w / 2 - W / 2);
            const marks = lay([...r.z].filter(([, z]) => Number.isFinite(z)).map(([lg, z]) => ({ lg, x: x(z) })), w);
            return (
              <svg width={w} height={50} role={into ? 'group' : 'img'} onKeyDown={into ? walk : undefined} aria-label={`${r.m.label}: ${[...r.v].map(([lg, v]) => `${lg} ${r.m.f(v)}`).join(', ')}; the average club ${r.m.f(r.mean)}.${r.real ? '' : ' No real gap between them.'}`}>
                <line className="base" x1={0} x2={w} y1={25} y2={25} />
                <line className="mid" x1={w / 2} x2={w / 2} y1={17} y2={33} />
                {(into ? marks : [...marks].sort((p, q) => Number(p.lg === a) - Number(q.lg === a) || Number(p.lg === b) - Number(q.lg === b))).map((m) => (
                  <g key={m.lg} className={`mark${m.lg === a ? ' a' : m.lg === b ? ' b' : ''}`} data-lg={order?.indexOf(m.lg)}
                    {...(into ? { 'data-mark': '', role: 'button', tabIndex: m.lg === a ? 0 : -1, 'aria-label': `${m.lg}: ${r.m.f(r.v.get(m.lg)!)}, ${standing(r.v, m.lg)}`, ...p.on(`${r.m.id}|${m.lg}`, { r, lg: m.lg }, () => onPick(m.lg)) } : { onClick: () => onPick(m.lg) })}>
                    {!into && <title>{`${m.lg}: ${r.m.f(r.v.get(m.lg)!)}, ${standing(r.v, m.lg)}`}</title>}
                    <path d={`M ${m.x.toFixed(1)} 25 L ${m.at.toFixed(1)} ${m.lane ? 34 : 16}`} />
                    <circle cx={m.x} cy={25} r={2.5} />
                    <rect x={m.at - W / 2 + 1} y={m.lane ? 33 : 1} width={W - 2} height={16} rx={8} />
                    <text x={m.at} y={m.lane ? 45 : 13} textAnchor="middle">{LEAGUE_ABBR[m.lg] ?? m.lg}</text>
                  </g>
                ))}
              </svg>
            );
          }}</Measure>
          <span className="vals num"><b>{r.m.f(r.v.get(a) ?? NaN)}</b><span>{r.m.f(b ? r.v.get(b) ?? NaN : r.mean)}</span></span>
        </div>
      ))}
      <p className="hint">Each mark is a league’s typical club, its players weighted by their minutes; figures are for a player, a full game. The further from the middle,
        the more its clubs differ from the average of all {clubs}. “No real gap” means shuffling the clubs between leagues spreads them as far, so read nothing into the order.
        {style.some((r) => r.m.id === 'fin') && ' Finishing is each club’s goals against what its chances were worth, not an average of its players.'}</p>
      {into && p.tip((q) => <LeagueMade league={q.lg} it={into(q.r)} places={places} />, true)}
    </div>
  );
}
