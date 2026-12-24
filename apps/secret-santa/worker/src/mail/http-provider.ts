import type { MailResult } from './message';

const TIME_LIMIT_MS = 10_000;

/** Only short codes are kept, because messages can repeat an address */
export const safeCode = (value: unknown) =>
  typeof value === 'string' ? value.replace(/[^\w -]/g, '').slice(0, 40) : '';

/**
 * Sends one request to a provider.
 *
 * @returns the answer, or one result for all messages in the request
 */
export async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown
): Promise<{ status: number; body: any } | MailResult> {
  let response: Response;
  let answer: any;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      // Never repeat keys and addresses to another server
      redirect: 'manual',
      signal: AbortSignal.timeout(TIME_LIMIT_MS),
    });
    answer = await response.json().catch(() => null);
  } catch {
    // It may have arrived before the connection was lost
    return { status: 'unknown', reason: 'no answer' };
  }
  const { status } = response;
  const reason = `HTTP ${status}`;
  if (status >= 500) return { status: 'unknown', reason };
  if ([401, 403, 429].includes(status) || (status >= 300 && status < 400)) {
    return { status: 'unavailable', reason };
  }
  return { status, body: answer };
}
