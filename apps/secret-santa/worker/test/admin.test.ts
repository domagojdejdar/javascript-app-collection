import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { randomToken, sha256 } from '../src/crypto';
import { call, passGate } from './helpers';

interface Person {
  id: string;
  cookies: string[];
  csrf: string;
}
let admin: Person;
let ana: Person;

async function signedIn(email: string, isAdmin: boolean): Promise<Person> {
  const id = crypto.randomUUID();
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users VALUES (?, ?, ?, 1)').bind(
      id,
      email,
      Number(isAdmin)
    ),
    env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').bind(
      await sha256(token),
      id,
      `csrf-${id}`,
      Date.now() + 60_000
    ),
  ]);
  return {
    id,
    csrf: `csrf-${id}`,
    cookies: [await passGate(), `__Host-session=${token}`],
  };
}
const as = (person: Person, method: string, path: string, body?: unknown) =>
  call(path, {
    method,
    body,
    cookies: person.cookies,
    headers: { 'X-CSRF-Token': person.csrf },
  });
const emails = async () =>
  (
    (await (await as(admin, 'GET', '/api/users')).json()) as {
      users: { email: string }[];
    }
  ).users.map((user) => user.email);

describe('managing users', () => {
  beforeEach(async () => {
    admin = await signedIn('second-admin@example.com', true);
    ana = await signedIn('ana@example.com', false);
  });

  const calls: [string, string, unknown?][] = [
    ['GET', '/api/users'],
    ['POST', '/api/users', { email: 'new@example.com' }],
    ['DELETE', '/api/users/some-id'],
    ['PUT', '/api/settings/email-mode', { mode: 'live' }],
  ];

  it.each(calls)('is for admins only: %s %s', async (method, path, body) => {
    const response = await as(ana, method, path, body);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'admin_only' });
  });

  it.each(calls.slice(1))(
    'needs the CSRF token: %s %s',
    async (method, path, body) => {
      const response = await call(path, {
        method,
        body,
        cookies: admin.cookies,
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'bad_csrf' });
    }
  );

  it('needs a signed-in user', async () => {
    const response = await call('/api/users', { cookies: [admin.cookies[0]] });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'signed_out' });
  });

  it('adds, lists and removes users', async () => {
    const added = await as(admin, 'POST', '/api/users', {
      email: ' New@Example.com ',
    });
    expect(added.status).toBe(201);
    const { user } = (await added.json()) as { user: { id: string } };
    expect(user).toEqual({
      id: expect.any(String),
      email: 'new@example.com',
      isAdmin: false,
    });
    expect(await emails()).toEqual([
      'ana@example.com',
      'new@example.com',
      'second-admin@example.com',
    ]);
    expect((await as(admin, 'DELETE', `/api/users/${user.id}`)).status).toBe(
      204
    );
    expect(await emails()).not.toContain('new@example.com');
  });

  it('refuses repeated and invalid addresses', async () => {
    const repeated = await as(admin, 'POST', '/api/users', {
      email: 'ANA@example.com',
    });
    expect(repeated.status).toBe(409);
    expect(await repeated.json()).toEqual({ error: 'already_added' });
    for (const email of ['nope', '', null, 'a@b']) {
      expect((await as(admin, 'POST', '/api/users', { email })).status).toBe(
        400
      );
    }
  });

  it('signs a removed user out at once', async () => {
    await as(admin, 'DELETE', `/api/users/${ana.id}`);
    const response = await as(ana, 'POST', '/api/logout');
    expect(response.status).toBe(401);
  });

  it('never locks the admins out', async () => {
    const first = await signedIn('admin@example.com', true);
    for (const id of [admin.id, first.id]) {
      const response = await as(admin, 'DELETE', `/api/users/${id}`);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: 'cannot_remove' });
    }
    expect((await as(admin, 'DELETE', '/api/users/unknown')).status).toBe(404);
  });

  it('switches between logging and really sending', async () => {
    const mode = async () =>
      (
        (await (await as(ana, 'GET', '/api/status')).json()) as {
          emailMode: string;
        }
      ).emailMode;
    expect(await mode()).toBe('log');
    const set = (value: unknown) =>
      as(admin, 'PUT', '/api/settings/email-mode', { mode: value });
    expect((await set('live')).status).toBe(204);
    expect(await mode()).toBe('live');
    for (const value of ['LIVE', '', null, true]) {
      expect((await set(value)).status).toBe(400);
    }
    expect(await mode()).toBe('live');
    await set('log');
    expect(await mode()).toBe('log');
  });

  it('says when it is running in rescue mode, but only to signed-in users', async () => {
    const rescue = async (cookies: string[], env = {}) =>
      (
        (await (await call('/api/status', { cookies, env })).json()) as {
          rescue: boolean;
        }
      ).rescue;
    expect(await rescue(ana.cookies)).toBe(false);
    expect(await rescue(ana.cookies, { RESCUE: 'yes' })).toBe(true);
    expect(await rescue([], { RESCUE: 'yes' })).toBe(false);
  });
});
