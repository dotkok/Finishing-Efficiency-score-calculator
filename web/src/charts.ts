/**
 * Draw with the legacy renderers once their bundle has loaded.
 * withCharts(fn) returns a cancel function for a React effect's cleanup: a
 * page that unmounts (or redraws) before the chunk arrives draws nothing stale.
 */
let charts: Promise<unknown> | null = null;

export function loadCharts(): Promise<unknown> {
  charts ??= import('./legacy/index.ts');
  return charts;
}

export function withCharts(draw: () => void): () => void {
  let live = true;
  let raf = 0;
  loadCharts().then(() => {
    if (live) raf = requestAnimationFrame(() => live && draw());
  });
  return () => {
    live = false;
    cancelAnimationFrame(raf);
  };
}
