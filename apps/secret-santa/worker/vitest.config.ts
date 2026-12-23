import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
          SHARED_PASSWORD: 'test-password',
          APP_SECRET: 'test-secret',
          ADMIN_EMAIL: 'admin@example.com',
          GMAIL_USER: 'sender@example.com',
          GMAIL_APP_PASSWORD: 'test-app-password',
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
}));
