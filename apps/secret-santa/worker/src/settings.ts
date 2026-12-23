import type { Env } from './env';

export type EmailMode = 'log' | 'live';

/** Anything unexpected counts as log, so nothing is sent by mistake */
export async function readEmailMode(env: Env): Promise<EmailMode> {
  const value = await env.DB.prepare(
    "SELECT value FROM settings WHERE key = 'email_mode'"
  ).first<string>('value');
  return value === 'live' ? 'live' : 'log';
}
