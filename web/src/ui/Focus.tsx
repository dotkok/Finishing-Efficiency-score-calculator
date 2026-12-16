/**
 * A player on a page of their own (2026-12-16). It used to be a narrow column
 * beside the board with a scrollbar of its own; now the board steps aside for
 * it and waits, search, sorting and place in the list kept, until the way
 * back is taken. While it is open the filter bar gives way to this one: back,
 * the players either side of them on that list, and a search for anybody else.
 * Shared by the Overview (OutFocus.tsx) and Finishing (PlayerPanel.tsx).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FindNote } from './Missing.tsx';
import type { Hit } from './OutBar.tsx';
import { useBarHeight } from './OutBar.tsx';
import './focus.css';

export interface Beside { name: string; go: () => void }
export interface Steps { at: number; n: number; before: Beside | null; after: Beside | null }

const Arrow = ({ back }: { back?: boolean }) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d={back ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function FocusBar({ name, back, steps, search, setSearch, hits, found, under }: {
  /** Whose page it is, for when their heading has been scrolled past. */
  name: string;
  back: () => void; steps: Steps | null;
  search: string; setSearch: (s: string) => void;
  /** Who the search finds, to go straight to; null while it is too short. */
  hits: { list: Hit[]; more: number } | null;
  /** How many the board will show for this search. */
  found: number | null;
  /** The row under it: which score the page is about. */
  under?: React.ReactNode;
}) {
  const bar = useBarHeight<HTMLElement>();
  // the list opens for a search typed here; one brought along from the board stays quietly in its box
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const shown = open && !!hits;
  const take = (go: () => void) => { setOpen(false); go(); };
  return (
    <section ref={bar} aria-label="This player and the list they are on" className={`filters focusbar${under ? ' two' : ''}`}>
      <div className="wrap focus-row">
        <button type="button" className="pill solid focus-back" onClick={back}>
          <Arrow back /><span className="wide-word">Back to the board</span><span className="narrow-word" aria-hidden="true">Board</span>
        </button>
        <div className="focus-steps" role="group" aria-label={steps ? 'The list they were opened from' : 'The player'}>
          {steps && <button type="button" className="pill icon" disabled={!steps.before} onClick={steps.before?.go} aria-label={steps.before ? `Previous on the list: ${steps.before.name}` : 'Nobody before them on the list'} title={steps.before?.name}><Arrow back /></button>}
          <p className="focus-name" aria-live="polite"><b>{name}</b>{steps && <span className="num">{steps.at.toLocaleString('en-GB')} of {steps.n.toLocaleString('en-GB')}<span className="wide-word"> on the list</span></span>}</p>
          {steps && <button type="button" className="pill icon" disabled={!steps.after} onClick={steps.after?.go} aria-label={steps.after ? `Next on the list: ${steps.after.name}` : 'Nobody after them on the list'} title={steps.after?.name}><Arrow /></button>}
        </div>
        <div ref={box} className="search" role="search"
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || !shown) return;
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }}>
          <input className="input" type="search" value={search} placeholder="Find a player or club" aria-label="Find another player or club" data-search
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !hits) return;
              // one name is who they meant; more than one is for the board
              take(hits.list.length === 1 ? hits.list[0].go : back);
            }} />
          {shown && (
            <div className="focus-hits" onMouseDown={(e) => { if (!(e.target as Element).closest('button')) e.preventDefault(); }}>
              {hits.list.length ? (
                <ul aria-label="Players found">
                  {hits.list.map((h) => <li key={h.key}><button type="button" onClick={() => take(h.go)}><span>{h.name}</span><span className="why">{h.where}</span></button></li>)}
                </ul>
              ) : <FindNote q={search} lead="Nobody with that name is on this list." onSearch={setSearch} />}
              {!!found && <button type="button" className="link" onClick={() => take(back)}>See {found === 1 ? 'the one' : `the ${found}`} on the board</button>}
            </div>
          )}
        </div>
      </div>
      {under}
    </section>
  );
}

/** The page's link, copied. Where a browser will not copy it, it is shown, ready to be copied by hand. */
export function CopyLink() {
  const [s, setS] = useState<'no' | 'done' | 'show'>('no');
  useEffect(() => {
    if (s !== 'done') return;
    const t = window.setTimeout(() => setS('no'), 2400);
    return () => clearTimeout(t);
  }, [s]);
  const copy = () => {
    const url = window.location.href;
    if (!navigator.clipboard) return setS('show');
    navigator.clipboard.writeText(url).then(() => setS('done'), () => setS('show'));
  };
  return (
    <>
      <button type="button" className="pill" onClick={copy}><span aria-live="polite">{s === 'done' ? 'Link copied' : 'Copy link'}</span></button>
      {s === 'show' && <input className="input focus-link" readOnly aria-label="The link to this page" value={window.location.href} autoFocus onFocus={(e) => e.currentTarget.select()} />}
    </>
  );
}

const ROW = '.ov-board tr[aria-selected="true"], .ov-board .lb-list [aria-current="true"]';
const reading = () => !!document.querySelector('[role="dialog"]') || !!(document.activeElement as HTMLElement | null)?.closest('input, textarea, select, [role="combobox"]');
/**
 * Opening someone starts their page at the top, with their name where the
 * keyboard is; coming back finds the board where it was left, on their row.
 * Escape is a way back too. `open` is undefined while whoever the link names
 * is still loading, and `page` false where there is no board to come back to.
 */
export function useFocusPage(open: string | null | undefined, page: boolean, back: () => void) {
  const was = useRef<string | null | undefined>(undefined);
  const y = useRef(0);
  useEffect(() => {
    const on = () => { if (!was.current) y.current = window.scrollY; };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useLayoutEffect(() => {
    if (open === undefined) return;
    const before = was.current;
    was.current = open;
    if (open && !before) {
      window.scrollTo(0, 0);
      // arriving by link leaves the keyboard where the browser put it
      if (before === null) document.getElementById('pf-name')?.focus({ preventScroll: true });
      return;
    }
    // moved on to somebody whose numbers had to be fetched: what was pressed has gone, and the keyboard's place with it
    if (open && open !== before && document.activeElement === document.body) document.getElementById('pf-name')?.focus({ preventScroll: true });
    if (open || !before || !page) return;
    const at = y.current;
    const put = () => {
      y.current = at;
      window.scrollTo(0, at);
      // someone else was opened from their page: theirs is the row to come back to
      const row = [...document.querySelectorAll<HTMLElement>(ROW)].find((el) => el.offsetParent);
      row?.scrollIntoView({ block: 'nearest' });
      row?.focus({ preventScroll: true });
    };
    put();
    // the charts beside the board measure themselves a frame later, and the page is its full length again
    requestAnimationFrame(() => requestAnimationFrame(put));
  }, [open, page]);
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || reading()) return;
      e.preventDefault();
      back();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, back]);
}
