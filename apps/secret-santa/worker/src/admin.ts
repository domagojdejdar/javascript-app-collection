/**
 * What only admins can do: manage users and the email mode
 */
import { cleanEmail } from '../../src/shared/email';
import type { Env } from './env';
import { empty, fail, json, readBody } from './http';
import type { Session } from './sessions';
import { toUser, type UserRow } from './users';

async function listUsers(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    'SELECT id, email, is_admin FROM users ORDER BY email'
  ).all<UserRow>();
  return json({ users: results.map(toUser) });
}

async function addUser(request: Request, env: Env): Promise<Response> {
  const email = cleanEmail((await readBody(request))?.email);
  if (!email) return fail(400, 'bad_request');

  const row = await env.DB.prepare(
    `INSERT INTO users VALUES (?, ?, 0, ?) ON CONFLICT (email) DO NOTHING
     RETURNING id, email, is_admin`
  )
    .bind(crypto.randomUUID(), email, Date.now())
    .first<UserRow>();
  return row ? json({ user: toUser(row) }, 201) : fail(409, 'already_added');
}

async function removeUser(
  env: Env,
  session: Session,
  id: string
): Promise<Response> {
  const user = await env.DB.prepare(
    'SELECT id, email, is_admin FROM users WHERE id = ?'
  )
    .bind(id)
    .first<UserRow>();
  if (!user) return fail(404, 'not_found');
  if (
    user.id === session.user.id ||
    user.email === cleanEmail(env.ADMIN_EMAIL)
  ) {
    return fail(409, 'cannot_remove');
  }
  // Their codes and sessions go too
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id).run();
  return empty();
}

async function setEmailMode(request: Request, env: Env): Promise<Response> {
  const mode = (await readBody(request))?.mode;
  if (mode !== 'log' && mode !== 'live') return fail(400, 'bad_request');
  await env.DB.prepare(
    `INSERT INTO settings VALUES ('email_mode', ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`
  )
    .bind(mode)
    .run();
  return empty();
}

/** Returns null if the call is not one of these */
export async function handleAdmin(
  route: string,
  request: Request,
  env: Env,
  session: Session
): Promise<Response | null> {
  const removeId = route.match(/^DELETE \/api\/users\/([\w-]+)$/)?.[1];
  const known = [
    'GET /api/users',
    'POST /api/users',
    'PUT /api/settings/email-mode',
  ].includes(route);
  if (!known && !removeId) return null;
  if (!session.user.isAdmin) return fail(403, 'admin_only');

  if (removeId) return removeUser(env, session, removeId);
  if (route === 'GET /api/users') return listUsers(env);
  if (route === 'POST /api/users') return addUser(request, env);
  return setEmailMode(request, env);
}
