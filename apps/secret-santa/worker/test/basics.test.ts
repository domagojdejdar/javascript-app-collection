import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import worker from '../src/index';

const call = (path: string, init?: RequestInit) =>
  worker.fetch(
    new Request(`https://app.test${path}`, init) as Parameters<
      typeof worker.fetch
    >[0],
    env
  );

describe('worker basics', () => {
  it('creates every table, with emails logged by default', async () => {
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table'"
    ).all<{ name: string }>();
    expect(results.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        'users',
        'login_codes',
        'sessions',
        'rate_limits',
        'settings',
      ])
    );
    expect(
      await env.DB.prepare(
        "SELECT value FROM settings WHERE key = 'email_mode'"
      ).first('value')
    ).toBe('log');
  });

  it('removes codes and sessions together with their user', async () => {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users VALUES ('u', 'a@example.com', 0, 1)"),
      env.DB.prepare("INSERT INTO sessions VALUES ('t', 'u', 'c', 1)"),
      env.DB.prepare("DELETE FROM users WHERE id = 'u'"),
    ]);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first('n')
    ).toBe(0);
  });

  it('refuses unknown calls without the password and is never cached', async () => {
    const response = await call('/api/unknown');
    expect(response.status).toBe(401);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: 'password_required' });
  });
});
