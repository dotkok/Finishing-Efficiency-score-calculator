/** The ten round a player, as faces to point at and press, and the player, whatever drawing they stand in (Star, Well, Branches). */
import type { RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';
import type { Around, Kin } from '../../alike.ts';
import type { Ranked } from '../../model.ts';
import { Bust } from '../../ui/Bust.tsx';
import './around.css';

/** What every one of the drawings is told, and may say back. */
export interface Asked {
  /** Whoever is set beside the player. */
  shown: string;
  /** Whoever it is to be turned to. */
  front: string | null;
  /** Somebody is pointed at: whatever moves by itself waits. */
  held: boolean;
  /** There is room for everybody's name. */
  names: boolean;
  /** How high the drawing is: the same for all of them, so that nothing on the page moves when one takes another's place. */
  high: number;
  /** It takes another's place, and is simply there: no entrance. */
  settled: boolean;
  onPoint: (key: string) => void; onLeave: () => void; onKey: (key: string) => void; onSelect: (key: string) => void;
}

/** How alike each is next to the other nine: 0 the most, 1 the least. */
export const among = ({ kin }: Around) => {
  const [a, b] = [kin[0].gap, kin[kin.length - 1].gap];
  return (k: Kin) => (b > a ? (k.gap - a) / (b - a) : 0);
};
/** The more alike, the bigger the face. */
export const faceOf = (near: Around, names: boolean) => { const f = among(near); return (k: Kin) => Math.round(names ? 62 - 20 * f(k) : 38 - 8 * f(k)); };

/** Put one of them down: where, how big, and which way out their name goes. Only finished pictures slide, so the page never has to work out its layout again. */
export function lay(b: HTMLElement, [one, bust, name]: Pose, names: boolean, side?: number) {
  b.style.transform = one;
  (b.firstElementChild as HTMLElement).style.transform = bust;
  if (!names) return;
  const tag = b.lastElementChild as HTMLElement;
  tag.style.transform = name;
  if (side === undefined) return;
  const to = side > 0.55 ? 'left' : side < -0.55 ? 'right' : 'center';
  if (tag.style.textAlign !== to) tag.style.textAlign = to;
}
export type Pose = [one: string, bust: string, name: string];
export type Tag = readonly [wide: number, high: number];
const lean = (v: number) => Math.max(-1, Math.min(1, v * 1.35));
/**
 * `ox`, `oy`: which way is out. The name goes that way until its nearest
 * corner is clear of the face. `tag` is how big the name is and `room` how wide
 * the drawing: where a long one would run over the edge it slides under the
 * face, or over it. All in pixels: only then is a browser sure to play a move
 * by itself.
 */
export function pose(x: number, y: number, scale: number, ox: number, oy: number, d: number, [W, H]: Tag = [0, 0], room = Infinity): Pose {
  const r = (d * scale) / 2;
  let nx = ox * (r + 10) + ((lean(ox) - 1) / 2) * W;
  let ny = oy * (r + 7) + ((lean(oy) - 1) / 2) * H;
  const over = Math.max(0, x + nx + W - room) - Math.max(0, -(x + nx));
  if (over) {
    nx -= over;
    ny += (oy < -0.15 ? -1 : 1) * Math.min(1, Math.abs(over) / 24) * (r + H / 2 + 3) * (1 - Math.abs(oy));
  }
  return [`translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`, `scale(${scale.toFixed(3)})`, `translate(${nx.toFixed(1)}px, ${ny.toFixed(1)}px)`];
}
/** How big everybody's name is, measured when that can have changed: other people, another width, another font (the portfolio's script says so with a resize). Call it before anything is laid. */
export function useTags(root: RefObject<HTMLElement>, on: readonly unknown[]) {
  const tags = useRef(new Map<string, Tag>());
  useLayoutEffect(() => {
    const read = () => root.current?.querySelectorAll<HTMLElement>('.pk-one').forEach((b) => { const n = b.lastElementChild as HTMLElement; tags.current.set(b.dataset.key!, [n.offsetWidth, n.offsetHeight]); });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, on); // eslint-disable-line react-hooks/exhaustive-deps
  return tags.current;
}

export function Ones({ kin, d, asked, busy }: { kin: readonly Kin[]; d: (k: Kin) => number; asked: Asked; /** Being dragged about. */ busy?: () => boolean }) {
  return kin.map((k) => {
    const words = k.r.name.split(' ');
    const last = words.pop();
    return (
      <button key={k.r.key} type="button" className={`pk-one${k.r.key === asked.shown ? ' on' : ''}`} data-key={k.r.key} style={{ '--d': `${d(k)}px` } as React.CSSProperties}
        onPointerEnter={() => { if (!busy?.()) asked.onPoint(k.r.key); }} onPointerLeave={asked.onLeave} onClick={() => asked.onSelect(k.r.key)}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) asked.onKey(k.r.key); }} onBlur={asked.onLeave}>
        <Bust pid={k.r.o!.pid} name={k.r.name} />
        <span className={asked.names ? 'pk-name' : 'sr'}>{words.length > 0 && <small>{words.join(' ')} </small>}<b>{last}</b> <i className="num">{k.gap.toFixed(1)}<span className="sr"> points a score apart</span></i></span>
      </button>
    );
  });
}
/** The player. `at` puts them somewhere that does not move; left out, the drawing moves them itself. */
export const Me = ({ p, tall, at }: { p: Ranked; tall: number; at?: readonly [number, number] }) => (
  <span className="pk-me" style={{ width: tall, height: tall, transform: at && `translate(${at[0] - tall / 2}px, ${at[1] - tall / 2}px)` }} aria-hidden="true"><Bust pid={p.o!.pid} name={p.name} tone="a" /></span>
);
