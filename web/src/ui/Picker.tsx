/**
 * Find a player by typing. 2026-12-09: our own list in place of the browser's
 * datalist, so it can say who each name is (rank, club, league, score), find
 * Mbappé from "mbappe", and look like the rest of the app. The ARIA combobox
 * pattern: arrows move, Enter takes, Escape puts the name back.
 * Shared by Compare, Shots and the calculator.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ranked } from '../model.ts';
import { fold } from '../model.ts';
import { fmt } from './primitives.tsx';

export interface Option { key: string; name: string; sub: string; lead?: string; tail?: string }

const SHOW = 60;

/** The best matches first: a name that starts with it, a word that does, then anywhere (club included). */
function search(options: readonly Option[], q: string): Option[] {
  const f = fold(q.trim());
  if (!f) return [...options];
  const hits: { o: Option; s: number; i: number }[] = [];
  options.forEach((o, i) => {
    const n = fold(o.name);
    const s = n.startsWith(f) ? 0 : n.split(/[\s-]/).some((w) => w.startsWith(f)) ? 1 : n.includes(f) ? 2 : fold(o.sub).includes(f) ? 3 : -1;
    if (s >= 0) hits.push({ o, s, i });
  });
  return hits.sort((a, b) => a.s - b.s || a.i - b.i).map((h) => h.o);
}

export function Combo({ id, label, options, value, onChange, placeholder = 'Search a player…', tone }: {
  id: string;
  label: string;
  options: readonly Option[];
  value: Option | null;
  onChange: (key: string) => void;
  placeholder?: string;
  /** Compare's two sides: gold or ink. */
  tone?: 'a' | 'b';
}) {
  /** What has been typed since it opened; null = nothing yet, so the whole list shows. */
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const all = useMemo(() => (open ? search(options, typed ?? '') : []), [open, options, typed]);
  const found = all.slice(0, Math.max(SHOW, at + 10));

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at, open]);

  const show = () => {
    if (open) return;
    setOpen(true);
    setTyped(null);
    setAt(Math.max(0, value ? options.findIndex((o) => o.key === value.key) : 0));
  };
  const close = () => {
    setOpen(false);
    setTyped(null);
  };
  const take = (o: Option | undefined) => {
    if (!o) return;
    close();
    if (o.key !== value?.key) onChange(o.key);
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) show();
      else setAt((k) => Math.max(0, Math.min(all.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      take(found[at]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') close();
  };

  return (
    <div ref={box} className={`field grow combo${tone ? ` ${tone}` : ''}`}>
      <label htmlFor={id} className="kicker">{label}</label>
      <div className="combo-box">
        <input id={id} className="input" type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list"
          aria-activedescendant={open && found[at] ? `${id}-o${at}` : undefined} autoComplete="off" spellCheck={false}
          placeholder={value && open ? value.name : placeholder} value={typed ?? value?.name ?? ''}
          onFocus={(e) => e.currentTarget.select()} onClick={show} onKeyDown={key}
          onChange={(e) => {
            setOpen(true);
            setTyped(e.target.value);
            setAt(0);
          }} />
        <span className="combo-v" aria-hidden="true">
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        {open && (
          <div className="combo-pop">
            <ul ref={list} id={`${id}-l`} role="listbox" aria-label={label}>
              {found.map((o, k) => (
                <li key={o.key} id={`${id}-o${k}`} role="option" aria-selected={o.key === value?.key} className={k === at ? 'at' : undefined}
                  onPointerMove={() => k !== at && setAt(k)} onPointerDown={(e) => e.preventDefault()} onClick={() => take(o)}>
                  <span className="rk num">{o.lead}</span>
                  <span className="who"><span className="name">{o.name}</span><span className="club">{o.sub}</span></span>
                  <span className="num">{o.tail}</span>
                </li>
              ))}
            </ul>
            {!found.length && <p className="combo-none">Nobody in this view matches “{typed}”.</p>}
            {all.length > found.length && <p className="combo-none">{all.length - found.length} more: type to narrow them.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

const option = (r: Ranked): Option => ({
  key: r.key, name: r.name, sub: `${r.squad} · ${r.league}`, lead: `${r.rank}`, tail: fmt.fes(r.fes),
});

/** The board's players, in rank order. */
export function Picker({ id, label, board, value, onChange, tone }: {
  id: string; label: string; board: readonly Ranked[]; value: Ranked | null; onChange: (key: string) => void; tone?: 'a' | 'b';
}) {
  const options = useMemo(() => [...board].sort((a, b) => a.rank - b.rank).map(option), [board]);
  return <Combo id={id} label={label} options={options} value={value ? option(value) : null} onChange={onChange} tone={tone} />;
}
