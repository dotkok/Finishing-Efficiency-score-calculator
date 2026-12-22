/**
 * Two players' form on one pair of axes: the average of their last five
 * matches, as the season went. Pointing anywhere reads the nearest match day
 * for both at once; pressing holds it there. A finger slides along the lines.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { area, curveMonotoneX, line, scaleLinear, scaleUtc } from 'd3';
import type { Game, LensId } from '../out.ts';
import { dateOf, dayOf, lensOf } from '../out.ts';
import { useFollow } from '../spatial/components/useFollow.ts';
import { Tip } from './kit.tsx';
import type { Piece } from './along.ts';
import { heightOn, piecesOf } from './along.ts';

interface Pt { t: number; v: number; g: Game }
const run = (gs: Game[], by: LensId): Pt[] => gs.map((g, i) => {
  const last = gs.slice(Math.max(0, i - 4), i + 1);
  return { t: dateOf(g), v: last.reduce((s, q) => s + q.s[by], 0) / last.length, g };
});
/** The pieces of a drawn line, read once from what it is drawn with. */
const pieces = new WeakMap<SVGPathElement, { d: string; at: Piece[] }>();
function heightAt(path: SVGPathElement, px: number) {
  const d = path.getAttribute('d') ?? '';
  let had = pieces.get(path);
  if (had?.d !== d) pieces.set(path, had = { d, at: piecesOf(d) });
  return heightOn(had.at, px);
}

