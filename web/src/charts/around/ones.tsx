/** The ten round a player, as faces to point at and press, whatever drawing they stand in (Well, Web, Branches). */
import type { Kin } from '../../alike.ts';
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

/** Put one of them down: where, how big, and which way out their name goes. Only finished pictures slide, so the page never has to work out its layout again. */
export function lay(b: HTMLElement, [one, bust, name]: Pose, names: boolean) {
  b.style.transform = one;
  (b.firstElementChild as HTMLElement).style.transform = bust;
  if (names) (b.lastElementChild as HTMLElement).style.transform = name;
}
export type Pose = [one: string, bust: string, name: string];
export const pose = (x: number, y: number, scale: number, ox: number, oy: number, d: number): Pose => [
  `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`, `scale(${scale.toFixed(3)})`,
  `translate(${(ox * ((d * scale) / 2 + 9)).toFixed(1)}px, ${(oy * ((d * scale) / 2 + 20)).toFixed(1)}px) translate(${(50 * ox - 50).toFixed(1)}%, -50%)`,
];

export function Ones({ kin, d, asked, num, busy }: { kin: readonly Kin[]; d: number; asked: Asked; /** Their number is written by their name. */ num?: boolean; /** Being dragged about. */ busy?: () => boolean }) {
  return kin.map((k) => (
    <button key={k.r.key} type="button" className={`pk-one${k.r.key === asked.shown ? ' on' : ''}`} data-key={k.r.key} style={{ '--d': `${d}px` } as React.CSSProperties}
      onPointerEnter={() => { if (!busy?.()) asked.onPoint(k.r.key); }} onPointerLeave={asked.onLeave} onClick={() => asked.onSelect(k.r.key)}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) asked.onKey(k.r.key); }} onBlur={asked.onLeave}>
      <Bust pid={k.r.o!.pid} name={k.r.name} />
      <span className={asked.names ? 'pk-name' : 'sr'}>{k.r.name.replace(/ (?=\S+$)/, '\n')}{num && asked.names && <small className="num"> {k.gap.toFixed(1)}</small>} <span className="sr">{k.gap.toFixed(1)} points a score apart</span></span>
    </button>
  ));
}
