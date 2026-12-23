import { isConfigured, type Env } from './env';
import { enterPassword, isOwnOrigin, isPastGate, requireGate } from './gate';
import { fail, json } from './http';

async function status(request: Request, env: Env): Promise<Response> {
  const gate = await isPastGate(request, env);
  return json({ gate, user: null, csrf: null, emailMode: null });
}

async function handle(
  request: Request,
  env: Env,
  _ctx: ExecutionContext
): Promise<Response> {
  if (!isConfigured(env)) return fail(500, 'not_configured');
  if (request.method !== 'GET' && !isOwnOrigin(request, env)) {
    return fail(403, 'bad_origin');
  }

  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/status') return status(request, env);
  if (route === 'POST /api/gate') return enterPassword(request, env);

  const refused = await requireGate(request, env);
  if (refused) return refused;

  return fail(404, 'not_found');
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    try {
      return await handle(request, env, ctx);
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
