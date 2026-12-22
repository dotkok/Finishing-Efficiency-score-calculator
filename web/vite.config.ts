import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { CHOICES, LIST } from './src/ui/cards.ts';

/**
 * Hover styles only for something that hovers. On a phone the last thing
 * touched stays "hovered", which left a grey pill beside the one chosen.
 * A selector that also names another state keeps that part everywhere.
 */
const MOUSE = '(hover: hover) and (pointer: fine)';
const hoverForMice = {
  postcssPlugin: 'hover-for-mice',
  OnceExit(root: any, { AtRule }: any) {
    root.walkRules((rule: any) => {
      if (!rule.selector.includes(':hover') || rule.parent?.params === MOUSE) return;
      const over = rule.selectors.filter((s: string) => s.includes(':hover'));
      const rest = rule.selectors.filter((s: string) => !s.includes(':hover'));
      for (const s of over) {
        const cold = s.replace(/(:is\([^()]*?)(?:,\s*:hover|:hover\s*,\s*)/, '$1');
        if (!cold.includes(':hover')) rest.push(cold);
      }
      const media = new AtRule({ name: 'media', params: MOUSE });
      media.append(rule.clone({ selectors: over }));
      rule.after(media);
      if (rest.length) rule.selectors = rest;
      else rule.remove();
    });
  },
};

/** Which sections bring up a card, written out beside the page for the portfolio's Studio to list (src/ui/cards.ts). */
const cardList = {
  name: 'card-list',
  generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
    this.emitFile({ type: 'asset', fileName: 'cards.json', source: JSON.stringify({ ...LIST, ...CHOICES }, null, 2) });
  },
};

// base './': every URL in the build is relative, so the same dist/ works from
// any folder. The portfolio serves it from /artifacts/fes/, as it does EcoCycle.
export default defineConfig({
  base: './',
  plugins: [react(), cardList],
  css: { postcss: { plugins: [hoverForMice] } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    // web/public/data is copied as-is; the shot files are fetched on demand
    chunkSizeWarningLimit: 600,
  },
  server: { port: 5178, strictPort: true },
  preview: { port: 5178, strictPort: true },
});
