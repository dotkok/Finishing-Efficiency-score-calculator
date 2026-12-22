/**
 * What a chart says about the mark pointed at.
 * - Tip: a small slip of paper beside the mark. It travels from mark to mark
 *   instead of appearing at each, and fades where it was when nothing is next.
 * - PlayerTip: the same for a player. Where this chart has cards (PeekHere,
 *   ui/cards.ts), it asks for theirs; everywhere else it is a slip with their name.
 * - Raised: the mark itself, brought forward and never moved.
 */
import { useContext, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Ranked } from '../model.ts';
import { placeOf } from '../model.ts';
import { calm } from '../spatial/core/calm.ts';
import { answer } from '../spatial/core/hold.ts';
import { MS, play } from '../spatial/core/motion.ts';
import type { Follower } from '../spatial/core/spring.ts';
import { ALONG, follow } from '../spatial/core/spring.ts';
import { cards } from '../ui/cards.ts';
import { askMark, byTouch, leave, PeekHere } from '../ui/preview/peek.ts';
import { say, sayName } from '../ui/primitives.tsx';
import './tip.css';

/** A slip on its way out, a chart each: the next one in the same chart goes on from it. */
const going = new WeakMap<Element, { el: HTMLElement; at: readonly number[]; left: boolean }>();
const GAP = 14;

/** Beside the mark at (x, y) in a chart `w` wide, on the side it is already on while there is room; over it, or under it, where neither side has any. `off`: the left and right of something it is part of, and the slip stands clear of all of that where it can. */
export function Tip({ x, y, w, off, children }: { x: number; y: number; w: number; off?: readonly [number, number]; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const to = useRef<Follower | null>(null);
  const left = useRef(false);
  useLayoutEffect(() => {
    const el = box.current!;
    const was = to.current ? null : going.get(el.parentElement!);
    answer();
    const wide = el.offsetWidth;
    const free = !!off && (off[0] - GAP - wide >= 0 || off[1] + GAP + wide <= w);
    const [xl, xr] = free ? off : [x, x];
    const fits = (l: boolean) => (l ? xl - GAP - wide >= 0 : xr + GAP + wide <= w);
    const open = !!to.current || !!was;
    if (was) left.current = was.left;
    const l = open && fits(left.current) ? left.current : fits(false) ? false : fits(true) || x > w / 2;
    // a phone's chart: it stays inside the chart, and off the mark
    const over = !fits(l);
    const high = el.offsetHeight;
    const lx = Math.max(0, Math.min(w - wide, x - wide / 2));
    // the edge nearest the mark is what travels, so a wider slip grows away from it
    const goal = over ? [l ? lx + wide : lx, y - high - GAP >= -24 ? y - high - GAP : y + GAP + 10] : [l ? xl - GAP : xr + GAP, Math.max(0, y - 70)];
    to.current ??= follow(was?.at ?? goal, ([ex, ey]) => {
      el.style.transform = `translate3d(${ex.toFixed(2)}px, ${ey.toFixed(2)}px, 0)${left.current ? ' translateX(-100%)' : ''}`;
    }, { pace: ALONG });
    if (open && l !== left.current) {
      const [ex, ey] = to.current.now();
      left.current = l;
      to.current.to([l ? ex + wide : ex - wide, ey], true);
    }
    left.current = l;
    was?.el.remove();
    to.current.to(goal, !open);
    if (!open) play(el.firstElementChild as HTMLElement, { opacity: 0, transform: 'perspective(600px) translateY(6px) rotateX(-14deg)' }, { ms: MS.quick });
  }, [x, y, w, off?.[0], off?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = box.current!;
    const home = el.parentElement!;
    return () => {
      const at = to.current?.now();
      to.current?.stop();
      to.current = null;
      if (!at || calm() === 'still') return;
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute('role');
      ghost.setAttribute('aria-hidden', 'true');
      const mine = { el: ghost, at: [...at], left: left.current };
      going.get(home)?.el.remove();
      home.append(ghost);
      going.set(home, mine);
      ghost.animate([{ opacity: 0 }], { duration: MS.press, fill: 'forwards' }).finished.then(() => {
        ghost.remove();
        if (going.get(home) === mine) going.delete(home);
      }, () => undefined);
    };
  }, []);
  return <div ref={box} className="tip" role="status" translate="no"><div className="tip-in">{children}</div></div>;
}

export function PlayerTip({ d, x, y, w, says, also, tap, keyed, rows, strip, told }: {
  d: Ranked; x: number; y: number; w: number;
  /** What this chart in particular says of them. */
  says?: ReactNode;
  /** A few words more, beside their place and score. */
  also?: string | false;
  /** What pressing does, where it is not to open them. */
  tap?: ReactNode;
  /** Reached with a key. */
  keyed?: boolean;
  /** In a list: the card goes over or under the row and not beside it. */
  rows?: boolean;
  /** On a line of everybody (Strip.tsx): the card stands at the end of it. Which of the seven scores it is, or -1. */
  strip?: number;
  /** Their figure, where there is no card to say it. */
  told?: string;
}) {
  const place = useContext(PeekHere);
  const here = !!place && cards(place) && !!d.o && !byTouch();
  const spot = useRef<HTMLElement>(null);
  const last = useRef<{ says?: ReactNode; tap?: ReactNode }>({});
  last.current = { says: (also || says) && <>{also && <p>{also}</p>}{says && <p>{says}</p>}</>, tap };
  useEffect(() => {
    const el = here && spot.current?.parentElement?.querySelector('svg');
    if (!el) return;
    return askMark({ kind: 'player', key: d.key, from: strip === undefined ? 'mark' : 'strip', skill: strip !== undefined && strip >= 0 ? strip : undefined, el, tip: { x, y }, rows, keyed, ...last.current });
  }, [here, d.key, x, y, rows, keyed, strip]);
  useEffect(() => (here ? leave : undefined), [here]);
  if (here) return <i ref={spot} hidden />;
  return (
    <Tip x={x} y={y} w={w}>
      <p className="tip-name">{d.name}</p>
      <p className="tip-sub">{d.squad} · {d.league}</p>
      <p className="tip-nums num">#{placeOf(d)} · {sayName(d)} {say(d)}{also && ` · ${also}`}</p>
      {(says ?? told) && <div className="tip-nums num">{says ?? told}</div>}
      {tap && <p className="tip-sub">{tap}</p>}
    </Tip>
  );
}

/** Its shadow falls a little lower; the mark stays exactly on its value. */
export function Raised({ x, y, r, top, fill }: { x: number; y: number; r: number; top?: boolean; fill?: string }) {
  return (
    <g className="raised" aria-hidden="true">
      <circle className="shade" cx={x} cy={y + 3.5} r={r + 1.5} />
      <circle className={top ? 'top' : undefined} cx={x} cy={y} r={r + 1} style={{ fill }} />
    </g>
  );
}
