import { createExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { restDatabase } from '../src/d1-rest';
import { sendNext } from '../src/emails';
import { handleLists } from '../src/lists';
import { deliverWith } from '../src/mail/deliver';
import { call, cookieFrom } from './helpers';

interface Query {
  sql: string;
  params?: unknown[];
}
const URL_WITH_KEY = 'http://127.0.0.1:9999/secret-path';

/** Answers like Cloudflare's database API, using the local database */
const fakeApi = async (url: RequestInfo | URL, init?: RequestInit) => {
  expect(String(url)).toBe(URL_WITH_KEY);
  const body = JSON.parse(String(init?.body)) as Query & { batch?: Query[] };
  try {
    const result = await env.DB.batch(
      (body.batch ?? [body]).map(({ sql, params }) =>
        env.DB.prepare(sql).bind(...(params ?? []))
      )
    );
    return Response.json({ success: true, errors: [], result });
  } catch {
    const errors = [{ message: 'private@example.com' }];
    return Response.json({ success: false, errors }, { status: 400 });
  }
};

describe('database through the API, for rescue mode', () => {
  const db = restDatabase(URL_WITH_KEY);

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(fakeApi));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('answers like the normal database', async () => {
    const insert = db.prepare('INSERT INTO users VALUES (?, ?, ?, ?)');
    await insert.bind('a', 'ana@example.com', 0, 1).run();
    await insert.bind('b', 'ivan@example.com', 1, 2).run();
    const all = db.prepare('SELECT id, is_admin FROM users ORDER BY id');
    expect((await all.all()).results).toEqual([
      { id: 'a', is_admin: 0 },
      { id: 'b', is_admin: 1 },
    ]);
    expect(await all.first()).toEqual({ id: 'a', is_admin: 0 });
    expect(await all.first('is_admin')).toBe(0);
    const none = db.prepare("SELECT * FROM users WHERE id = 'x'");
    expect(await none.first()).toBeNull();
    expect(await none.first('id')).toBeNull();
  });

  it('runs a batch as one request', async () => {
    const results = await db.batch([
      db.prepare('INSERT INTO users VALUES (?, ?, 0, 1)').bind('a', 'a@b.co'),
      db.prepare('SELECT id FROM users'),
    ]);
    expect(results[1].results).toEqual([{ id: 'a' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('fails without repeating private data', async () => {
    const wrong = db.prepare('SELECT nothing').all();
    await expect(wrong).rejects.toThrow('Database request failed: 400');
    vi.mocked(fetch).mockRejectedValue(new Error('refused'));
    await expect(db.prepare('SELECT 1').first()).rejects.toThrow();
  });

  it('keeps limits even if the API turns numbers into text', async () => {
    const DB = restDatabase(URL_WITH_KEY);
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      const { batch, ...single } = JSON.parse(String(init.body));
      const asText = (query: Query) => ({
        ...query,
        params: query.params?.map((p) => (p === null ? p : String(p))),
      });
      const body = batch ? { batch: batch.map(asText) } : asText(single);
      return fakeApi(url, { ...init, body: JSON.stringify(body) });
    });
    const user = { id: 'u', email: 'u@b.co', isAdmin: false };
    await DB.prepare('INSERT INTO users VALUES (?, ?, 0, 1)')
      .bind(user.id, user.email)
      .run();
    await env.DB.prepare(
      `INSERT INTO lists (id, user_id, name, name_key, created_at, updated_at)
       SELECT value, 'u', value, value, 1, 1 FROM json_each(?)`
    )
      .bind(JSON.stringify([...Array(50).keys()].map((i) => `list ${i}`)))
      .run();
    const request = new Request('https://app.test/api/lists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'One more' }),
    });
    const session = { user, csrf: '' };
    const answer = await handleLists(
      request,
      { ...env, DB },
      session,
      createExecutionContext()
    );
    expect(await answer?.json()).toMatchObject({ key: 'lists.tooMany' });
  });

  it('can email a draw', async () => {
    const DB = restDatabase(URL_WITH_KEY);
    await env.DB.batch(
      [
        "INSERT INTO users VALUES ('u', 'u@b.co', 0, 1)",
        `INSERT INTO lists (id, user_id, name, name_key, created_at, updated_at)
         VALUES ('l', 'u', 'Office', 'office', 1, 1)`,
        "INSERT INTO draws VALUES ('d', 'l', 'Office', 1, 'en', '[]', 1)",
        `INSERT INTO assignments VALUES
         ('a', 'd', 0, 'p', 'Ana', 'ana@b.co', 'q', NULL),
         ('b', 'd', 1, 'q', 'Ivan', 'ivan@b.co', 'p', NULL)`,
        "INSERT INTO sends VALUES ('d', 'live', 'u@b.co', 1)",
        `INSERT INTO deliveries (assignment_id, draw_id, status)
         VALUES ('a', 'd', 'pending'), ('b', 'd', 'pending')`,
      ].map((sql) => env.DB.prepare(sql))
    );
    deliverWith(async (_env, mails) => mails.map(() => ({ status: 'sent' })));
    vi.mocked(fetch).mockClear();
    const answer = await sendNext({ ...env, DB }, 'l', 'd');
    deliverWith(null);
    expect(await answer.json()).toEqual({ counts: { sent: 2 }, stopped: null });
    expect(vi.mocked(fetch).mock.calls.length).toBeLessThan(12);
  });

  it('is used for signing in, but never by the deployed app', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const DB = new Proxy({} as D1Database, {
      get() {
        throw new Error('normal database used');
      },
    });
    const rescue = { DB, DB_PROXY_URL: URL_WITH_KEY, RESCUE: 'yes' };
    const post = (path: string, body: unknown, cookies: string[] = []) =>
      call(path, { method: 'POST', body, cookies, env: rescue });
    const gate = cookieFrom(
      await post('/api/gate', { password: 'test-password' })
    );
    const email = 'admin@example.com';
    await post('/api/login/code', { email, language: 'en' }, [gate]);
    const code = String(log.mock.calls[0]).match(/\d{6}/)?.[0];
    const signedIn = await post('/api/login', { email, code }, [gate]);
    expect(signedIn.status).toBe(200);

    vi.mocked(fetch).mockClear();
    await call('/api/users', {
      cookies: [gate, cookieFrom(signedIn)],
      env: { DB_PROXY_URL: URL_WITH_KEY, ENVIRONMENT: 'deployed' },
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
