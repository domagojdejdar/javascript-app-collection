import { resolve } from 'path';
import { defineConfig } from 'vite';
import { routePagesPlugin } from './route-pages';

/** The page behind "See your match". It is deployed on its own. */
export default defineConfig({
  root: resolve(__dirname, 'match'),
  plugins: [
    routePagesPlugin({
      en: 'Secret Santa',
      de: 'Secret Santa',
      hr: 'Secret Santa',
    }),
  ],
  // Without the app's Tailwind settings
  css: { postcss: { plugins: [] } },
  build: {
    outDir: resolve(__dirname, 'dist-match'),
    emptyOutDir: true,
    // Links are often opened in older browsers inside mail apps
    target: 'es2018',
    assetsInlineLimit: 0,
  },
  server: { host: '127.0.0.1', port: 8788, strictPort: true },
  preview: { host: '127.0.0.1', port: 8788, strictPort: true },
});
