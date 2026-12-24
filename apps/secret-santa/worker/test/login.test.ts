import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/env';
import { deliverWith } from '../src/mail/deliver';
import type { Mail, MailResult } from '../src/mail/message';
import { call, cookieFrom, passGate, type CallOptions } from './helpers';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const deployed: Partial<Env> = { ENVIRONMENT: 'deployed' };

let gate: string;
let sent: Mail[];
let mailResult: MailResult;

const addUser = (email: string) =>
  env.DB.prepare('INSERT INTO users VALUES (?, ?, 0, 1)')
    .bind(crypto.randomUUID(), email)
    .run();
const askCode = (email: unknown, options: CallOptions = {}) =>
  call('/api/login/code', {
    method: 'POST',
    body: { email, language: 'en' },
    cookies: [gate],
    env: deployed,
    ...options,
  });
const signIn = (email: unknown, code: unknown) =>
  call('/api/login', {
    method: 'POST',
    body: { email, code },
    cookies: [gate],
    env: deployed,
  });
const lastCode = () => sent.at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? '';
const status = async (cookies: string[]) =>
  (await (await call('/api/status', { cookies, env: deployed })).json()) as {
    user: { email: string; isAdmin: boolean } | null;
    csrf: string | null;
    emailMode: string | null;
  };
const wrongFor = (code: string) => (code === '000000' ? '000001' : '000000');
const count = (table: string) =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>('n');

