import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve } from 'path';
import { buildPage } from './page-parts';
import { routePagesPlugin } from './route-pages';
import de from './src/i18n/de';
import en from './src/i18n/en';
import hr from './src/i18n/hr';

const titles = {
  en: en.home.title,
  de: de.home.title,
  hr: hr.home.title,
};

/**
 * Builds the page of the chosen version, and the headers Cloudflare adds to
 * every static file of the full one
 */
const versionPage = (isFull: boolean): Plugin => ({
  name: 'version-page',
  generateBundle() {
    if (!isFull) return;
    this.emitFile({
      type: 'asset',
      fileName: '_headers',
      source: [
        '/*',
        '  X-Frame-Options: DENY',
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: no-referrer',
        '  X-Robots-Tag: noindex, nofollow',
        // Their names change with their content
        '/assets/*',
        '  Cache-Control: public, max-age=31536000, immutable',
        '',
      ].join('\n'),
    });
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => buildPage(html, isFull),
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const isFull = process.env.VITE_TARGET === 'full';

  return {
    base:
      mode === 'production' && !isFull
        ? '/javascript-app-collection/secret-santa/'
        : '/',
    plugins: [versionPage(isFull), routePagesPlugin(titles)],
    define: {
      'import.meta.env.VITE_TARGET': JSON.stringify(isFull ? 'full' : 'free'),
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, './src'),
        '@/components': resolve(__dirname, './src/components'),
        '@/stores': resolve(__dirname, './src/stores'),
        '@/utils': resolve(__dirname, './src/utils'),
        '@/types': resolve(__dirname, './src/types'),
      },
    },
    server: {
      port: 3000,
      proxy: isFull ? { '/api': 'http://127.0.0.1:8787' } : undefined,
      // The full version can show real data, so only this computer may open it
      host: isFull ? '127.0.0.1' : true,
      hmr: env.ALLOWED_HOSTS?.split(',')[1]
        ? { host: env.ALLOWED_HOSTS.split(',')[1] }
        : true,
    },
    build: {
      outDir: isFull ? 'dist-full' : 'dist',
      sourcemap: true,
      minify: 'esbuild',
      target: 'esnext',
    },
    test: {
      globals: true,
      environment: 'happy-dom',
      setupFiles: [],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'json', 'html'],
        exclude: [
          'node_modules/',
          'tests/',
          '**/*.config.{js,ts}',
          '**/types/**',
        ],
      },
    },
  };
});
