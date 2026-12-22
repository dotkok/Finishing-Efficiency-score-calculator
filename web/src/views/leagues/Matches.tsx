/**
 * A club's season, a match at a time: what its players scored, against what
 * this club usually scores against that opponent, there (club.ts matchesOf).
 * In order it is the season; by opponent, how they do against the strong.
 */
import { scaleLinear } from 'd3';
import type { Shot } from '../../data.ts';
import type { Game } from '../../out.ts';
import { dayOf } from '../../out.ts';
import { ord } from './words.ts';
import type { Match } from './club.ts';
import { avg, RUN } from './figures.ts';
import { both } from './BothEnds.tsx';
import { useDay } from './day.ts';
import { usePoint, walk } from './point.tsx';

const signed1 = (v: number) => `${v < -0.04 ? '−' : v > 0.04 ? '+' : ''}${Math.abs(v).toFixed(1)}`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const when = (m: Match) => dayOf({ day: m.day } as Game);

export function Matches({ w, matches, order, shots, of, name, onDay }: {
  w: number; matches: readonly Match[]; order: 'date' | 'opponent';
  /** The club's shots, once they are here: a match's chances come from them. */
  shots: readonly Shot[] | null; of: number; name: string;
  /** Pressing a match. */
  onDay: (day: string) => void;
}) {
  const p = usePoint<Match>();
  const day = useDay();
  const list = order === 'date' ? matches : [...matches].sort((a, b) => (Number.isFinite(b.s) ? b.s : -99) - (Number.isFinite(a.s) ? a.s : -99));
  const named = w / list.length >= 24;
  const [top, foot] = [14, named ? 118 : 30];
  const H = (w < 520 ? 210 : 250) + foot;
  const all = matches.flatMap((m) => [m.v, m.usual]);
  const y = scaleLinear().domain([Math.min(...all) - 0.2, Math.max(...all) + 0.2]).range([H - foot, top]);
  const left = 28;
  const band = (w - left - 6) / list.length;
  const x = (i: number) => left + band * (i + 0.5);
  const half = Math.min(13, band * 0.36);
  const last = matches.slice(-RUN);
  const [did, due] = [avg(last.map((m) => m.v)), avg(last.map((m) => m.usual))];
  const far = [...matches].sort((a, b) => (b.v - b.usual) - (a.v - a.usual));
  const said = (m: Match) => `${when(m)}, ${m.home ? 'home to' : 'away to'} ${m.opp}`;
  const chances = (m: Match) => {
    const s = shots?.filter((q) => q.date.slice(5, 10) === m.day);
    return s?.length ? { n: s.length, xg: s.reduce((t, q) => t + Number(q.xG), 0), g: s.filter((q) => q.outcome === 'goal').length } : null;
  };
  return (
    <>
      <p className="lx-read">Last five matches: <b className="num">{did.toFixed(1)}</b>, where these opponents would usually bring {name} <b className="num">{due.toFixed(1)}</b>.
        {far.length > RUN && <> Furthest above the usual: {said(far[0])} ({signed1(far[0].v - far[0].usual)}). Furthest below: {said(far[far.length - 1])} ({signed1(far[far.length - 1].v - far[far.length - 1].usual)}).</>}</p>
      <div className="lx-matches" ref={p.box}>
        <svg width={w} height={H} role="group" aria-label={`${name}, ${matches.length} matches. The arrow keys read them one by one.`} onKeyDown={walk}>
          {y.ticks(5).map((t: number) => <g key={t} className="grid" aria-hidden="true"><line x1={left} x2={w} y1={y(t)} y2={y(t)} /><text x={left - 6} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {list.map((m, i) => {
            const up = m.v >= m.usual;
            return (
              <g key={`${m.day}${m.opp}`} data-mark role="button" tabIndex={i ? -1 : 0} style={{ transform: `translateX(${x(i).toFixed(1)}px)` }} className={`m${up ? ' up' : ''}${day === m.day ? ' at' : ''}`} {...both(p.on(m.day, m, () => onDay(m.day)), m.day)}
                aria-label={`${said(m)}: ${m.v.toFixed(1)}, usually ${m.usual.toFixed(1)}`}>
                <rect className="hit" x={-band / 2} y={0} width={band} height={H} />
                <line className="stem" x1={0} x2={0} y1={y(m.usual)} y2={y(m.v)} />
                <line className="usual" x1={-half} x2={half} y1={y(m.usual)} y2={y(m.usual)} />
                <circle cx={0} cy={y(m.v)} r={Math.min(6, Math.max(3.2, band * 0.28))} />
                <text className="ha" x={0} y={H - foot + 18} textAnchor="middle">{band >= 11 ? (m.home ? 'H' : 'A') : ''}</text>
                {named && <text className="opp" transform={`translate(4 ${H - foot + 32}) rotate(-52)`} textAnchor="end">{cut(m.opp, 17)}</text>}
              </g>
            );
          })}
        </svg>
        {p.tip((m) => {
          const c = chances(m);
          return (
            <>
              <p className="tip-name">{m.home ? 'Home to' : 'Away to'} {m.opp}</p>
              <p className="tip-sub">{when(m)}{m.at > 0 && ` · ${m.at === 1 ? 'the' : ord(m.at)} strongest of ${of}`}</p>
              <p className="tip-nums num">scored {m.v.toFixed(1)} · usually {m.usual.toFixed(1)}</p>
              {c && <p className="tip-nums num">{c.n} shots · {c.xg.toFixed(1)} xG · {c.g} {c.g === 1 ? 'goal' : 'goals'}</p>}
            </>
          );
        })}
      </div>
      <p className="chart-key"><span><i className="lx-k up" />Better than usual</span><span><i className="lx-k" />Worse</span><span><i className="lx-k bar" />What it usually manages against that opponent, home or away</span></p>
    </>
  );
}
