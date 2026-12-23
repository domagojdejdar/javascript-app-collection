import { readFileSync } from 'fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { resolve } from 'path';

/**
 * Puts the sign-in screens into the page. The list pages stay hidden until
 * they can save through the backend.
 */
const fullVersionPage = (): Plugin => ({
  name: 'full-version-page',
  generateBundle() {
    // Cloudflare adds these to every static file
    this.emitFile({
      type: 'asset',
      fileName: '_headers',
      source: [
        '/*',
        '  X-Frame-Options: DENY',
        '  X-Content-Type-Options: nosniff',
        '  Referrer-Policy: no-referrer',
        '  X-Robots-Tag: noindex, nofollow',
        '',
      ].join('\n'),
    });
  },
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html.replace(
        '<div id="app"',
        () =>
          `${readFileSync(resolve(__dirname, 'src/full/access.html'), 'utf8')}\n    <div id="app" hidden`
      ),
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
    plugins: isFull ? [fullVersionPage()] : [],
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
