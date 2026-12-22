/**
 * A club's attack and its defence apart: where it sits among its league by the
 * chances it makes and the chances it gives up, and the same two a match at a
 * time, up from the line and down from it.
 */
import { scaleLinear } from 'd3';
import { dayOf } from '../../out.ts';
import type { Game } from '../../out.ts';
import { setDay, useDay } from './day.ts';
import type { End, Ends } from './ends.ts';
import { placeBy } from './ends.ts';
import { avg } from './figures.ts';
import { ord } from './words.ts';
import { usePoint, walk } from './point.tsx';

const n2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '—');
const short = (s: string) => (s.length > 18 ? `${s.slice(0, 17).trimEnd()}…` : s);

/** Every club of the league by what it makes and what it gives up; up and to the right is better at both. */
export function Corners({ w, all, me, openClub }: { w: number; all: readonly Ends[]; me: Ends; openClub: (club: string) => void }) {
  const p = usePoint<Ends>();
  const [H, pad] = [Math.min(500, Math.max(300, w * 0.86)), { l: 46, r: 10, t: 16, b: 38 }];
  const [f, a] = [all.map((e) => e.f), all.map((e) => e.a)];
  const x = scaleLinear().domain([Math.min(...f) - 0.08, Math.max(...f) + 0.08]).range([pad.l, w - pad.r]);
  const y = scaleLinear().domain([Math.max(...a) + 0.08, Math.min(...a) - 0.08]).range([H - pad.b, pad.t]);
  const [mx, my] = [x(avg(f)), y(avg(a))];
  // its own name always; the rest where they can be read without covering anyone
  const shown: { e: Ends; x: number; y: number; half: number }[] = [];
  for (const e of [me, ...all.filter((q) => q !== me)]) {
    const [half, cx, cy] = [short(e.name).length * 3.1, x(e.f), y(e.a)];
    const room = [[0, -14], [0, 15], ...(e === me ? [[12 - half, 19]] : []), [half + 11, 0], [-half - 11, 0]].map(([dx, dy]) => ({ e, x: cx + dx, y: cy + dy, half }))
      .find((n) => n.x - half > pad.l && n.x + half < w && n.y > pad.t + 22 - (e === me ? 14 : 0) && n.y < H - pad.b - 18
        && !shown.some((o) => Math.abs(o.x - n.x) < o.half + half + 3 && Math.abs(o.y - n.y) < 13)
        && !all.some((o) => o !== e && Math.abs(x(o.f) - n.x) < half + 6 && Math.abs(y(o.a) - n.y) < 12));
    if (room) shown.push(room);
  }
  return (
    <div className="lx-corners" ref={p.box}>
      <svg width={w} height={H} role="group" aria-label={`The ${all.length} clubs by the chances they make and give up. The arrow keys go through them.`} onKeyDown={walk}>
        <g aria-hidden="true">
          <rect className="good" x={mx} y={pad.t} width={w - pad.r - mx} height={my - pad.t} />
          {x.ticks(5).map((t: number) => <text key={`x${t}`} x={x(t)} y={H - pad.b + 16} textAnchor="middle">{t.toFixed(1)}</text>)}
          {y.ticks(5).map((t: number) => <text key={`y${t}`} x={pad.l - 8} y={y(t) + 4} textAnchor="end">{t.toFixed(1)}</text>)}
          <line className="mid" x1={mx} x2={mx} y1={pad.t} y2={H - pad.b} /><line className="mid" x1={pad.l} x2={w - pad.r} y1={my} y2={my} />
          {w >= 460 && <>
          <text className="say" x={w - pad.r - 4} y={pad.t + 13} textAnchor="end">good at both ends</text>
          <text className="say" x={pad.l + 4} y={H - pad.b - 7}>at neither</text>
          <text className="say" x={pad.l + 4} y={pad.t + 13}>gives up little, makes little</text>
          <text className="say" x={w - pad.r - 4} y={H - pad.b - 7} textAnchor="end">makes a lot, gives up a lot</text>
          </>}
          <text className="ax" x={w - pad.r} y={H - 4} textAnchor="end">xG made a match →</text>
          <text className="ax" transform={`translate(12 ${pad.t}) rotate(-90)`} textAnchor="end">fewer given up →</text>
          <path className="drop" d={`M${x(me.f)} ${y(me.a)}V${my}M${x(me.f)} ${y(me.a)}H${mx}`} />
        </g>
        {[...all].sort((q, r) => Number(q === me) - Number(r === me)).map((e) => (
          <circle key={e.name} data-mark role="button" tabIndex={e === me ? 0 : -1} className={`${e === me ? 'me' : ''}${p.id === e.name ? ' at' : ''}`.trim() || undefined} cx={x(e.f)} cy={y(e.a)} r={e === me ? 8 : 5.5}
            aria-label={`${e.name}: makes ${n2(e.f)}, gives up ${n2(e.a)}`} {...p.on(e.name, e, () => e !== me && openClub(e.name))} />
        ))}
        <g aria-hidden="true">{shown.map(({ e, x: nx, y: ny }) => <text key={e.name} className={`nm${e === me ? ' me' : ''}`} x={nx} y={ny + 3} textAnchor="middle">{short(e.name)}</text>)}</g>
      </svg>
      {w < 460 && <p className="chart-key"><span><i className="lx-good" />Better than the average club at both ends</span></p>}
      {p.tip((e) => (
        <>
          <p className="tip-name">{e.name}</p>
          <p className="tip-sub">makes {n2(e.f)} xG a match, {ord(placeBy(all, e, (q) => q.f))} most</p>
          <p className="tip-sub">gives up {n2(e.a)}, {ord(placeBy(all, e, (q) => q.a, true))} fewest</p>
        </>
      ))}
    </div>
  );
}

