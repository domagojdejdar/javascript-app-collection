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

export function empty(headers?: HeadersInit): Response {
  return new Response(null, { status: 204, headers: withHeaders(headers) });
}

/** The front end turns the code into a message in the chosen language */
export function fail(status: number, code: string): Response {
  return json({ error: code }, status);
}
