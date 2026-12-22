/**
 * One player's line through the rows of the whole pitch. The first time it is
 * asked for it is drawn, from their own goal up, and each score comes up as
 * the pen reaches it. Asked for somebody else while it is there, it bends to
 * them instead, from wherever it has got to. The marks rest exactly on their
 * values: the height is in the shadow under the line, not in the line.
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { moves } from '../spatial/core/calm.ts';
import { css, EASE, MS, when } from '../spatial/core/motion.ts';
import type { Follower } from '../spatial/core/spring.ts';
import { ALONG, follow } from '../spatial/core/spring.ts';

/** A place on the line: which score, where, and the number. */
export interface Stop { i: number; x: number; y: number; v: number }
/** The line through them: where they belong, or wherever `at` has them just now (every x, then every y). */
const path = (s: readonly Stop[], at?: readonly number[]) => s.map((p, k) => `${k ? 'L' : 'M'}${(at ? at[k] : p.x).toFixed(1)} ${(at ? at[s.length + k] : p.y).toFixed(1)}`).join('');
const places = (s: readonly Stop[]) => [...s.map((p) => p.x), ...s.map((p) => p.y)];
/** How eagerly rows open and close (WholePitch.tsx): slower than a line going from player to player, which goes along with the pointer. */
export const OPENS = 20;

export function Thread({ who, stops, tone, draws = true, back, under, on, words }: {
  who: string; stops: readonly Stop[];
  /** a: the accent; b: ink; hot: ink, dashed, for someone passing through. */
  tone: 'a' | 'b' | 'hot';
  /** Drawn when it first appears; otherwise it is simply there. */
  draws?: boolean;
  /** Stepped back while somebody else is asked about. */
  back?: boolean;
  /** Lying on another's line, unseen. */
  under?: boolean;
  /** The score pointed at. */
  on?: number | null;
  /** Where the numbers go, if they are written: x, and how far under the row's middle. */
  words?: { x: number; dy: number };
}) {
  const id = useId();
  const g = useRef<SVGGElement>(null);
  const was = useRef<{ who: string; stops: readonly Stop[] } | null>(null);
  const to = useRef<Follower | null>(null);
  const low = useRef(0);
  low.current = words?.dy ?? 0;
  const d = path(stops);
  // how far along the line each mark is, which is when the pen gets there
  const far = useMemo(() => {
    const at = [0];
    for (let k = 1; k < stops.length; k++) at.push(at[k - 1] + Math.hypot(stops[k].x - stops[k - 1].x, stops[k].y - stops[k - 1].y));
    return at.map((v) => v / (at[at.length - 1] || 1));
  }, [stops]);
  useLayoutEffect(() => {
    const el = g.current;
    const before = was.current;
    was.current = { who, stops };
    if (!el) return;
    const set = (at: readonly number[]) => {
      const n = at.length / 2;
      const p = path(was.current!.stops, at);
      el.querySelectorAll('path').forEach((q) => q.setAttribute('d', p));
      el.querySelectorAll<SVGCircleElement>('circle').forEach((c) => {
        c.setAttribute('cx', at[Number(c.dataset.k)].toFixed(1));
        c.setAttribute('cy', at[n + Number(c.dataset.k)].toFixed(1));
      });
      el.querySelectorAll<SVGTextElement>('text').forEach((t) => t.setAttribute('y', (at[n + Number(t.dataset.k)] + low.current).toFixed(1)));
    };
    if (before) {
      // the same player, asked for again or in a chart that changed size: carry on, or be there
      const same = before.stops.length === stops.length && before.stops.every((s, k) => s.i === stops[k].i);
      const opens = same && before.stops.some((s, k) => s.y !== stops[k].y);
      if (before.who === who && !(opens && before.stops.every((s, k) => s.x === stops[k].x))) return void to.current?.to(places(stops), path(before.stops) !== d);
      // the same scores: the line goes from one player to the other, or with its rows as one of them opens
      if (same && moves()) {
        const at = to.current?.now() ?? places(before.stops);
        to.current?.stop();
        el.getAnimations({ subtree: true }).forEach((a) => a.finish());
        set(at);
        to.current = follow(at, set, { pace: opens ? OPENS : ALONG });
        to.current.to(places(stops));
        return;
      }
      to.current?.stop();
      to.current = null;
      return;
    }
    if (!draws || !moves()) return;
    const ease = css(EASE.pen);
    el.querySelectorAll('.pen').forEach((p) => p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: MS.state, easing: ease }));
    el.querySelectorAll<SVGElement>('[data-k]').forEach((m) => {
      const delay = when(EASE.pen, far[Number(m.dataset.k)]) * MS.state;
      const frames = m.tagName === 'text' ? [{ opacity: 0 }, {}] : [{ transform: 'scale(0)' }, {}];
      m.animate(frames, { duration: MS.quick, delay, easing: css(EASE.ink), fill: 'backwards' });
    });
  }, [who, stops]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => to.current?.stop(), []);
  if (!stops.length) return null;
  const dashed = tone === 'hot';
  return (
    <g ref={g} className={`thread ${tone}${back ? ' back' : ''}${under ? ' hid' : ''}`} aria-hidden="true">
      <g className="under" transform="translate(0 3)">
        <path className="pen" pathLength={1} d={d} />
        {stops.map((s, k) => <circle key={s.i} data-k={k} cx={s.x} cy={s.y} r={5.5} />)}
      </g>
      {dashed && <mask id={id} maskUnits="userSpaceOnUse" x={-10} y={-10} width="120%" height="120%"><path className="pen" pathLength={1} d={d} /></mask>}
      <path className={dashed ? 'line' : 'line pen'} pathLength={dashed ? undefined : 1} d={d} mask={dashed ? `url(#${CSS.escape(id)})` : undefined} />
      {stops.map((s, k) => <circle key={s.i} className={`mk${on === s.i ? ' on' : ''}`} data-k={k} cx={s.x} cy={s.y} r={on === s.i ? 7 : dashed ? 4.5 : 5.5} />)}
      {words && stops.map((s, k) => <text key={s.i} data-k={k} className="v" x={words.x} y={s.y + words.dy}>{s.v.toFixed(1)}</text>)}
    </g>
  );
}
