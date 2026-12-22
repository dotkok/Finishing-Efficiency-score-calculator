/** Which drawing Around them is in, and when it changes by itself (Near.tsx). */
import { useEffect, useRef, useState } from 'react';
import { moves } from '../spatial/core/calm.ts';
import { misprint } from '../spatial/core/misprint.ts';
import { look } from './cards.ts';

export type Drawing = 'star' | 'orbit' | 'branches' | 'hill' | 'hillorbit';
export const TURNS: readonly Drawing[] = ['star', 'orbit', 'branches'];
/** How long after it comes into view, and from then on (ms). The site's own colours turn at about this pace. */
const FIRST = 12000;
const EVERY = 24000;
/** What it opened with is always let finish, and looked at. */
const LEAST = 6000;
/** After a finger: long enough to read what it brought up. */
const TOUCHED = 9000;

/** What a visitor picked, for as long as the page is open. */
let pick: Drawing | null = null;
/** Where the turning had got to: the next player's page goes on from there. */
let at: Drawing = 'star';

/**
 * Star, Orbit, Branches and round again, each change under the site's glitch.
 * Grace could not choose between them (2026-12-22). It never changes under
 * somebody: not while the section is pointed at, was touched a moment ago or
 * has the keyboard, not out of sight, and not with motion turned down. Where
 * the page's colours are turning too, the two go together.
 */
export function useDrawing(box: React.RefObject<HTMLElement>, /** The drawing is on the page, and not the list by score. */ up: boolean) {
  const own = look('near-look');
  const turning = own === 'glitch';
  const [now, setNow] = useState<Drawing>(turning ? pick ?? at : own === 'list' ? 'star' : own);
  const [free, setFree] = useState(turning && !pick);
  /** One has been seen already: the next is simply there, with no entrance. */
  const settled = useRef(false);
  const to = useRef((_: Drawing) => {});
  to.current = (next) => {
    const el = box.current?.querySelector<HTMLElement>('.near-hill');
    const ink = getComputedStyle(document.documentElement);
    const put = () => { settled.current = true; at = next; setNow(next); };
    if (el) misprint(el, [ink.getPropertyValue('--gold').trim(), ink.getPropertyValue('--gold-2').trim()], put);
    else put();
  };
  useEffect(() => {
    const el = box.current;
    if (!free || !up || !el) return;
    let [timer, seen, came, touched, turned] = [0, false, 0, -Infinity, -Infinity];
    const mouse = window.matchMedia('(hover: hover)').matches;
    const busy = () => document.hidden || !seen || performance.now() - came < LEAST || !moves() || (mouse && el.matches(':hover')) || !!el.querySelector(':focus-visible') || performance.now() - touched < TOUCHED;
    const turn = () => {
      turned = performance.now();
      to.current(TURNS[(TURNS.indexOf(at) + 1) % TURNS.length]);
      wait(EVERY);
    };
    const wait = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => (busy() ? wait(2500) : turn()), ms); };
    const io = new IntersectionObserver((es) => {
      const v = es[es.length - 1].isIntersecting;
      if (v && !seen) came = performance.now();
      if (v && !seen) wait(turned > 0 ? EVERY / 2 : FIRST);
      seen = v;
    }, { threshold: 0.35 });
    io.observe(el);
    // the portfolio's own script turns the page's colours by rewriting this (public/demo-look/look.js, in the site)
    const colours = document.querySelector('style[data-demo-look="accent"]');
    const mo = new MutationObserver(() => { if (!busy() && performance.now() - turned > EVERY / 3) turn(); });
    if (colours) mo.observe(colours, { childList: true, characterData: true, subtree: true });
    const finger = (e: PointerEvent) => { if (e.pointerType === 'touch') touched = performance.now(); };
    el.addEventListener('pointerdown', finger, { passive: true });
    return () => { clearTimeout(timer); io.disconnect(); mo.disconnect(); el.removeEventListener('pointerdown', finger); };
  }, [free, up, box]);
  return {
    now, settled: settled.current,
    /** The visitor may choose, and then it stays. */
    choose: turning ? (d: Drawing) => { pick = d; setFree(false); if (d !== now) to.current(d); } : null,
  };
}
