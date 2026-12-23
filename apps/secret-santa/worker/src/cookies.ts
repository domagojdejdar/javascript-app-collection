import { isLocal, type Env } from './env';

/**
 * The __Host- prefix stops other sites from setting the cookie, but browsers
 * only accept it over https. Local development runs on plain http.
 */
function isPlainLocal(request: Request, env: Env): boolean {
  return isLocal(env) && new URL(request.url).protocol === 'http:';
}

const nameOf = (request: Request, env: Env, name: string) =>
  isPlainLocal(request, env) ? name : `__Host-${name}`;

export function readCookie(
  request: Request,
  env: Env,
  name: string
): string | null {
  const prefix = `${nameOf(request, env, name)}=`;
  const found = (request.headers.get('Cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return found?.slice(prefix.length) || null;
}

/** A maxAge of 0 removes the cookie */
export function setCookie(
  request: Request,
  env: Env,
  name: string,
  value: string,
  maxAgeSeconds: number
): string {
  return [
    `${nameOf(request, env, name)}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`,
    ...(isPlainLocal(request, env) ? [] : ['Secure']),
  ].join('; ');
}
