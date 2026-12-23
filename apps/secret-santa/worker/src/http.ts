import type { ValidationResult } from '../../src/types';

/**
 * Every answer says not to cache it
 */
function withHeaders(headers?: HeadersInit): Headers {
  const result = new Headers(headers);
  result.set('Cache-Control', 'no-store');
  return result;
}

export function json(
  data: unknown,
  status = 200,
  headers?: HeadersInit
): Response {
  return Response.json(data, { status, headers: withHeaders(headers) });
}

/** For an answer that is JSON text already */
export function jsonText(text: string): Response {
  return new Response(text, {
    headers: withHeaders({ 'Content-Type': 'application/json' }),
  });
}

export function empty(headers?: HeadersInit): Response {
  return new Response(null, { status: 204, headers: withHeaders(headers) });
}

/** The front end turns the code into a message in the chosen language */
export function fail(status: number, code: string): Response {
  return json({ error: code }, status);
}

/** For input that breaks a rule. The key is that of the translated message. */
export function invalid({
  errorKey,
  errorParams,
}: Pick<ValidationResult, 'errorKey' | 'errorParams'>): Response {
  return json({ error: 'invalid', key: errorKey, params: errorParams }, 422);
}

const MAX_BODY_BYTES = 10_000;

/** Reads a small JSON object, or returns null for anything else */
export async function readBody(
  request: Request
): Promise<Record<string, unknown> | null> {
  const type = request.headers.get('Content-Type') ?? '';
  if (!/^application\/json\s*(;|$)/i.test(type)) return null;
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) {
    return null;
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;

  try {
    const body: unknown = JSON.parse(text);
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