describe('signing in', () => {
  beforeEach(async () => {
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2026-12-23T10:00:00Z'),
    });
    sent = [];
    mailResult = { status: 'sent' };
    deliverWith(async (_env, mails, options) => {
      expect(options).toEqual({ ignoreCap: true });
      sent.push(...mails);
      return mails.map(() => mailResult);
    });
    gate = await passGate({ env: deployed });
    await addUser('ana@example.com');
  });

  afterEach(() => {
    deliverWith(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('signs a verified user in for 7 days', async () => {
    expect((await askCode('  Ana@Example.com ')).status).toBe(204);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ana@example.com');
    const response = await signIn(' ANA@example.com', lastCode());
    expect(response.status).toBe(200);
    const answer = (await response.json()) as { csrf: string };
    expect(answer).toMatchObject({
      user: { email: 'ana@example.com', isAdmin: false },
    });
    expect(response.headers.get('Set-Cookie')).toMatch(
      /^__Host-session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=604800; Secure$/
    );

    const cookies = [gate, cookieFrom(response)];
    expect(await status(cookies)).toMatchObject({
      user: { email: 'ana@example.com' },
      csrf: answer.csrf,
      emailMode: 'log',
    });
    expect(await status([cookies[1]])).toMatchObject({
      user: null,
      csrf: null,
    });
    vi.setSystemTime(Date.now() + 7 * DAY + 1);
    expect(await status(cookies)).toMatchObject({ user: null });
  });

  it('stores only hashes', async () => {
    await askCode('ana@example.com');
    const code = lastCode();
    const token = cookieFrom(await signIn('ana@example.com', code)).split(
      '='
    )[1];
    const rows = JSON.stringify([
      (await env.DB.prepare('SELECT * FROM login_codes').all()).results,
      (await env.DB.prepare('SELECT * FROM sessions').all()).results,
    ]);
    expect(token).toHaveLength(43);
    expect(rows).not.toContain(token);
    expect(rows).not.toContain(`"${code}"`);
  });

  it('answers the same for strangers, without sending anything', async () => {
    const response = await askCode('stranger@example.com');
    expect(response.status).toBe(204);
    expect(sent).toHaveLength(0);
    const refused = await signIn('stranger@example.com', '123456');
    expect(refused.status).toBe(401);
    expect(await refused.json()).toEqual({ error: 'wrong_code' });
  });

  it.each([
    undefined,
    null,
    5,
    '',
    'not-an-address',
    `${'a'.repeat(250)}@b.co`,
  ])('refuses %j as an email address', async (email) => {
    expect((await askCode(email)).status).toBe(400);
  });

  it('creates the first admin from the settings', async () => {
    await askCode('ADMIN@example.com');
    const response = await signIn('admin@example.com', lastCode());
    expect(await response.json()).toMatchObject({
      user: { email: 'admin@example.com', isAdmin: true },
    });
  });

  it('accepts a code for 10 minutes only', async () => {
    await askCode('ana@example.com');
    vi.setSystemTime(Date.now() + 10 * MINUTE + 1);
    expect((await signIn('ana@example.com', lastCode())).status).toBe(401);
  });

  it('accepts a code once, even for two browsers at the same moment', async () => {
    await askCode('ana@example.com');
    const code = lastCode();
    const answers = await Promise.all(
      [1, 2, 3].map(() => signIn('ana@example.com', code))
    );
    expect(answers.map((r) => r.status).sort()).toEqual([200, 401, 401]);
    expect(await count('sessions')).toBe(1);
  });

  it('allows five attempts', async () => {
    await askCode('ana@example.com');
    const code = lastCode();
    for (let i = 0; i < 4; i++) {
      expect((await signIn('ana@example.com', wrongFor(code))).status).toBe(
        401
      );
    }
    expect((await signIn('ana@example.com', code)).status).toBe(200);

    await askCode('ana@example.com');
    const second = lastCode();
    for (let i = 0; i < 5; i++) {
      await signIn('ana@example.com', wrongFor(second));
    }
    expect((await signIn('ana@example.com', second)).status).toBe(401);
  });

  it('cancels the older code when a new one is sent', async () => {
    await askCode('ana@example.com');
    const first = lastCode();
    await askCode('ana@example.com');
    if (first !== lastCode()) {
      expect((await signIn('ana@example.com', first)).status).toBe(401);
    }
    expect((await signIn('ana@example.com', lastCode())).status).toBe(200);
  });

  it("does not accept someone else's code", async () => {
    await addUser('ivan@example.com');
    await askCode('ana@example.com');
    const code = lastCode();
    await askCode('ivan@example.com');
    if (code !== lastCode()) {
      expect((await signIn('ivan@example.com', code)).status).toBe(401);
    }
  });

  it('sends 3 codes per address in 15 minutes', async () => {
    for (let i = 0; i < 4; i++) {
      expect((await askCode('ana@example.com')).status).toBe(204);
    }
    expect(sent).toHaveLength(3);
    vi.setSystemTime(Date.now() + 15 * MINUTE);
    await askCode('ana@example.com');
    expect(sent).toHaveLength(4);
  });

  it('allows 10 requests per connection in an hour', async () => {
    for (let i = 0; i < 10; i++) {
      expect((await askCode(`person${i}@example.com`)).status).toBe(204);
    }
    const refused = await askCode('ana@example.com');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'too_many_attempts' });
    const elsewhere = { headers: { 'CF-Connecting-IP': '192.0.2.9' } };
    expect((await askCode('ana@example.com', elsewhere)).status).toBe(204);
    vi.setSystemTime(Date.now() + 60 * MINUTE);
    expect((await askCode('ana@example.com')).status).toBe(204);
  });

  it('sends 50 codes a day, counting only real ones', async () => {
    const ask = (i: number, email: string) =>
      askCode(email, { headers: { 'CF-Connecting-IP': `198.51.100.${i}` } });
    for (let i = 0; i < 60; i++) await ask(i, `stranger${i}@example.com`);
    for (let i = 0; i < 51; i++) {
      await addUser(`user${i}@example.com`);
      await ask(100 + i, `user${i}@example.com`);
    }
    expect(sent).toHaveLength(50);
    vi.setSystemTime(new Date('2026-12-24T00:00:01Z'));
    await ask(200, 'ana@example.com');
    expect(sent).toHaveLength(51);
  });

  it('logs a failed email without the address or the code', async () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    mailResult = { status: 'unavailable', reason: 'AUTH 535 5.7.8' };
    await askCode('ana@example.com');
    const output = JSON.stringify([error.mock.calls, log.mock.calls]);
    expect(output).toContain('AUTH 535 5.7.8');
    expect(output).not.toContain('ana@example.com');
    expect(output).not.toContain(lastCode());
  });

  it('prints the code instead of sending it in local development', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    gate = await passGate();
    await askCode('ana@example.com', { env: { ENVIRONMENT: 'local' } });
    expect(sent).toHaveLength(0);
    expect(String(log.mock.calls[0])).toMatch(/\b\d{6}\b/);
  });

  it.each([
    ['en', 'Your sign-in code'],
    ['de', 'Ihr Anmeldecode'],
    ['hr', 'Vaš kod za prijavu'],
    ['xx', 'Your sign-in code'],
  ])(
    'writes the email in the chosen language (%s)',
    async (language, subject) => {
      await askCode('ana@example.com', {
        body: { email: 'ana@example.com', language },
      });
      expect(sent[0].subject).toBe(`Secret Santa: ${subject}`);
      expect(sent[0].html).toContain(lastCode());
    }
  );

  it('signs out', async () => {
    await askCode('ana@example.com');
    const response = await signIn('ana@example.com', lastCode());
    const cookies = [gate, cookieFrom(response)];
    const { csrf } = (await response.json()) as { csrf: string };
    const signOut = (headers = {}) =>
      call('/api/logout', { method: 'POST', cookies, headers, env: deployed });

    for (const headers of [{}, { 'X-CSRF-Token': 'wrong' }]) {
      const refused = await signOut(headers);
      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ error: 'bad_csrf' });
    }
    const done = await signOut({ 'X-CSRF-Token': csrf });
    expect(done.status).toBe(204);
    expect(done.headers.get('Set-Cookie')).toContain('Max-Age=0');
    expect(await status(cookies)).toMatchObject({ user: null });
    expect((await signOut({ 'X-CSRF-Token': csrf })).status).toBe(401);
  });

  it('removes what has expired', async () => {
    await askCode('ana@example.com');
    await signIn('ana@example.com', lastCode());
    vi.setSystemTime(Date.now() + 8 * DAY);
    await askCode('ana@example.com');
    await signIn('ana@example.com', lastCode());
    expect(await count('sessions')).toBe(1);
    expect(await count('login_codes')).toBeLessThanOrEqual(1);
    // One row for each of the four limits, none from the first sign-in
    expect(await count('rate_limits')).toBe(4);
  });

  it('allows 30 sign-in attempts per connection in an hour', async () => {
    for (let i = 0; i < 30; i++) {
      expect((await signIn(`person${i}@example.com`, '123456')).status).toBe(
        401
      );
    }
    expect((await signIn('ana@example.com', '123456')).status).toBe(429);
  });

  it('does the same database work for strangers and users', async () => {
    const queries = async (email: string) => {
      const prepare = vi.spyOn(env.DB, 'prepare');
      await signIn(email, '123456');
      const sql = prepare.mock.calls.map(([query]) => query);
      prepare.mockRestore();
      return sql;
    };
    await askCode('ana@example.com');
    const forUser = await queries('ana@example.com');
    expect(forUser.length).toBeGreaterThan(2);
    expect(await queries('stranger@example.com')).toEqual(forUser);
  });

  it('is not held back by the email limits on the own computer', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    gate = await passGate();
    for (let i = 0; i < 5; i++) await askCode('ana@example.com', { env: {} });
    expect(log).toHaveBeenCalledTimes(5);
  });
});
