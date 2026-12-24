import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach } from 'vitest';

const db = env.DB;

beforeEach(async () => {
  await applyD1Migrations(db, env.TEST_MIGRATIONS);
  await db.batch([
    db.prepare('DELETE FROM users'),
    db.prepare('DELETE FROM rate_limits'),
    db.prepare("UPDATE settings SET value = 'log' WHERE key = 'email_mode'"),
  ]);
});