export function FormRace({ w, a, b, names, by, lit = null, onDay }: {
  w: number; a: Game[]; b: Game[]; names: [string, string]; by: LensId;
  /** A match day pointed at on another chart: marked here, and read there. */
  lit?: number | null;
  /** The day pointed at or held here. */
  onDay?: (day: number | null) => void;
}) {
  const H = 280;
  const m = { l: 30, r: w > 560 ? 120 : 40, t: 14, b: 30 };
  const S = useMemo(() => [run(a, by), run(b, by)] as const, [a, b, by]);
  const days = useMemo(() => [...new Set([...S[0], ...S[1]].map((p) => p.t))].sort((p, q) => p - q), [S]);
  const [cur, setCur] = useState<number | null>(null);
  const [held, setHeld] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const lines = [useRef<SVGPathElement>(null), useRef<SVGPathElement>(null)];
  const dots = [useRef<SVGCircleElement>(null), useRef<SVGCircleElement>(null)];
  const guide = useRef<SVGLineElement>(null);
  const drawn = days.length > 0;
  const x = scaleUtc().domain(drawn ? [days[0], days[days.length - 1]] : [0, 1]).range([m.l, w - m.r]);
  const y = scaleLinear().domain([0, 10]).range([H - m.b, m.t]);
  const own = cur !== null && cur < days.length ? days[cur] : null;
  const away = lit !== null && days.includes(lit);
  const t = away ? lit : own;
  // on a phone what it says stands under the lines, where it covers nothing, and starts with the latest match
  const slim = w <= 560;
  const read = t ?? (slim && drawn ? days[days.length - 1] : null);
  const tell = useRef(onDay);
  tell.current = onDay;
  useEffect(() => tell.current?.(own), [own]);
  /** Each one's average on the day: their own match's, or the line's between two; nothing before their first or after their last. */
  const on = S.map((s, k) => {
    if (read === null || !s.length || read < s[0].t || read > s[s.length - 1].t) return null;
    const hit = s.find((p) => p.t === read);
    if (hit) return { v: hit.v, g: hit.g };
    const el = lines[k].current;
    return el ? { v: y.invert(heightAt(el, x(read))), g: null } : null;
  });
  useFollow(t === null ? null : [x(t), y(on[0]?.v ?? on[1]?.v ?? 5), y(on[1]?.v ?? on[0]?.v ?? 5)], ([px, ...py]) => {
    guide.current?.setAttribute('transform', `translate(${px.toFixed(2)} 0)`);
    dots.forEach((d, k) => d.current?.setAttribute('transform', `translate(${px.toFixed(2)} ${py[k].toFixed(2)})`));
  });
  if (!drawn) return <p className="hint">No matches to draw.</p>;
  const nearest = (e: React.PointerEvent | React.MouseEvent) => {
    const px = e.clientX - svg.current!.getBoundingClientRect().left;
    return days.reduce((best, d, i) => (Math.abs(x(d) - px) < Math.abs(x(days[best]) - px) ? i : best), 0);
  };
  const shut = () => { setCur(null); setHeld(false); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') return shut();
    const to: Record<string, number> = { ArrowRight: cur === null ? 0 : cur + 1, ArrowLeft: cur === null ? days.length - 1 : cur - 1, Home: 0, End: days.length - 1 };
    if (e.key in to) {
      e.preventDefault();
      setCur(Math.max(0, Math.min(days.length - 1, to[e.key])));
    } else if ((e.key === 'Enter' || e.key === ' ') && cur !== null) {
      e.preventDefault();
      setHeld(!held);
    }
  };
  const path = line().x((r: Pt) => x(r.t)).y((r: Pt) => y(r.v)).curve(curveMonotoneX);
  const side = (s: readonly Pt[], edge: number) => area().x((r: Pt) => x(r.t)).y1((r: Pt) => y(r.v)).y0(edge).curve(curveMonotoneX)(s) ?? '';
  const ends = S.map((s) => s[s.length - 1]);
  const apart = ends[0] && ends[1] ? y(ends[0].v) - y(ends[1].v) : 99;
  const [p, q] = on;
  const gap = p && q ? p.v - q.v : NaN;
  const about = p && q && (!p.g || !q.g);
  const when = p?.g ?? q?.g;
  // each day's words are new ones, so none can be left over from the day before
  const says = read !== null && when && (
    <Fragment key={read}>
      <p className="tip-name">{t === null ? 'Latest, ' : ''}{dayOf(when)}</p>
      {on.map((r, k) => (
        <p key={k} className="tip-row"><i className={k ? 'k-b' : 'k-a'} /><span>{names[k]}</span>
          <b className="num">{r ? `${r.g ? '' : 'about '}${r.v.toFixed(1)}` : read! < (S[k][0]?.t ?? Infinity) ? 'not yet' : 'no more'}</b></p>
      ))}
      {Number.isFinite(gap) && <p className="tip-sub">{Math.abs(gap) < 0.05 ? 'Level' : `${names[gap > 0 ? 0 : 1]} ahead by ${about ? 'about ' : ''}${Math.abs(gap).toFixed(1)}`}</p>}
      {on.map((r, k) => {
        const g = r?.g;
        if (!g) return null;
        const did = [g.g ? `${g.g} ${g.g === 1 ? 'goal' : 'goals'}` : '', g.a ? `${g.a} ${g.a === 1 ? 'assist' : 'assists'}` : ''].filter(Boolean).join(', ');
        return (
          <div key={k} className="tip-game">
            <p><i className={k ? 'k-b' : 'k-a'} />{g.home ? 'Home to' : 'Away at'} {g.opp}, {g.mins} minutes</p>
            <p className="tip-nums num">{lensOf(by).name} {g.s[by].toFixed(1)}{did && ` · ${did}`}</p>
          </div>
        );
      })}
      {held && !slim && <p className="tip-sub">Held, here and on the pitch. Press again to let go</p>}
    </Fragment>
  );
  const id = `race-${by}`;
  return (
    <figure className={`fchart race form${held ? ' held' : ''}`}>
      <svg ref={svg} width={w} height={H} role="application" tabIndex={0} aria-label={`The average of their last five matches. ${names[0]} ends on ${ends[0]?.v.toFixed(1)}, ${names[1]} on ${ends[1]?.v.toFixed(1)}. The left and right arrow keys read the match days for both; Enter holds one.`}
        onPointerMove={(e) => { if (!held || e.buttons) setCur(nearest(e)); }}
        onPointerDown={(e) => { if (e.pointerType === 'touch') { setCur(nearest(e)); setHeld(true); } }}
        onPointerLeave={() => { if (!held) setCur(null); }}
        onClick={(e) => {
          if ((e.nativeEvent as PointerEvent).pointerType === 'touch') return;
          const i = nearest(e);
          setHeld(!held || i !== cur);
          setCur(i);
        }}
        onKeyDown={key} onBlur={shut}>
        <defs>{S.map((s, k) => <clipPath key={k} id={`${id}-${k}`}><path d={side(s, m.t)} /></clipPath>)}</defs>
        <g className="ahead" aria-hidden="true">
          <path className="a" d={side(S[0], H - m.b)} clipPath={`url(#${id}-1)`} />
          <path className="b" d={side(S[1], H - m.b)} clipPath={`url(#${id}-0)`} />
        </g>
        <g className="grid" aria-hidden="true">{[0, 2.5, 5, 7.5, 10].map((v) => <line key={v} className={v === 5 ? 'zero' : undefined} x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />)}</g>
        <g className="axis" aria-hidden="true">
          {[0, 5, 10].map((v) => <text key={v} x={m.l - 8} y={y(v) + 4} textAnchor="end">{v}</text>)}
          {x.ticks(w > 560 ? 5 : 3).map((d: Date) => <text key={+d} x={x(d)} y={H - 10} textAnchor="middle">{d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</text>)}
        </g>
        {t !== null && <line ref={guide} className="cursor" y1={m.t} y2={H - m.b} aria-hidden="true" />}
        <path ref={lines[1]} className="run b" d={path(S[1]) ?? ''} />
        <path ref={lines[0]} className="run a" d={path(S[0]) ?? ''} />
        {[1, 0].map((k) => <g key={k} className={`goals ${k ? 'b' : 'a'}`} aria-hidden="true">{S[k].map((r, i) => <circle key={i} cx={x(r.t)} cy={y(r.v)} r={2.5} />)}</g>)}
        {ends.map((r, k) => r && <text key={k} className={`endlabel ${k ? 'b' : 'a'}`} x={x(r.t) + 9} y={y(r.v) + 4 + (Math.abs(apart) < 16 ? ((k ? -1 : 1) * Math.sign(apart || 1) * (16 - Math.abs(apart))) / 2 : 0)}>{r.v.toFixed(1)}{w > 560 ? ` ${names[k].split(' ').slice(-1)[0]}` : ''}</text>)}
        {t !== null && [1, 0].map((k) => <circle key={k} ref={dots[k]} className={`dot ${k ? 'b' : 'a'}${on[k]?.g ? '' : ' between'}`} r={on[k] ? 6 : 0} aria-hidden="true" />)}
      </svg>
      {t !== null && !away && !slim && <Tip x={x(t)} y={m.t + 62} w={w}>{says}</Tip>}
      {slim && <div className="race-read" role="status" translate="no">{says}</div>}
      <figcaption className="chart-key"><span><i className="k-run a" />{names[0]}</span><span><i className="k-run b" />{names[1]}</span><span className="muted">5 is an ordinary match · shaded for whoever is ahead</span></figcaption>
    </figure>
  );
}
