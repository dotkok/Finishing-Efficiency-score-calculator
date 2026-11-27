import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './': every URL in the build is relative, so the same dist/ works from
// any folder. The portfolio serves it from /artifacts/fes/, as it does EcoCycle.
export default defineConfig({
  base: './',
  plugins: [react()],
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
