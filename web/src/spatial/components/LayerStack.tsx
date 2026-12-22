/**
 * What something is made of, as a pile of slabs drawn slightly apart. A slab
 * is as thick as its part counts for, and can be filled along its front to
 * show how much of that part there is. The slabs explain and the words
 * measure: every number is written beside its slab, and nothing has to be
 * read off the turned shape.
 */
import type { CSSProperties } from 'react';
import type { Turn } from '../core/solid.ts';
import { lands, piled, spaced } from '../core/solid.ts';
import '../styles/spatial.css';

export interface Layer {
  name: string;
  /** Its share of the whole, in any unit. */
  weight: number;
  /** 0 to 1 along the front of the slab; null for not known, absent for no fill. */
  fill?: number | null;
  /** Written after the name. */
  note?: string;
  /** Under the name, smaller. */
  sub?: string;
  /** A second amount, as a line across the front, and what is written for it. */
  mark?: number | null;
  also?: string;
}

const px = (v: number) => `${v.toFixed(2)}px`;

export function LayerStack({ layers, label, on, wide = 100, deep = 44, tall = 78, gap = 6, line: least, words = 172, turn = { x: -26, y: -34 } }: {
  layers: readonly Layer[];
  /** All of it in a sentence, for whoever cannot see it. */
  label: string;
  /** The one being talked about: it slides out of the pile, and the others step back. */
  on?: number;
  wide?: number; deep?: number; tall?: number; gap?: number;
  /** The least height a line of words needs, and the width of the words. */
  line?: number; words?: number;
  turn?: Turn;
}) {
  const line = least ?? (layers.some((l) => l.sub) ? 33 : 17);
  const total = layers.reduce((t, l) => t + l.weight, 0) || 1;
  const slabs = piled(layers.map((l) => l.weight), tall, 5);
  const all = tall + gap * (layers.length - 1);
  // the box the turned pile fits in
  const corners = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => lands([(a * wide) / 2, (b * all) / 2, (c * deep) / 2], turn))));
  const right = Math.max(...corners.map((c) => c[0]));
  const low = Math.max(...corners.map((c) => c[1]));
  const high = Math.max(low * 2, layers.length * line + 2);
  const at = slabs.map((s, i) => ({ h: s.h, shut: s.top + s.h / 2 - tall / 2, open: s.top + s.h / 2 + i * gap - all / 2 }));
  const ends = at.map((s) => lands([wide / 2, s.open, 0], turn));
  const rows = spaced(ends.map((e) => e[1] + high / 2), line, line / 2, high - line / 2);
  const reach = right + 20;
  return (
    <div className={`sp-stack${on === undefined ? '' : ' picked'}`} role="img" aria-label={label} style={{ width: right + reach + 6 + words, height: high }}>
      <svg className="sp-stack-lines" width={right + reach} height={high} aria-hidden="true">
        {ends.map((e, i) => <path key={i} d={`M${px(right + e[0]).slice(0, -2)} ${(e[1] + high / 2).toFixed(1)} L${(right + right + 6).toFixed(1)} ${rows[i].toFixed(1)} H${(right + reach).toFixed(1)}`} />)}
      </svg>
      <div className="sp-solid" style={{ left: right, top: high / 2, transform: `rotateX(${turn.x}deg) rotateY(${turn.y}deg)` }} aria-hidden="true">
        {at.map((s, i) => (
          <div key={i} className={`sp-slab${on === i ? ' on' : ''}`} style={{ '--shut': px(s.shut), '--open': px(s.open) } as CSSProperties}>
            <i className="top" style={{ width: wide, height: deep, transform: `translate(-50%, -50%) rotateX(90deg) translateZ(${px(s.h / 2)})` }} />
            <i className="end" style={{ width: deep, height: s.h, transform: `translate(-50%, -50%) rotateY(90deg) translateZ(${px(wide / 2)})` }} />
            <i className={`front${layers[i].fill === null ? ' none' : ''}`} style={{ width: wide, height: s.h, transform: `translate(-50%, -50%) translateZ(${px(deep / 2)})` }}>
              {layers[i].fill !== undefined && layers[i].fill !== null && <b style={{ transform: `scaleX(${layers[i].fill})` }} />}
              {typeof layers[i].mark === 'number' && <s style={{ left: `${layers[i].mark! * 100}%` }} />}
            </i>
          </div>
        ))}
      </div>
      <ul className="sp-stack-words" style={{ left: right + reach + 6, width: words }} aria-hidden="true">
        {layers.map((l, i) => (
          <li key={l.name} className={on === i ? 'on' : undefined} style={{ top: rows[i] }}>
            <span>{l.name}</span><b>{Math.round((100 * l.weight) / total)}%</b>{l.note !== undefined && <em>{l.note}</em>}{l.also !== undefined && <em className="also">{l.also}</em>}{l.sub && <small>{l.sub}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}
