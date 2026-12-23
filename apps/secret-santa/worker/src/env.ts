export interface Env {
  DB: D1Database;
  PASSWORD_LIMITER: RateLimit;
  ENVIRONMENT: 'local' | 'deployed';
  /** Set only by rescue mode: local, but with the deployed database */
  RESCUE?: string;
  // Secrets
  SHARED_PASSWORD: string;
  APP_SECRET: string;
  ADMIN_EMAIL: string;
  GMAIL_USER: string;
  GMAIL_APP_PASSWORD: string;
}

/** Anything but an exact "local" is treated as deployed, the stricter one */
export function isLocal(env: Env): boolean {
  return env.ENVIRONMENT === 'local';
}

export function isConfigured(env: Env): boolean {
  return [env.SHARED_PASSWORD, env.APP_SECRET].every((secret) =>
    Boolean(secret?.trim())
  );
}
