import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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

// base './': every URL in the build is relative, so the same dist/ works from
// any folder. The portfolio serves it from /artifacts/fes/, as it does EcoCycle.
export default defineConfig({
  base: './',
  plugins: [react()],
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
