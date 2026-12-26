/**
 * A crowd that stands up off the page (core/piles.ts), going from any state to
 * any other: lying down to standing, one person's marks to another's, one row
 * open or none, one order of rows to the next. Only the picture: the words, the
 * lines and whatever answers a pointer are the page's, laid over it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Mark, Now, Row, Shelf, Stage } from '../core/piles.ts';
import { paintFlight, paintPiles } from '../core/piles.ts';
import { useFollow } from './useFollow.ts';
import { useInks } from './useInks.ts';

/** Standing up, and lying down again. What goes with it, such as a line from post to post, shares it. */
export const STANDS = 5;
/** The marks, from one person to the next: slow enough to see the colour go through the crowd. */
export const SWEEPS = 10;

export interface PilesProps {
  stage: Stage; rows: readonly Row[]; shelves: readonly Shelf[]; up: boolean;
  /** One person's value in each row, or null where they have none. The first one's colour the crowd. */
  first: readonly (number | null)[]; second: readonly (number | null)[];
  /** A dot's radius when it lies down. */
  rad: number;
  /** How eagerly the rows move, to go with whatever else rides on them. */
  pace: number;
  /** Every time it is drawn: where everything is just then, for the words and lines that go along with it. */
  onFrame?: (now: Now) => void;
  /** It has lain down. */
  onDown?: () => void;
}
const none: Mark = { at: 5, on: 0, speed: 0 };

export function Piles({ stage, rows, shelves, up, first, second, rad, pace, onFrame, onDown }: PilesProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ up: 0, shelves: [...shelves], first: first.map(() => ({ ...none })), second: second.map(() => ({ ...none })) });
  const asked = useRef(false);
  const draw = () => {
    asked.current = false;
    const g = canvas.current?.getContext('2d');
    if (!g || !inks.current) return;
    const ratio = canvas.current!.width / stage.w;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    paintPiles(g, stage, rows, live.current, inks.current, ratio);
    paintFlight(g, stage, rows, live.current, inks.current, rad);
    onFrame?.(live.current);
  };
  const paint = useRef(draw);
  paint.current = draw;
  // several numbers can change in one frame, and it is drawn once for all of them
  const soon = () => {
    if (asked.current) return;
    asked.current = true;
    queueMicrotask(() => paint.current());
  };
  const inks = useInks(canvas, soon);

  // a mark with nothing to stand on stays where it was, and fades
  const last = useRef([first.map((v) => v ?? 5), second.map((v) => v ?? 5)]);
  const goals = [first, second].map((vs, n) => vs.flatMap((v, r) => {
    if (v !== null) last.current[n][r] = v;
    return [last.current[n][r], v === null ? 0 : 1];
  }));
  const then = useRef(0);
  // it starts lying down, so that it can be seen to stand up
  const [there, setThere] = useState(false);
  useEffect(() => setThere(true), []);
  useFollow([up && there ? 100 : 0], ([v]) => {
    live.current.up = v / 100;
    if (v === 0 && there && !up) onDown?.();
    soon();
  }, STANDS);
  useFollow(shelves.flatMap((s) => [s.top, s.h]), (v) => {
    live.current.shelves = shelves.map((_, r) => ({ top: v[r * 2], h: v[r * 2 + 1] }));
    soon();
  }, pace);
  useFollow([...goals[0], ...goals[1]].map((v) => v * 100), (v) => {
    const t = performance.now();
    const dt = Math.max(0.004, Math.min(0.1, (t - then.current) / 1000));
    then.current = t;
    const n = first.length;
    [live.current.first, live.current.second].forEach((marks, k) => marks.forEach((m, r) => {
      const at = v[(k * n + r) * 2] / 100;
      m.speed = m.on > 0.02 ? Math.abs(at - m.at) / dt : 0;
      m.at = at;
      m.on = v[(k * n + r) * 2 + 1] / 100;
    }));
    soon();
  }, SWEEPS);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    el.width = Math.round(stage.w * ratio);
    el.height = Math.round(stage.h * ratio);
    paint.current();
  }, [stage.w, stage.h]);
  // people in or out, or another board: the same numbers, drawn again
  useLayoutEffect(() => paint.current(), [rows, stage, rad]);
  return <canvas ref={canvas} className="sp-piles" style={{ width: stage.w, height: stage.h }} aria-hidden="true" />;
}
