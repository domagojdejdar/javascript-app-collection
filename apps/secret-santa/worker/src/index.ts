import { handleAdmin } from './admin';
import { restDatabase } from './d1-rest';
import { isConfigured, isLocal, type Env } from './env';
import {
  enterPassword,
  isOwnOrigin,
  isPastGate,
  leave,
  requireGate,
} from './gate';
import { fail, json } from './http';
import { handleLists } from './lists';
import { requestCode, signIn } from './login';
import { findSession, requireUser, signOut } from './sessions';
import { readEmailMode } from './settings';
import { publicUser } from './users';

async function status(request: Request, env: Env): Promise<Response> {
  const gate = await isPastGate(request, env);
  const session = gate ? await findSession(request, env) : null;
  return json({
    gate,
    user: session && publicUser(session.user),
    csrf: session?.csrf ?? null,
    emailMode: session && (await readEmailMode(env)),
    rescue: session !== null && env.RESCUE === 'yes',
  });
}

async function handle(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  if (!isConfigured(env)) return fail(500, 'not_configured');
  // Browsers already insist on https for .dev addresses
  if (!isLocal(env) && new URL(request.url).protocol !== 'https:') {
    return fail(403, 'https_required');
  }
  if (request.method !== 'GET' && !isOwnOrigin(request, env)) {
    return fail(403, 'bad_origin');
  }

  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/status') return status(request, env);
  if (route === 'POST /api/gate') return enterPassword(request, env);
  if (route === 'DELETE /api/gate') return leave(request, env);

  const refused = await requireGate(request, env);
  if (refused) return refused;
  if (route === 'POST /api/login/code') return requestCode(request, env, ctx);
  if (route === 'POST /api/login') return signIn(request, env);

  const session = await requireUser(request, env);
  if (session instanceof Response) return session;
  if (route === 'POST /api/logout') return signOut(request, env);

  return (
    (await handleLists(request, env, session, ctx)) ??
    (await handleAdmin(route, request, env, session)) ??
    fail(404, 'not_found')
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    try {
      const proxyUrl = isLocal(env) ? env.DB_PROXY_URL : undefined;
      return await handle(
        request,
        proxyUrl ? { ...env, DB: restDatabase(proxyUrl) } : env,
        ctx
      );
    } catch (error) {
      // The message could hold private data, so only the kind is logged
      console.error(
        'Request failed:',
        error instanceof Error ? error.name : ''
      );
      return fail(500, 'server_error');
    }
  },
};
