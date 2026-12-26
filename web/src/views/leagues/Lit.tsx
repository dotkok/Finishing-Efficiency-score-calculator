/**
 * One league down the whole page: whatever is a league's has data-lg, its
 * place in the list, and the page says which one is meant (five.css). The one
 * pointed at steps forward and the others back; the one followed has its name
 * in the accent. Nothing is drawn again for it.
 */
import type { RefObject } from 'react';
import { useEffect } from 'react';
import type { Held } from './held.tsx';

export function Lit({ root, followed, leagues, front }: { root: RefObject<HTMLElement>; followed: Held<string | null>; leagues: readonly string[]; /** Followed before anyone has chosen: the card in front. */ front: string | null }) {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const mouse = window.matchMedia('(hover: hover)');
    let at: string | null = null;
    const say = () => {
      const f = followed.get();
      const on = leagues.indexOf(f && leagues.includes(f) ? f : front ?? '');
      const one = at ?? (on < 0 ? null : String(on));
      if (one === null) delete el.dataset.one; else el.dataset.one = one;
      el.toggleAttribute('data-lit', at !== null);
    };
    const to = (next: string | null) => { if (next !== at) { at = next; say(); } };
    const of = (t: EventTarget | null) => (t as Element | null)?.closest?.('[data-lg]')?.getAttribute('data-lg') ?? null;
    const over = (e: PointerEvent) => { if (mouse.matches && e.pointerType !== 'touch') to(of(e.target)); };
    const out = () => to(null);
    const focus = (e: FocusEvent) => to((e.target as Element).matches(':focus-visible') ? of(e.target) : null);
    el.addEventListener('pointerover', over);
    el.addEventListener('pointerleave', out);
    el.addEventListener('focusin', focus);
    el.addEventListener('focusout', out);
    const off = followed.on(say);
    say();
    return () => {
      off();
      el.removeEventListener('pointerover', over);
      el.removeEventListener('pointerleave', out);
      el.removeEventListener('focusin', focus);
      el.removeEventListener('focusout', out);
      delete el.dataset.one;
      el.removeAttribute('data-lit');
    };
  }, [root, followed, leagues, front]);
  return null;
}
