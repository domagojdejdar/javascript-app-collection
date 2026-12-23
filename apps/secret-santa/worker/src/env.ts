export interface Env {
  DB: D1Database;
  PASSWORD_LIMITER: RateLimit;
  ENVIRONMENT: 'local' | 'deployed';
  // Secrets
  SHARED_PASSWORD: string;
  APP_SECRET: string;
  ADMIN_EMAIL: string;
  GMAIL_USER: string;
  GMAIL_APP_PASSWORD: string;
}
