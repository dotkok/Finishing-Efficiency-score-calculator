import type { Box } from '../../spatial/core/place.ts';

/** The window under whatever is stuck to its top, and over the tabs at its foot. */
export function view(): Box {
  const top = Math.max(0, document.querySelector('.filters')?.getBoundingClientRect().bottom ?? 0);
  const h = window.innerHeight - (document.querySelector<HTMLElement>('.tabbar')?.offsetHeight ?? 0);
  return { x: 0, y: top < h / 2 ? top : 0, w: document.documentElement.clientWidth, h: h - (top < h / 2 ? top : 0) };
}
