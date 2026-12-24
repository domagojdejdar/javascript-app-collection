import { cleanEmail } from '../../src/shared/email';

export interface Env {
  DB: D1Database;
  PASSWORD_LIMITER: RateLimit;
  ENVIRONMENT: 'local' | 'deployed';
  /** Set only by rescue mode: local, but with the deployed database */
  RESCUE?: string;
  /** Set only by rescue mode, see d1-rest.ts */
  DB_PROXY_URL?: string;
  /** The page behind "See your match", ends with a slash */
  MATCH_PAGE_URL: string;
  // Secrets
  SHARED_PASSWORD: string;
  APP_SECRET: string;
  ADMIN_EMAIL: string;
  GMAIL_USER: string;
  GMAIL_APP_PASSWORD: string;
  // Optional: used when Gmail cannot send
  MAILJET_KEY?: string;
  MAILJET_SECRET?: string;
  BREVO_KEY?: string;
}

/** Anything but an exact "local" is treated as deployed, the stricter one */
export function isLocal(env: Env): boolean {
  return env.ENVIRONMENT === 'local';
}

/** Signing in needs all of them, except on the own computer */
export function isConfigured(env: Env): boolean {
  const needed = [env.SHARED_PASSWORD, env.APP_SECRET];
  if (!isLocal(env)) needed.push(env.GMAIL_USER, env.GMAIL_APP_PASSWORD);
  return (
    needed.every((secret) => Boolean(secret?.trim())) &&
    (isLocal(env) || cleanEmail(env.ADMIN_EMAIL) !== null)
  );
}
