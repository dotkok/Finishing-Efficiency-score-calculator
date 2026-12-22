/**
 * A card with real depth: sheets of paper behind it, its face, and whatever
 * is on it standing at its own height. Give a child the class `sp-z` and a
 * `--z` in pixels and it lifts off the face. It floats square to the page: it
 * does not lean to the pointer.
 */
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import '../styles/spatial.css';

export const z = (px: number) => ({ '--z': px }) as CSSProperties;

export function DepthCard({ children, sheets = 2, boxRef, className, ...rest }: {
  children: ReactNode;
  /** Sheets of paper behind the face. */
  sheets?: number;
  boxRef?: (el: HTMLDivElement | null) => void;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} ref={boxRef} className={`sp-stage${className ? ` ${className}` : ''}`}>
      <div className="sp-card">
        {Array.from({ length: sheets }, (_, i) => <i key={i} className="sp-sheet" style={{ '--n': sheets - i } as CSSProperties} aria-hidden="true" />)}
        <i className="sp-face" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
