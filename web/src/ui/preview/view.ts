import type { Box } from '../../spatial/core/place.ts';

/** The card that is up for somebody, on the shelf or beside the pointer, and the parts of it that travel to their page (spatial/core/carry.ts). */
export function cardOf(key: string) {
  const k = CSS.escape(key);
  const card = document.querySelector<HTMLElement>(`.shelf [data-who="${k}"]`) ?? document.querySelector<HTMLElement>(`.sp-pop [data-who="${k}"]`);
  return card && { card, face: card.querySelector('.bust'), name: card.querySelector('.pc-name'), score: card.querySelector('.pc-score b') };
}

/** The window under whatever is stuck to its top, and over the tabs at its foot. */
export function view(): Box {
  const top = Math.max(0, document.querySelector('.filters')?.getBoundingClientRect().bottom ?? 0);
  const h = window.innerHeight - (document.querySelector<HTMLElement>('.tabbar')?.offsetHeight ?? 0);
  return { x: 0, y: top < h / 2 ? top : 0, w: document.documentElement.clientWidth, h: h - (top < h / 2 ? top : 0) };
}
