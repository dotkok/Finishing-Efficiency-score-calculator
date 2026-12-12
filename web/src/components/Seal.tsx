/**
 * The mark: a seal, one inch square. 寸 (cùn) is the Chinese inch: a bar, a
 * post with a hook, and a dot. Read another way it is a leg, a boot and a
 * ball, which is why the dot here is round. Seven layers, one for each score:
 * the big one is laid a layer at a time, and the character can only be read
 * once they are all down.
 */
import { useId } from 'react';

const STONE = 'M7.2 5.9 L30 5.1 L56 5.5 Q58.9 5.6 58.9 8.4 L58.5 31 L59.3 55.6 Q59.3 58.9 56.2 59 L34 58.4 L8.2 59.3 Q4.9 59.3 4.9 56.2 L5.5 33 L4.7 8.9 Q4.7 6 7.2 5.9 Z';
const INCH = 'M12 19.8 L35.3 19.1 L35.4 10.8 L42.2 10.4 L42 18.9 L52.6 18.4 L52 25.4 L41.9 25.7 L41.7 46.6 Q41.6 53.6 34.6 53.6 Q29.2 53.6 25.2 49.4 L28.9 44.5 Q31.6 47.1 33.4 47.1 Q35.1 47.1 35.1 44.4 L35.2 25.9 L12.4 26.6 Z';
const BALL = 'M21.9 33 a5.7 5.7 0 1 0 .01 0 Z';
export const LAYERS = 7;

export function Seal({ className, lit = LAYERS, laid = false }: {
  className?: string;
  /** How many of the seven layers are down. */
  lit?: number;
  /** Lay them one at a time. */
  laid?: boolean;
}) {
  const id = useId().replace(/:/g, '');
  const d = `${STONE} ${INCH} ${BALL}`;
  const h = 56 / LAYERS;
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`seal${laid ? ' laid' : ''}${className ? ` ${className}` : ''}`}>
      {lit >= LAYERS && !laid ? <path d={d} fillRule="evenodd" fill="currentColor" /> : Array.from({ length: Math.min(LAYERS, lit) }, (_, k) => (
        <g key={k} className="lay" style={{ '--k': k } as React.CSSProperties}>
          <clipPath id={`${id}${k}`}><rect x="0" y={60 - (k + 1) * h} width="64" height={h - (laid ? 0.55 : 0.7)} /></clipPath>
          <path d={d} fillRule="evenodd" fill="currentColor" clipPath={`url(#${id}${k})`} />
        </g>
      ))}
    </svg>
  );
}
