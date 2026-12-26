/**
 * The page's own three colours as numbers, for a picture that is drawn rather
 * than styled. Read from --sp-back, --sp-ink and --sp-accent where the picture
 * is, and again whenever the page changes them.
 */
import type { RefObject } from 'react';
import { useLayoutEffect, useRef } from 'react';
import type { Inks, RGB } from '../core/piles.ts';

let probe: CanvasRenderingContext2D | null = null;
/** Any colour CSS can say, mixtures too, as the three numbers it comes to. */
function plain(colour: string): RGB {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  probe.fillStyle = '#000';
  probe.fillStyle = colour;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

/** Tells when the page may look different: a theme on <html>, or a style of its own (the portfolio's demo look). */
export function onLook(tell: () => void): () => void {
  const seen = new MutationObserver(tell);
  seen.observe(document.documentElement, { attributes: true });
  seen.observe(document.head, { childList: true, characterData: true, subtree: true });
  return () => seen.disconnect();
}

/** `changed` is called with the new ones; the first are there before anything else is drawn. */
export function useInks(el: RefObject<Element | null>, changed: (i: Inks) => void): RefObject<Inks | null> {
  const inks = useRef<Inks | null>(null);
  const tell = useRef(changed);
  tell.current = changed;
  useLayoutEffect(() => {
    const dip = () => {
      const css = getComputedStyle(el.current!);
      const is = (name: string) => plain(css.getPropertyValue(name).trim());
      const next: Inks = { paper: is('--sp-back'), ink: is('--sp-ink'), accent: is('--sp-accent') };
      if (JSON.stringify(next) === JSON.stringify(inks.current)) return;
      inks.current = next;
      tell.current(next);
    };
    dip();
    return onLook(dip);
  }, [el]);
  return inks;
}
