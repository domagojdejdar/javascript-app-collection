import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { call, cookieFrom, passGate } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const tryPassword = (password: unknown, options = {}) =>
  call('/api/gate', { method: 'POST', body: { password }, ...options });
const isInside = async (cookie: string, env: Partial<Env> = {}) =>
  (
    (await (await call('/api/status', { cookies: [cookie], env })).json()) as {
      gate: boolean;
    }
  ).gate;

describe('shared password', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets the right password in for 30 days', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const response = await tryPassword('test-password');
    expect(response.status).toBe(204);
    const cookie = cookieFrom(response);
    expect(await isInside(cookie)).toBe(true);
    vi.setSystemTime(Date.now() + 30 * DAY - 60_000);
    expect(await isInside(cookie)).toBe(true);
    vi.setSystemTime(Date.now() + 120_000);
    expect(await isInside(cookie)).toBe(false);
  });

  it.each(['wrong', '', 'test-password ', null, 5, ['test-password']])(
    'refuses %j',
    async (password) => {
      const response = await tryPassword(password);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'wrong_password' });
      expect(response.headers.get('Set-Cookie')).toBeNull();
    }
  );

  it('ends every cookie when the password or the app secret changes', async () => {
    const cookie = await passGate();
    expect(await isInside(cookie, { SHARED_PASSWORD: 'new' })).toBe(false);
    expect(await isInside(cookie, { APP_SECRET: 'new' })).toBe(false);
  });

  it('removes both cookies when they are no longer wanted', async () => {
    const gate = await passGate();
    const leave = (cookies: string[], options = {}) =>
      call('/api/gate', { method: 'DELETE', cookies, ...options });
    const response = await leave([gate]);
    expect(response.status).toBe(204);
    const removed = response.headers.getSetCookie();
    expect(removed).toHaveLength(2);
    for (const name of ['__Host-gate', '__Host-session']) {
      const cookie = removed.find((text) => text.startsWith(`${name}=;`));
      expect(cookie, name).toContain('Max-Age=0');
    }
    // Also cookies from before the shared password was changed
    const old = await leave(['__Host-gate=1.old', '__Host-session=old'], {
      // Without the password, nothing reaches the database
      env: { DB: undefined },
    });
    expect(old.status).toBe(204);
    expect(old.headers.getSetCookie()).toHaveLength(2);
    const foreign = { headers: { Origin: 'https://other.test' } };
    expect((await leave([gate], foreign)).status).toBe(403);
  });

  it('refuses changed cookies', async () => {
    const cookie = await passGate();
    const [name, value] = cookie.split('=');
    const [expiry, signature] = value.split('.');
    for (const forged of [
      `${Number(expiry) + 1}.${signature}`,
      `${expiry}.${signature.slice(0, -2)}xx`,
      expiry,
      '.',
      '',
      `Infinity.${signature}`,
    ]) {
      expect(await isInside(`${name}=${forged}`)).toBe(false);
    }
  });

  it('stops guessing before comparing the password', async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const response = await tryPassword('test-password', {
      env: { PASSWORD_LIMITER: { limit } as unknown as RateLimit },
    });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'too_many_attempts' });
    expect(limit).toHaveBeenCalledWith({ key: '192.0.2.1' });
  });

  it.each(['SHARED_PASSWORD', 'APP_SECRET'] as const)(
    'refuses everything while %s is missing',
    async (name) => {
      const cookie = await passGate();
      for (const value of [undefined, '', '  ']) {
        const env = { [name]: value } as Partial<Env>;
        for (const path of ['/api/status', '/api/users', '/api/x']) {
          const response = await call(path, { cookies: [cookie], env });
          expect(response.status).toBe(500);
          expect(await response.json()).toEqual({ error: 'not_configured' });
        }
        expect((await tryPassword(value ?? '', { env })).status).toBe(500);
      }
    }
  );

  it.each([
    ['ADMIN_EMAIL', ''],
    ['ADMIN_EMAIL', 'not-an-address'],
    ['GMAIL_USER', undefined],
    ['GMAIL_APP_PASSWORD', ' '],
  ])('says so if %s is %j when deployed', async (name, value) => {
    const env = { ENVIRONMENT: 'deployed', [name]: value } as Partial<Env>;
    const response = await call('/api/status', { env });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'not_configured' });
    const local = { ...env, ENVIRONMENT: 'local' } as Partial<Env>;
    expect((await call('/api/status', { env: local })).status).toBe(200);
  });

  it('does not touch the database without the password', async () => {
    const DB = new Proxy({} as D1Database, {
      get() {
        throw new Error('database used');
      },
    });
    expect((await tryPassword('wrong', { env: { DB } })).status).toBe(401);
    expect((await call('/api/status', { env: { DB } })).status).toBe(200);
    for (const path of ['/api/login', '/api/login/code', '/api/users']) {
      const response = await call(path, {
        method: 'POST',
        body: {},
        env: { DB },
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'password_required' });
    }
  });

  it('protects the cookie, and drops Secure only on local plain http', async () => {
    const secure = (await tryPassword('test-password')).headers.get(
      'Set-Cookie'
    );
    expect(secure).toMatch(
      /^__Host-gate=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000; Secure$/
    );
    const local = await tryPassword('test-password', {
      origin: 'http://localhost:8787',
    });
    expect(local.headers.get('Set-Cookie')).toMatch(
      /^gate=[^;]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000$/
    );
  });

  it('refuses changes coming from another site', async () => {
    for (const Origin of ['https://evil.test', 'null', '']) {
      const response = await tryPassword('test-password', {
        headers: { Origin },
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'bad_origin' });
    }
    const local = { headers: { Origin: 'http://localhost:3000' } };
    expect((await tryPassword('test-password', local)).status).toBe(204);
    expect(
      (
        await tryPassword('test-password', {
          ...local,
          env: { ENVIRONMENT: 'deployed' },
        })
      ).status
    ).toBe(403);
  });

  it('refuses unencrypted connections when deployed', async () => {
    const plain = {
      origin: 'http://app.test',
      env: { ENVIRONMENT: 'deployed' as const },
    };
    for (const response of [
      await call('/api/status', plain),
      await tryPassword('test-password', plain),
    ]) {
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'https_required' });
      expect(response.headers.get('Set-Cookie')).toBeNull();
    }
  });

  it('refuses bodies that are not small JSON objects', async () => {
    const send = (body: string, type = 'application/json') =>
      call('/api/gate', {
        method: 'POST',
        headers: { 'Content-Type': type },
        raw: body,
      });
    for (const response of [
      await send('{"password":'),
      await send('null'),
      await send('"test-password"'),
      await send('{"password":"test-password"}', 'text/plain'),
      await send(JSON.stringify({ password: 'x'.repeat(11_000) })),
    ]) {
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'bad_request' });
    }
  });

  it('tells a stranger nothing but that a password is needed', async () => {
    expect(await (await call('/api/status')).json()).toEqual({
      gate: false,
      user: null,
      csrf: null,
      emailMode: null,
      rescue: false,
    });
  });
});
