/**
 * The tag beside a number that says what kind it is: per 90, the season, a
 * share. Point at it, tap it or tab to it and it says what that means, and
 * for a number per 90 what the season's own count was and in how many minutes
 * (2026-12-15: a table that mixed the two said neither).
 *
 * The note is drawn in the page's main part, not inside the table: a table that
 * scrolls, or a list that measures itself, would cut it off.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Ranked } from '../model.ts';
import type { Measure } from '../charts/measures.ts';
import { FES_SAYS, seasonOf, UNIT_SAYS, UNIT_TAG, unitOf } from '../charts/units.ts';
import './unit.css';

const minutesOf = (r: Ranked) => r.o?.c.min ?? r.totals?.time ?? NaN;
const whole = (v: number) => Math.round(v).toLocaleString('en-GB');

export function UnitTag({ m, who }: { m: Measure; who: readonly Ranked[] }) {
  const id = useId();
  const unit = unitOf(m.id);
  const tag = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** Pressed: it stays until it is pressed again, or something else is. */
  const held = useRef(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const shut = () => { held.current = false; setOpen(false); setAt(null); };
  useLayoutEffect(() => {
    if (!open || !tag.current || !note.current) return;
    const t = tag.current.getBoundingClientRect();
    const n = note.current.getBoundingClientRect();
    const left = Math.max(12, Math.min(document.documentElement.clientWidth - n.width - 12, t.left + t.width / 2 - n.width / 2));
    const under = t.bottom + 8 + n.height < window.innerHeight - 8;
    setAt({ left, top: under ? t.bottom + 8 : Math.max(8, t.top - n.height - 8) });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!(e.target instanceof Node) || !tag.current?.contains(e.target)) shut(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') shut(); };
    window.addEventListener('scroll', shut, { passive: true, capture: true });
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('scroll', shut, { capture: true });
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  if (!unit) return null;
  const says = m.id === 'fes' ? FES_SAYS : UNIT_SAYS[unit];
  const rows = who.map((r) => ({ name: r.name, min: minutesOf(r), n: seasonOf(m.id, m.get(r), minutesOf(r)) })).filter((r) => Number.isFinite(r.min));
  const counted = unit === 'p90' && rows.every((r) => r.n !== null);
  const timed = (counted || unit === 'season') && m.id !== 'min' && rows.length > 0;
  return (
    <>
      <button ref={tag} type="button" className={`unit u-${unit}`} aria-describedby={open ? id : undefined} aria-expanded={open}
        onPointerEnter={(e) => { if (e.pointerType !== 'touch') setOpen(true); }} onPointerLeave={(e) => { if (e.pointerType !== 'touch' && !held.current) shut(); }}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setOpen(true); }} onBlur={shut}
        onClick={(e) => { e.stopPropagation(); if (held.current) shut(); else { held.current = true; setOpen(true); } }}>{UNIT_TAG[unit]}</button>
      {open && createPortal(
        <div ref={note} id={id} role="tooltip" className="unit-note" style={at ?? { left: 0, top: 0, visibility: 'hidden' }}>
          <p className="tip-name">{m.label}</p>
          <p>{says}</p>
          {timed && (
            <ul>
              {rows.map((r) => <li key={r.name}><span>{r.name}</span><span className="num">{counted ? `${r.n} this season, ` : ''}{whole(r.min)} min</span></li>)}
            </ul>
          )}
        </div>, tag.current?.closest('main') ?? document.body)}
    </>
  );
}
