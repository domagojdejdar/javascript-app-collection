/**
 * Calls to the backend of the full version
 */
export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    /** Translation key and values, for input that breaks a rule */
    public key?: string,
    public params?: Record<string, string | number>
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

/** Kept in memory only */
let csrf: string | null = null;

export function setCsrf(token: string | null): void {
  csrf = token;
}

/**
 * Cloudflare answers with its own page when the app cannot run
 */
async function codeOfForeignAnswer(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  return response.status === 429 || /\b1027\b/.test(text)
    ? 'daily_limit'
    : 'unavailable';
}

export async function api<T = void>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(method !== 'GET' && csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline', 0);
  }

  if (response.status === 204) return undefined as T;
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new ApiError(await codeOfForeignAnswer(response), response.status);
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('unavailable', response.status);
  }
  if (!response.ok) {
    throw new ApiError(
      data?.error ?? 'unavailable',
      response.status,
      data?.key,
      data?.params
    );
  }
  return data;
}
