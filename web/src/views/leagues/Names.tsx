/**
 * The names of the page's sections, on a phone, in a row that stays under the
 * header: press one to go there. The page's own headings say what there is, so
 * a section that is not there is not in the row.
 */
import type { RefObject } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { moves } from '../../spatial/core/calm.ts';
import { useFollow } from '../../spatial/components/useFollow.ts';

/** Shorter than the heading, where the heading is a sentence. */
const SHORT: Record<string, string> = {
  'lx-title': 'At a glance', 'lx-cols-h': 'The best', 'lx-best': 'Where they play', 'lx-style': 'Style', 'lx-even': 'How even', 'lx-goals': 'Goals',
  'lx-table': 'Table', 'lx-clubs': 'Clubs', 'lx-two': 'Two clubs', 'lx-form': 'Season', 'lx-best-h': 'Its best',
  'lx-c-season': 'Matches', 'lx-c-ends': 'Both ends', 'lx-c-team': 'Team', 'lx-c-lean': 'Leans on', 'lx-c-shots': 'Shots', 'lx-c-goals': 'Goals',
};
const idOf = (el: Element) => el.id || el.getAttribute('aria-labelledby') || '';
const partsOf = (page: Element | null) => [...(page?.querySelectorAll('.lx-stack > section') ?? [])].filter((s) => idOf(s) && idOf(s) !== 'lx-limits-h');
const ROOM = 44;

export function Names({ page }: { page: RefObject<HTMLElement> }) {
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  const [at, setAt] = useState('');
  const row = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  /** On its way to one: it is the one named, whatever is passed. */
  const going = useRef<string | null>(null);
  const read = () => {
    const next = partsOf(page.current).map((s) => ({ id: idOf(s), name: SHORT[idOf(s)] ?? (s.querySelector('h2, h3')?.textContent ?? '') }));
    setList((was) => (was.map((x) => x.id).join() === next.map((x) => x.id).join() ? was : next));
  };
  useLayoutEffect(read);
  useEffect(() => {
    let f = 0;
    const look = () => {
      f = 0;
      const top = (row.current?.getBoundingClientRect().bottom ?? 0) + 40;
      const all = partsOf(page.current);
      const now = [...all].reverse().find((s) => s.getBoundingClientRect().top <= top) ?? all[0];
      if (now) setAt(going.current ?? idOf(now));
    };
    const scrolled = () => { f ||= requestAnimationFrame(look); };
    const stack = page.current?.querySelector('.lx-stack');
    const seen = new MutationObserver(read);
    if (stack) seen.observe(stack, { childList: true });
    look();
    window.addEventListener('scroll', scrolled, { passive: true });
    window.addEventListener('resize', scrolled);
    return () => { seen.disconnect(); cancelAnimationFrame(f); window.removeEventListener('scroll', scrolled); window.removeEventListener('resize', scrolled); };
  }, [page, list]);

  // the line under the one that is on, and the row brought along to it
  const [under, setUnder] = useState<readonly [number, number] | null>(null);
  useLayoutEffect(() => {
    const [r, b] = [row.current, row.current?.querySelector<HTMLElement>('[aria-current]')];
    if (!r || !b) return;
    setUnder([b.offsetLeft, b.offsetWidth]);
    const to = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2;
    r.scrollTo({ left: to, behavior: moves() ? 'smooth' : 'auto' });
  }, [at, list]);
  useFollow(under, ([x, w]) => { if (line.current) line.current.style.transform = `translateX(${x}px) scaleX(${w / 100})`; }, 26);

  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const go = (id: string) => {
    stop.current?.();
    const part = partsOf(page.current).find((s) => idOf(s) === id);
    if (!part) return;
    going.current = id;
    setAt(id);
    let [left, still] = [24, 0];
    const to = (smooth: boolean) => part.scrollIntoView({ block: 'start', behavior: smooth && moves() ? 'smooth' : 'instant' });
    const off = () => Math.abs(part.getBoundingClientRect().top - (row.current?.getBoundingClientRect().bottom ?? 0));
    let again = 0;
    // the charts passed on the way are drawn as they come, and push it further down: there once it has stayed put
    const there = () => {
      window.clearTimeout(again);
      if (off() > 24) { still = 0; to(false); } else still += 1;
      if (still < 6 && left-- > 0) again = window.setTimeout(there, 120); else end();
    };
    const end = () => { window.clearTimeout(again); window.removeEventListener('scrollend', there); window.removeEventListener('touchstart', end); window.removeEventListener('wheel', end); going.current = null; stop.current = null; };
    stop.current = end;
    window.addEventListener('scrollend', there);
    window.addEventListener('touchstart', end, { passive: true });
    window.addEventListener('wheel', end, { passive: true });
    again = window.setTimeout(there, 1400);
    to(true);
  };
  if (list.length < 2) return null;
  return (
    <nav className="lx-names" aria-label="On this page" style={{ height: ROOM }}>
      <div ref={row}>
        {list.map((s) => <button key={s.id} type="button" aria-current={s.id === at ? 'true' : undefined} onClick={() => go(s.id)}>{s.name}</button>)}
        <span ref={line} aria-hidden="true" />
      </div>
    </nav>
  );
}
