/**
 * Choosing a club from its league's table: the list is the table itself, in
 * its order, small. Arrow keys, Home, End and the first letters go through it,
 * as they do in the browser's own list; Escape puts it away. A season without
 * results keeps the browser's list, A to Z.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Pips } from './Table.tsx';
import type { Standing } from './table.ts';
import { markOf } from './table.ts';
import { ord } from './words.ts';

export function ClubPick({ league, names, table, value, onPick }: { league: string; names: readonly string[]; table: readonly Standing[] | null; /** None on a league's own page. */
  value: string | null; onPick: (club: string) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', when: 0 });
  const id = useId();
  const rows = (table ?? []).filter((r) => names.includes(r.name));
  const mine = rows.findIndex((r) => r.name === value);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useLayoutEffect(() => { if (open) list.current?.focus({ preventScroll: true }); }, [open]);
  // the row in hand is kept in sight, inside the list alone
  useLayoutEffect(() => {
    const box = list.current;
    const row = box?.children[at] as HTMLElement | undefined;
    if (!open || !box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop - 4;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight + 4;
  }, [open, at]);
  // a club that has no matches on record would be missing from the table: the plain list has everybody
  if (!table || rows.length < names.length) {
    return <select className="input" aria-label="Club" value={value ?? ''} onChange={(e) => onPick(e.target.value)}>{!value && <option value="" disabled>Choose a club</option>}{names.map((c) => <option key={c} value={c}>{c}</option>)}</select>;
  }
  const show = () => { setAt(Math.max(0, mine)); setOpen(true); };
  const shut = () => { setOpen(false); root.current?.querySelector('button')?.focus({ preventScroll: true }); };
  const take = (i: number) => { shut(); if (rows[i].name !== value) onPick(rows[i].name); };
  const keys = (e: KeyboardEvent) => {
    const to = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1, PageDown: at + 8, PageUp: at - 8 } as Record<string, number>)[e.key];
    if (to !== undefined) setAt(Math.max(0, Math.min(rows.length - 1, to)));
    else if (e.key === 'Enter' || (e.key === ' ' && Date.now() - typed.current.when > 700)) take(at);
    else if (e.key === 'Escape') shut();
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const t = typed.current;
      t.text = (Date.now() - t.when > 700 ? '' : t.text) + e.key.toLowerCase();
      t.when = Date.now();
      const i = rows.findIndex((r) => r.name.toLowerCase().startsWith(t.text));
      const inside = i < 0 ? rows.findIndex((r) => r.name.toLowerCase().includes(` ${t.text}`)) : i;
      if (inside >= 0) setAt(inside);
    } else return;
    e.preventDefault();
  };
  return (
    <span className={`lx-pick${open ? ' open' : ''}`} ref={root}>
      <button type="button" className="input" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={value ? `Club: ${value}, ${ord(rows[mine]?.n ?? 0)} in ${league}. Choose another` : `Choose a club of ${league}`}
        onClick={() => (open ? shut() : show())} onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show(); } }}>
        {value && <span className="num n">{rows[mine]?.n}</span>}<span className="c">{value ?? 'Choose a club'}</span><span className="v" aria-hidden="true" />
      </button>
      {open && (
        <span className="lx-list">
          <span className="heads" aria-hidden="true"><span>#</span><span>Club</span><span>Form</span><span>GD</span><span>Pts</span></span>
          <ul ref={list} id={id} role="listbox" tabIndex={0} aria-label={`Clubs of ${league}, in the order of the table`} aria-activedescendant={`${id}-${at}`} onKeyDown={keys} onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node)) setOpen(false); }}>
            {rows.map((r, i) => (
              <li key={r.name} id={`${id}-${i}`} role="option" aria-selected={r.name === value} aria-label={`${ord(r.n)}, ${r.name}, ${r.pts} points`} className={`${markOf(league, i, rows.length)}${i === at ? ' at' : ''}`.trim() || undefined}
                onPointerMove={() => i !== at && setAt(i)} onClick={() => take(i)}>
                <span className="num n">{r.n}</span><span className="c">{r.name}</span><Pips form={r.form} /><span className="num">{r.gd > 0 ? `+${r.gd}` : r.gd < 0 ? `−${-r.gd}` : 0}</span><b className="num">{r.pts}</b>
              </li>
            ))}
          </ul>
        </span>
      )}
    </span>
  );
}
