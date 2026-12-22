/**
 * A card with real depth: sheets of paper behind it, its face, and whatever
 * is on it standing at its own height. Give a child the class `sp-z` and a
 * `--z` in pixels and it lifts off the face; the numbers part as the card is
 * tilted and close up again at rest.
 */
import { useEffect, useRef } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { tilt } from '../core/tilt.ts';
import '../styles/spatial.css';

export const z = (px: number) => ({ '--z': px }) as CSSProperties;

export function DepthCard({ children, sheets = 2, leans, max = 6, boxRef, className, ...rest }: {
  children: ReactNode;
  /** Sheets of paper behind the face. */
  sheets?: number;
  /** Lean to the pointer. For cards that stay; one that comes and goes takes its lean from its popup. */
  leans?: boolean; max?: number;
  boxRef?: (el: HTMLDivElement | null) => void;
} & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => (leans && box.current ? tilt(box.current, { max }) : undefined), [leans, max]);
  return (
    <div {...rest} ref={(el) => { box.current = el; boxRef?.(el); }} className={`sp-stage${className ? ` ${className}` : ''}`}>
      <div className="sp-card">
        {Array.from({ length: sheets }, (_, i) => <i key={i} className="sp-sheet" style={{ '--n': sheets - i } as CSSProperties} aria-hidden="true" />)}
        <i className="sp-face" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
