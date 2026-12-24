import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  build: {
    lib: {
      entry: fileURLToPath(new URL('./pages-demo.ts', import.meta.url)),
      name: 'ClockBesideDemo',
      formats: ['iife'],
      fileName: () => 'clockbeside.js',
    },
    outDir: fileURLToPath(new URL('../docs', import.meta.url)),
    emptyOutDir: false,
    minify: true,
  },
});
