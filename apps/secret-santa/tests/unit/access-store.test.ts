import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import GlobalModal from '@/components/GlobalModal';
import accessStore, { nextReset } from '@/full/access-store';
import AdminPage from '@/full/AdminPage';
import { changeLanguage, initI18n } from '@/i18n';
import consentStore from '@/stores/consent';
import i18nStore from '@/stores/i18n';

type Answer = [status: number, body?: unknown];
const signedOut = { gate: true, user: null, csrf: null, emailMode: null };
const signedIn = {
  gate: true,
  user: { email: 'ana@example.com', isAdmin: true },
  csrf: 'csrf-token',
  emailMode: 'log',
};
let answers: Record<string, Answer | 'limit' | 'offline'>;
const calls = () =>
  vi.mocked(fetch).mock.calls.map(([path, init]) => ({
    call: `${init?.method} ${path}`,
    body: init?.body && JSON.parse(String(init.body)),
    csrf: (init?.headers as Record<string, string>)['X-CSRF-Token'],
  }));
const access = () => Alpine.store('access');

describe('getting into the full version', () => {
  beforeEach(async () => {
    localStorage.clear();
    window.Alpine = Alpine;
    await initI18n('en');
    await changeLanguage('en');
    answers = { 'GET /api/status': [200, signedOut] };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init: RequestInit) => {
        const answer = answers[`${init.method} ${path}`];
        if (answer === 'offline') throw new TypeError('Failed to fetch');
        if (answer === 'limit') return new Response('<html>', { status: 429 });
        const [status, body] = answer;
        return status === 204
          ? new Response(null, { status })
          : Response.json(body, { status });
      })
    );
    Alpine.store('i18n', i18nStore());
    Alpine.store('globalModal', GlobalModal());
    Alpine.store('consent', consentStore());
    Alpine.store('consent').accept();
    Alpine.store('access', accessStore());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts at the right step', async () => {
    expect(access().step).toBe('loading');
    await access().refresh();
    expect(access().step).toBe('email');
    answers['GET /api/status'] = [200, { ...signedOut, gate: false }];
    await access().refresh();
    expect(access().step).toBe('password');
    answers['GET /api/status'] = [200, signedIn];
    await access().refresh();
    expect(access()).toMatchObject({ step: 'ready', emailMode: 'log' });
  });

  it('sends nothing before the cookies are accepted', async () => {
    localStorage.clear();
    Alpine.store('consent', consentStore());
    Alpine.store('consent').later();
    access().password = 'secret';
    access().email = 'ana@example.com';
    access().code = '123456';
    await access().submitPassword();
    await access().requestCode();
    await access().submitCode();
    expect(fetch).not.toHaveBeenCalled();
    expect(access().needsCookies).toBe(true);
    // Asks again instead of doing nothing
    expect(Alpine.store('consent').isOpen).toBe(true);
    Alpine.store('consent').accept();
    expect(access().needsCookies).toBe(false);
    answers['POST /api/gate'] = [204];
    await access().submitPassword();
    expect(calls()[0].call).toBe('POST /api/gate');
  });

  it('removes its cookies when they are no longer wanted', async () => {
    answers['GET /api/status'] = [200, { ...signedOut, gate: false }];
    answers['DELETE /api/gate'] = [204];
    expect(await access().leave()).toBe(true);
    expect(access().step).toBe('password');
    answers['DELETE /api/gate'] = 'offline';
    expect(await access().leave()).toBe(false);
    expect(Alpine.store('globalModal').isOpen).toBe(true);
    // Already gone
    answers['DELETE /api/gate'] = [401, { error: 'password_required' }];
    expect(await access().leave()).toBe(true);
  });

  it('goes from password to email to code to signed in', async () => {
    answers['GET /api/status'] = [200, { ...signedOut, gate: false }];
    await access().refresh();
    access().password = 'secret';
    answers['POST /api/gate'] = [204];
    answers['GET /api/status'] = [200, signedOut];
    await access().submitPassword();
    expect(access()).toMatchObject({ step: 'email', password: '' });

    access().email = 'ana@example.com';
    answers['POST /api/login/code'] = [204];
    await access().requestCode();
    expect(access().step).toBe('code');

    access().code = '123 456';
    answers['POST /api/login'] = [
      200,
      { user: signedIn.user, csrf: 'csrf-token' },
    ];
    answers['GET /api/status'] = [200, signedIn];
    await access().submitCode();
    expect(access()).toMatchObject({ step: 'ready', code: '' });
    expect(calls()).toContainEqual({
      call: 'POST /api/login',
      body: { email: 'ana@example.com', code: '123456' },
      csrf: undefined,
    });
    expect(JSON.stringify({ ...localStorage })).not.toContain('csrf-token');
  });

  it('shows what went wrong and stays on the step', async () => {
    await access().refresh();
    access().email = 'ana@example.com';
    answers['POST /api/login/code'] = [204];
    await access().requestCode();
    access().code = '000000';
    answers['POST /api/login'] = [401, { error: 'wrong_code' }];
    await access().submitCode();
    expect(access().step).toBe('code');
    expect(access().error).toBe('That code is wrong or no longer valid.');
    answers['POST /api/login'] = 'offline';
    await access().submitCode();
    expect(access().step).toBe('code');
    expect(access().error).toContain('No connection');
    expect(access().busy).toBe(false);
  });

  it('can continue with a code that was already sent', async () => {
    await access().refresh();
    access().haveCode();
    expect(access().step).toBe('email');
    expect(access().error).toBe('Please check what you entered.');
    access().email = 'ana@example.com';
    access().haveCode();
    expect(access()).toMatchObject({ step: 'code', error: null });
    expect(calls().map((c) => c.call)).not.toContain('POST /api/login/code');
  });

  it('changes every text on screen with the language, errors too', async () => {
    await access().refresh();
    access().haveCode();
    const page = AdminPage() as any;
    page.errorCode = 'already_added';
    const shown = { label: '', error: '', admin: '' };
    (Alpine as any).effect(() => {
      shown.label = Alpine.store('i18n').t('access.emailLabel');
      shown.error = access().error;
      shown.admin = page.error;
    });
    expect(shown.label).toBe('Your email address');
    await Alpine.store('i18n').setLanguage('hr');
    await (Alpine as any).nextTick();
    expect(shown).toEqual({
      label: 'Vaša adresa e-pošte',
      error: 'Provjerite što ste upisali.',
      admin: 'Ova osoba već ima pristup.',
    });
  });

  it('explains the daily limit, with the time it ends', async () => {
    answers['GET /api/status'] = 'limit';
    await access().refresh();
    expect(access().step).toBe('unavailable');
    expect(access().error).toContain(
      nextReset(new Date()).toLocaleString('en', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    );
    answers['GET /api/status'] = [200, signedOut];
    await access().refresh();
    expect(access()).toMatchObject({ step: 'email', error: null });
  });

  it('knows when the next day starts in UTC', () => {
    expect(nextReset(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z'
    );
    expect(nextReset(new Date('2026-06-01T00:00:00Z')).toISOString()).toBe(
      '2026-06-02T00:00:00.000Z'
    );
  });

  it('signs out', async () => {
    answers['GET /api/status'] = [200, signedIn];
    await access().refresh();
    answers['POST /api/logout'] = [204];
    answers['GET /api/status'] = [200, signedOut];
    await access().signOut();
    expect(access()).toMatchObject({ step: 'email', user: null });
    expect(calls()).toContainEqual({
      call: 'POST /api/logout',
      body: undefined,
      csrf: 'csrf-token',
    });
  });

  it('goes back to signing in when the session has ended', async () => {
    answers['GET /api/status'] = [200, signedIn];
    await access().refresh();
    answers['GET /api/users'] = [401, { error: 'signed_out' }];
    answers['GET /api/status'] = [200, signedOut];
    await (AdminPage() as any).load();
    expect(access().step).toBe('email');
  });

  it('lets the admin manage users and the email mode', async () => {
    answers['GET /api/status'] = [200, signedIn];
    await access().refresh();
    const page = AdminPage() as any;
    const ivan = { id: 'i', email: 'ivan@example.com', isAdmin: false };
    answers['GET /api/users'] = [200, { users: [] }];
    await page.load();
    page.newEmail = 'ivan@example.com';
    answers['POST /api/users'] = [201, { user: ivan }];
    answers['GET /api/users'] = [200, { users: [ivan] }];
    await page.add();
    expect(page).toMatchObject({ users: [ivan], newEmail: '' });

    page.newEmail = 'ivan@example.com';
    answers['POST /api/users'] = [409, { error: 'already_added' }];
    await page.add();
    expect(page.error).toBe('This person already has access.');
    expect(page.newEmail).toBe('ivan@example.com');

    answers['PUT /api/settings/email-mode'] = [204];
    page.changeMode('live');
    expect(access().emailMode).toBe('log');
    answers['GET /api/status'] = [200, { ...signedIn, emailMode: 'live' }];
    Alpine.store('globalModal').handleConfirm();
    await vi.waitFor(() => expect(access().emailMode).toBe('live'));

    answers['DELETE /api/users/i'] = [204];
    answers['GET /api/users'] = [200, { users: [] }];
    page.remove(ivan);
    expect(page.users).toEqual([ivan]);
    Alpine.store('globalModal').handleConfirm();
    await vi.waitFor(() => expect(page.users).toEqual([]));
  });
});
