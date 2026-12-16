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
import { FindAlso, FindNote } from './Missing.tsx';
import { say } from './primitives.tsx';

export interface Option { key: string; name: string; sub: string; lead?: string; tail?: string }

const SHOW = 60;

/** As people type it: no accents, no apostrophes, a hyphen as a space. */
const flat = (s: string) => fold(s).replace(/['’`.]/g, '').replace(/[-\s]+/g, ' ').trim();
/**
 * The best matches first: a whole first name or surname, a name that starts
 * with it, names with a word for every word typed (in any order), then
 * anywhere, club included.
 */
function search(options: readonly Option[], q: string): Option[] {
  const f = flat(q);
  if (!f) return [...options];
  const typed = f.split(' ');
  const every = (text: string) => { const w = text.split(' '); return typed.every((t) => w.some((x) => x.startsWith(t))); };
  const hits: { o: Option; s: number; i: number }[] = [];
  options.forEach((o, i) => {
    const n = flat(o.name);
    const all = `${n} ${flat(o.sub)}`;
    const s = ` ${n} `.includes(` ${f} `) ? 0 : n.startsWith(f) ? 1 : every(n) ? 2 : n.includes(f) ? 3 : every(all) || all.includes(f) ? 4 : -1;
    if (s >= 0) hits.push({ o, s, i });
  });
  return hits.sort((a, b) => a.s - b.s || a.i - b.i).map((h) => h.o);
}

export function Combo({ id, label, options, value, onChange, placeholder = 'Search a player…', tone, onOpen, note, busy, finder, among = 'in this view', misses }: {
  id: string;
  label: string;
  options: readonly Option[];
  value: Option | null;
  onChange: (key: string) => void;
  placeholder?: string;
  /** Compare's two sides: gold or ink. */
  tone?: 'a' | 'b';
  /** Someone has started looking: time to fetch whatever the list is still missing. */
  onOpen?: () => void;
  /** A line under the names, while the list is not the whole of it. */
  note?: string;
  /** More names are on their way, so nobody can be said to be missing yet. */
  busy?: boolean;
  /** The page's own search: "/" lands here. */
  finder?: boolean;
  /** Who the list covers, for when nobody in it matches. */
  among?: string;
  /** The names are a filtered view: say why someone is not in it, and offer to change that. */
  misses?: boolean;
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
    onOpen?.();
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
    } else if (e.key === 'Tab' && !misses) close();   // with misses, Tab may go on to the notice's buttons
  };
  /** Chosen from the notice: the filters have moved for them already. */
  const brought = (k: string) => {
    close();
    onChange(k);
  };

  return (
    <div ref={box} className={`field grow combo${tone ? ` ${tone}` : ''}`}
      onBlur={(e) => { if (misses && open && !e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <label htmlFor={id} className="kicker">{label}</label>
      <div className="combo-box">
        <input id={id} className="input" type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list"
          aria-activedescendant={open && found[at] ? `${id}-o${at}` : undefined} autoComplete="off" spellCheck={false}
          placeholder={value && open ? value.name : placeholder} value={typed ?? value?.name ?? ''}
          data-search={finder || undefined}
          onFocus={(e) => { e.currentTarget.select(); onOpen?.(); }} onClick={show} onKeyDown={key}
          onChange={(e) => {
            onOpen?.();
            setOpen(true);
            setTyped(e.target.value);
            setAt(0);
          }} />
        <span className="combo-v" aria-hidden="true">
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </span>
        {open && (
          <div className="combo-pop" onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            close();
            box.current?.querySelector('input')?.focus();
          }}>
            <ul ref={list} id={`${id}-l`} role="listbox" aria-label={label}>
              {found.map((o, k) => (
                <li key={o.key} id={`${id}-o${k}`} role="option" aria-selected={o.key === value?.key} className={`${k === at ? 'at' : ''}${o.lead === undefined ? ' nolead' : ''}`.trim() || undefined}
                  onPointerMove={() => k !== at && setAt(k)} onPointerDown={(e) => e.preventDefault()} onClick={() => take(o)}>
                  {o.lead !== undefined && <span className="rk num">{o.lead}</span>}
                  <span className="who"><span className="name">{o.name}</span><span className="club">{o.sub}</span></span>
                  <span className="num">{o.tail}</span>
                </li>
              ))}
            </ul>
            {!found.length && !busy && (misses
              ? <div className="combo-none"><FindNote q={typed ?? ''} lead={`Nobody ${among} matches “${typed}”.`} onPick={brought} onSearch={(n) => { setTyped(n); setAt(0); }} /></div>
              : <p className="combo-none">Nobody {among} matches “{typed}”.</p>)}
            {misses && found.length > 0 && typed && <FindAlso q={typed} onPick={brought} />}
            {all.length > found.length && <p className="combo-none">{all.length - found.length} more: type to narrow them.</p>}
            {note && <p className="combo-none">{note}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

const option = (r: Ranked): Option => ({
  key: r.key, name: r.name, sub: `${r.squad} · ${r.league}${r.few ? ` · ${Math.round(r.o!.c.min)} min` : ''}`, lead: r.few ? '–' : `${r.rank}`, tail: say(r),
});

/** The board's players, in rank order; then, where the page shows them, those with too few minutes to have a rank. */
export function Picker({ id, label, board, few, value, onChange, tone }: {
  id: string; label: string; board: readonly Ranked[]; few?: readonly Ranked[] | null; value: Ranked | null; onChange: (key: string) => void; tone?: 'a' | 'b';
}) {
  const options = useMemo(() => [...[...board].sort((a, b) => a.rank - b.rank), ...(few ?? [])].map(option), [board, few]);
  return <Combo id={id} label={label} options={options} value={value ? option(value) : null} onChange={onChange} tone={tone} misses />;
}
