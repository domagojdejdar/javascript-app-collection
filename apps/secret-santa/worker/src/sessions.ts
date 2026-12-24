import { readCookie, setCookie } from './cookies';
import { randomToken, safeEqual, sha256 } from './crypto';
import type { Env } from './env';
import { empty, fail } from './http';
import { toUser, type User, type UserRow } from './users';

const COOKIE = 'session';
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export interface Session {
  user: User;
  csrf: string;
}

export async function startSession(
  request: Request,
  env: Env,
  userId: string
): Promise<{ csrf: string; cookie: string }> {
  const token = randomToken();
  const csrf = randomToken();
  await env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)')
    .bind(
      await sha256(token),
      userId,
      csrf,
      Date.now() + MAX_AGE_SECONDS * 1000
    )
    .run();
  return {
    csrf,
    cookie: setCookie(request, env, COOKIE, token, MAX_AGE_SECONDS),
  };
}

export async function findSession(
  request: Request,
  env: Env
): Promise<Session | null> {
  const token = readCookie(request, env, COOKIE);
  if (!token) return null;

  const row = await env.DB.prepare(
    `SELECT users.id, users.email, users.is_admin, sessions.csrf_token
     FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > ?`
  )
    .bind(await sha256(token), Date.now())
    .first<UserRow & { csrf_token: string }>();
  return row && { user: toUser(row), csrf: row.csrf_token };
}

/** Returns the session, or the answer that refuses the call */
export async function requireUser(
  request: Request,
  env: Env
): Promise<Session | Response> {
  const session = await findSession(request, env);
  if (!session) return fail(401, 'signed_out');
  if (
    request.method !== 'GET' &&
    !(await safeEqual(request.headers.get('X-CSRF-Token') ?? '', session.csrf))
  ) {
    return fail(403, 'bad_csrf');
  }
  return session;
}

/** Only takes the cookie away */
export const forgetSession = (request: Request, env: Env): Response =>
  empty({ 'Set-Cookie': setCookie(request, env, COOKIE, '', 0) });

export async function signOut(request: Request, env: Env): Promise<Response> {
  const token = readCookie(request, env, COOKIE) ?? '';
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
    .bind(await sha256(token))
    .run();
  return forgetSession(request, env);
}