/** What it made of each match, up, and what it gave away, down. */
export function Mirror({ w, me, onDay }: { w: number; me: Ends; onDay?: (day: string) => void }) {
  const p = usePoint<End>();
  const day = useDay();
  const list = me.games.filter((g) => Number.isFinite(g.xf));
  const [H, pad] = [Math.min(400, Math.max(290, w * 0.62)), { l: 30, t: 24, b: 40 }];
  const band = (w - pad.l) / list.length;
  const bar = Math.min(26, band * 0.62);
  const top = Math.max(1, ...list.map((g) => g.xf)) * 1.04;
  const low = Math.max(1, ...list.map((g) => g.xa)) * 1.04;
  const y = scaleLinear().domain([top, -low]).range([pad.t, H - pad.b]);
  const x = (i: number) => pad.l + band * (i + 0.5);
  const ticks = y.ticks(6).filter((t: number) => t !== 0);
  const wide = band >= 27;
  return (
    <div className="lx-mirror" ref={p.box}>
      <svg width={w} height={H} role="group" aria-label={`${me.name}, chances made and given up in ${list.length} matches. The arrow keys read them one by one.`} onKeyDown={walk}>
        <g aria-hidden="true">
          {ticks.map((t: number) => <g key={t} className="grid"><line x1={pad.l} x2={w} y1={y(t)} y2={y(t)} /><text x={pad.l - 6} y={y(t) + 4} textAnchor="end">{Math.abs(t)}</text></g>)}
          <text className="end" x={pad.l + 2} y={14}>made</text><text className="end" x={pad.l + 2} y={H - pad.b + 14}>given up</text>
        </g>
        {list.map((g, i) => (
          <g key={g.day + g.opp} data-mark role={onDay ? 'button' : 'img'} tabIndex={i ? -1 : 0} className={`m${day === g.day ? ' at' : ''}`}
            {...both(p.on(g.day, g, onDay && (() => onDay(g.day))), g.day)}
            aria-label={`${dayOf({ day: g.day } as Game)}, ${g.home ? 'home to' : 'away to'} ${g.opp}, ${g.gf}–${g.ga}: made ${n2(g.xf)}, gave up ${n2(g.xa)}`}>
            <rect className="hit" x={x(i) - band / 2} y={0} width={band} height={H} />
            <rect className="up" x={x(i) - bar / 2} width={bar} y={y(g.xf)} height={Math.max(1, y(0) - y(g.xf))} />
            <rect className="down" x={x(i) - bar / 2} width={bar} y={y(0)} height={Math.max(1, y(-g.xa) - y(0))} />
            <text className={g.gf > g.ga ? 'won' : undefined} x={x(i)} y={H - 6} textAnchor="middle" aria-hidden="true">{wide ? `${g.gf}–${g.ga}` : band >= 11 ? (g.gf > g.ga ? 'W' : g.gf < g.ga ? 'L' : 'D') : ''}</text>
          </g>
        ))}
        <g aria-hidden="true"><line className="zero" x1={pad.l} x2={w} y1={y(0)} y2={y(0)} />
          <line className="usual" x1={pad.l} x2={w} y1={y(me.f)} y2={y(me.f)} /><line className="usual" x1={pad.l} x2={w} y1={y(-me.a)} y2={y(-me.a)} /></g>
      </svg>
      {p.tip((g) => (
        <>
          <p className="tip-name">{g.home ? 'Home to' : 'Away to'} {g.opp}, {g.gf}–{g.ga}</p>
          <p className="tip-sub">{dayOf({ day: g.day } as Game)}</p>
          <p className="tip-nums num">made {n2(g.xf)} from {g.nf} shots</p>
          <p className="tip-nums num">gave up {n2(g.xa)} from {g.na}</p>
        </>
      ))}
    </div>
  );
}
/** A mark that is also a match: the same day lights up wherever it is drawn. */
export const both = <T extends { onPointerEnter: (e: never) => void; onPointerLeave: (e: never) => void; onFocus: (e: never) => void; onBlur: () => void }>(m: T, day: string): T => ({
  ...m,
  onPointerEnter: (e: never) => { m.onPointerEnter(e); setDay(day); }, onPointerLeave: (e: never) => { m.onPointerLeave(e); setDay(null); },
  onFocus: (e: never) => { m.onFocus(e); setDay(day); }, onBlur: () => { m.onBlur(); setDay(null); },
});

/** The two ends in figures, side by side. */
export function EndsTable({ all, me }: { all: readonly Ends[]; me: Ends }) {
  const at = (get: (e: Ends) => number, fewest: boolean) => ord(placeBy(all, me, get, fewest));
  const rows = [
    { l: 'xG a match', f: n2(me.f), a: n2(me.a), pf: at((e) => e.f, false), pa: at((e) => e.a, true) },
    { l: 'Shots a match', f: me.nf.toFixed(1), a: me.na.toFixed(1), pf: at((e) => e.nf, false), pa: at((e) => e.na, true) },
    { l: 'What a shot is worth', f: n2(me.f / me.nf), a: n2(me.a / me.na) },
    { l: 'Goals', f: `${me.gf} from ${me.xf.toFixed(1)}`, a: `${me.ga} from ${me.xa.toFixed(1)}` },
  ];
  return (
    <table className="lx-ends">
      <thead><tr><th /><th scope="col">Going forward</th><th scope="col">At the back</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.l}><th scope="row">{r.l}</th><td><b className="num">{r.f}</b>{r.pf && <small> {r.pf}</small>}</td><td><b className="num">{r.a}</b>{r.pa && <small> {r.pa}</small>}</td></tr>)}</tbody>
    </table>
  );
}
