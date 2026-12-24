/**
 * The shared password in front of everything else
 */
import { readCookie, setCookie } from './cookies';
import { hmac, safeEqual } from './crypto';
import { isLocal, type Env } from './env';
import { empty, fail, readBody } from './http';
import { forgetSession, signOut } from './sessions';

const COOKIE = 'gate';
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Includes the password, so changing it ends every cookie */
const sign = (env: Env, expiry: string) =>
  hmac(env.APP_SECRET, `gate:${expiry}:${env.SHARED_PASSWORD}`);

export async function isPastGate(request: Request, env: Env): Promise<boolean> {
  const [, expiry, signature] =
    readCookie(request, env, COOKIE)?.match(/^(\d{1,15})\.([\w-]+)$/) ?? [];
  if (!expiry || !signature || Number(expiry) <= Date.now()) return false;
  return safeEqual(signature, await sign(env, expiry));
}

export async function requireGate(
  request: Request,
  env: Env
): Promise<Response | null> {
  return (await isPastGate(request, env))
    ? null
    : fail(401, 'password_required');
}

export const clientIp = (request: Request): string =>
  request.headers.get('CF-Connecting-IP') ?? 'unknown';

export async function enterPassword(
  request: Request,
  env: Env
): Promise<Response> {
  const { success } = await env.PASSWORD_LIMITER.limit({
    key: clientIp(request),
  });
  if (!success) return fail(429, 'too_many_attempts');

  const body = await readBody(request);
  if (!body) return fail(400, 'bad_request');
  if (
    typeof body.password !== 'string' ||
    !(await safeEqual(body.password, env.SHARED_PASSWORD))
  ) {
    return fail(401, 'wrong_password');
  }

  const expiry = String(Date.now() + MAX_AGE_SECONDS * 1000);
  const value = `${expiry}.${await sign(env, expiry)}`;
  return empty({
    'Set-Cookie': setCookie(request, env, COOKIE, value, MAX_AGE_SECONDS),
  });
}

/**
 * Removes both cookies when they are no longer wanted. Also without a valid
 * password cookie, for example after the password was changed. Then nothing
 * reaches the database.
 */
export async function leave(request: Request, env: Env): Promise<Response> {
  const response = (await isPastGate(request, env))
    ? await signOut(request, env)
    : forgetSession(request, env);
  response.headers.append('Set-Cookie', setCookie(request, env, COOKIE, '', 0));
  return response;
}

/** Only the app's own page may change things */
export function isOwnOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return false;
  if (origin === new URL(request.url).origin) return true;
  // The front end's development server runs on another port
  return (
    isLocal(env) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  );
}
