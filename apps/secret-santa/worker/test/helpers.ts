import { env } from 'cloudflare:workers';
import {
  createExecutionContext,
  waitOnExecutionContext,
} from 'cloudflare:test';
import type { Env } from '../src/env';
import worker from '../src/index';

export const ORIGIN = 'https://app.test';

export interface CallOptions {
  method?: string;
  body?: unknown;
  /** Sent exactly as it is */
  raw?: string;
  headers?: Record<string, string>;
  cookies?: string[];
  env?: Partial<Env>;
  origin?: string;
}

/** Calls the worker like a browser on the app's own page would */
export async function call(
  path: string,
  {
    method = 'GET',
    body,
    raw,
    headers,
    cookies,
    env: extra,
    origin = ORIGIN,
  }: CallOptions = {}
): Promise<Response> {
  const request = new Request(origin + path, {
    method,
    headers: {
      ...(method === 'GET' ? {} : { Origin: origin }),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookies?.length ? { Cookie: cookies.join('; ') } : {}),
      'CF-Connecting-IP': '192.0.2.1',
      ...headers,
    },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request,
    { ...env, ...openLimiter, ...extra },
    ctx
  );
  await waitOnExecutionContext(ctx);
  return response;
}

/** The real limiter counts across tests, so tests that need it pass their own */
const openLimiter = {
  PASSWORD_LIMITER: { limit: async () => ({ success: true }) } as RateLimit,
};

export const cookieFrom = (response: Response): string =>
  (response.headers.get('Set-Cookie') ?? '').split(';')[0];

export async function passGate(options: CallOptions = {}): Promise<string> {
  return cookieFrom(
    await call('/api/gate', {
      method: 'POST',
      body: { password: 'test-password' },
      ...options,
    })
  );
}
