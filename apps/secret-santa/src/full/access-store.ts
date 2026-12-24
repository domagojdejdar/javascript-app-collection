/**
 * Alpine.js store for getting into the full version:
 * shared password, then email address, then the code sent to it
 */
import type { Alpine } from 'alpinejs';
import { getCurrentLanguage } from '@/i18n';
import { ApiError, api, setCsrf } from './client';

export type AccessStep =
  | 'loading'
  | 'password'
  | 'email'
  | 'code'
  | 'cookies'
  | 'ready'
  | 'unavailable';
export type EmailMode = 'log' | 'live';

interface Status {
  gate: boolean;
  user: { email: string; isAdmin: boolean } | null;
  csrf: string | null;
  emailMode: EmailMode | null;
  /** Running on this computer, but with the real data */
  rescue?: boolean;
}

/** The daily limit starts again at midnight UTC */
export function nextReset(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
  );
}

const KNOWN_ERRORS = [
  'wrong_password',
  'wrong_code',
  'too_many_attempts',
  'bad_request',
  'already_added',
  'cannot_remove',
  'admin_only',
  'not_configured',
  'daily_limit',
  'offline',
  'not_found',
  'not_newest',
  'already_sent',
  'emails_running',
  'cannot_resend',
  'mode_changed',
];

/** The message for an error in the chosen language */
export function messageFor(code: string | null): string | null {
  if (code === null) return null;

  const time = nextReset(new Date()).toLocaleString(getCurrentLanguage(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return (window as any).Alpine.store('i18n').t(
    `access.errors.${KNOWN_ERRORS.includes(code) ? code : 'unavailable'}`,
    { time }
  );
}

/** Closes and opens the app when the answer about cookies changes */
export function followCookies(alpine: Alpine): void {
  let before: boolean | null = null;
  alpine.effect(() => {
    const access = alpine.store('access');
    const now = access.needsCookies as boolean;
    const hasChanged = before !== null && now !== before;
    before = now;
    // Forms stay as they are, so nothing typed or sent is lost
    if (hasChanged && ['ready', 'cookies', 'loading'].includes(access.step)) {
      void access.refresh();
    }
  });
}

export default () => ({
  step: 'loading' as AccessStep,
  user: null as Status['user'],
  emailMode: null as EmailMode | null,
  rescue: false,
  busy: false,
  errorCode: null as string | null,

  get error(): string | null {
    return messageFor(this.errorCode);
  },

  // What is typed in the forms
  password: '',
  email: '',
  code: '',

  /**
   * Ask the backend how far this browser is already in
   */
  async refresh(): Promise<void> {
    try {
      const status = await api<Status>('GET', '/api/status');
      setCsrf(status.csrf);
      // A session from before does not replace a yes to cookies
      const user = this.needsCookies ? null : status.user;
      this.user = user;
      this.emailMode = status.emailMode;
      this.rescue = status.rescue ?? false;
      this.errorCode = null;
      if (!status.gate) this.step = 'password';
      else if (user) this.step = 'ready';
      else this.step = status.user ? 'cookies' : 'email';
      const lists = (window as any).Alpine.store('lists');
      await lists?.follow(user?.email ?? null);
    } catch (error) {
      this.step = 'unavailable';
      this.errorCode = error instanceof ApiError ? error.code : '';
    }
  },

  /**
   * Run a call and handle everything that can go wrong the same way
   * @returns the code of an error to show, or null
   */
  async attempt(work: () => Promise<void>): Promise<string | null> {
    try {
      await work();
      return null;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      if (['password_required', 'signed_out', 'bad_csrf'].includes(code)) {
        // Ended elsewhere, or signed in again in another tab
        await this.refresh();
        return null;
      }
      if (code === 'daily_limit') {
        this.step = 'unavailable';
        this.errorCode = code;
      }
      return code;
    }
  },

  /** Signing in works through cookies, so it waits for a yes */
  get needsCookies(): boolean {
    return !(window as any).Alpine.store('consent').allows('necessary');
  },

  /** For the sign-in forms */
  async signInStep(work: () => Promise<void>): Promise<void> {
    if (this.needsCookies) (window as any).Alpine.store('consent').open();
    else await this.submit(work);
  },

  /** For the forms: one at a time, with the error below the field */
  async submit(work: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.errorCode = null;
    const code = await this.attempt(work);
    if (code !== null) this.errorCode = code;
    this.busy = false;
  },

  submitPassword(): Promise<void> {
    return this.signInStep(async () => {
      await api('POST', '/api/gate', { password: this.password });
      this.password = '';
      await this.refresh();
    });
  },

  requestCode(): Promise<void> {
    return this.signInStep(async () => {
      await api('POST', '/api/login/code', {
        email: this.email,
        language: getCurrentLanguage(),
      });
      this.code = '';
      this.step = 'code';
    });
  },

  /** For a page that was reloaded while reading the email */
  haveCode(): void {
    const isComplete = /^[^\s@]+@[^\s@]+$/.test(this.email.trim());
    this.errorCode = isComplete ? null : 'bad_request';
    if (isComplete) this.step = 'code';
  },

  submitCode(): Promise<void> {
    return this.signInStep(async () => {
      await api('POST', '/api/login', {
        email: this.email,
        code: this.code.replace(/\s/g, ''),
      });
      this.code = '';
      await this.refresh();
    });
  },

  changeEmail(): void {
    this.errorCode = null;
    this.code = '';
    this.step = 'email';
  },

  /**
   * Remove both cookies
   * @returns false, after saying why, if that failed
   */
  async leave(): Promise<boolean> {
    try {
      await api('DELETE', '/api/gate');
    } catch (error) {
      const code = error instanceof ApiError ? error.code : '';
      (window as any).Alpine.store('globalModal').alert(messageFor(code));
      return false;
    }
    (window as any).Alpine.store('lists')?.forget();
    await this.refresh();
    return true;
  },

  signOut(): Promise<void> {
    return this.submit(async () => {
      await api('POST', '/api/logout');
      (window as any).Alpine.store('lists')?.forget();
      await this.refresh();
    });
  },
});
