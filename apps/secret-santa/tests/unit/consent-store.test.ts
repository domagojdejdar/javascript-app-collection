import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredItem } from '@/shared/cookies';
import consentStore, { CONSENT_KEY } from '@/stores/consent';

const NOW = new Date('2026-12-24T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const item = (
  name: string,
  category: StoredItem['category'],
  kind: StoredItem['kind'] = 'cookie'
): StoredItem => ({
  name,
  kind,
  category,
  versions: ['free', 'full'],
  text: 'session',
  duration: 'kept',
});
const NECESSARY = [item('__Host-session', 'necessary')];
const ALL = [
  ...NECESSARY,
  item('_stats_*', 'statistics'),
  item('stats-id', 'statistics', 'local'),
  item('ads', 'marketing'),
];

const reload = vi.fn();
/** Like opening the page again */
function visit(items = ALL, changed = '2026-12-24') {
  const store = consentStore({ items, changed, reload });
  store.init();
  return store;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  localStorage.clear();
  document.cookie.split('; ').forEach((cookie) => {
    document.cookie = `${cookie.split('=')[0]}=; Max-Age=0; path=/`;
  });
  history.replaceState(null, '', '/');
  reload.mockReset();
  return () => vi.useRealTimers();
});

describe('asking', () => {
  it('asks until there is an answer, and remembers it', () => {
    const store = visit();
    expect(store).toMatchObject({ isOpen: true, isDecided: false });
    expect(store.allows('necessary')).toBe(false);
    store.accept();
    expect(store).toMatchObject({ isOpen: false, isDecided: true });
    expect(store.allows('necessary')).toBe(true);
    expect(visit()).toMatchObject({ isOpen: false, isDecided: true });
  });

  it('can be put off, which is not an answer', () => {
    const store = visit();
    store.later();
    expect(store).toMatchObject({ isOpen: false, isDecided: false });
    expect(localStorage.length).toBe(0);
    expect(visit().isOpen).toBe(true);
  });

  it('asks again after a change of the policy or 12 months', () => {
    visit().accept();
    expect(visit(ALL, '2027-01-05').isOpen).toBe(true);
    vi.setSystemTime(NOW.getTime() + 364 * DAY);
    expect(visit().isOpen).toBe(false);
    vi.setSystemTime(NOW.getTime() + 366 * DAY);
    expect(visit().isOpen).toBe(true);
  });

  it.each(['', 'null', '{}', '[]', '{"changed":"2026-12-24"}', 'broken'])(
    'asks again if %j is saved',
    (saved) => {
      localStorage.setItem(CONSENT_KEY, saved);
      expect(visit()).toMatchObject({ isOpen: true, isDecided: false });
    }
  );

  it('counts for this visit if it cannot be saved', () => {
    const store = visit();
    const save = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full');
      });
    store.accept();
    save.mockRestore();
    expect(store.allows('necessary')).toBe(true);
  });

  it('follows an answer given in another tab', () => {
    const store = visit();
    visit().accept(['statistics']);
    window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_KEY }));
    expect(store.isOpen).toBe(false);
    expect(store.allows('statistics')).toBe(true);
  });
});

describe('statistics and marketing', () => {
  it('are only offered if there is something to allow', () => {
    expect(visit(NECESSARY).categories).toEqual([]);
    expect(visit().categories).toEqual(['statistics', 'marketing']);
  });

  it('are off until chosen, one by one', () => {
    const store = visit();
    expect(store.draft).toEqual({ statistics: false, marketing: false });
    store.accept();
    expect(store.allows('statistics')).toBe(false);
    store.accept(['statistics']);
    expect(store.allows('statistics')).toBe(true);
    expect(store.allows('marketing')).toBe(false);
    expect(visit().draft).toEqual({ statistics: true, marketing: false });
  });

  it('start only after a yes, and once', () => {
    const start = vi.fn();
    const store = visit();
    store.whenAllowed('statistics', start);
    store.accept();
    expect(start).not.toHaveBeenCalled();
    store.accept(['statistics']);
    store.accept(['statistics', 'marketing']);
    expect(start).toHaveBeenCalledTimes(1);
    const later = vi.fn();
    store.whenAllowed('statistics', later);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('are removed after a no, and nothing else is', () => {
    const store = visit();
    store.accept(['statistics', 'marketing']);
    document.cookie = '_stats_A1=x; path=/';
    document.cookie = 'ads=x; path=/';
    document.cookie = 'other=x; path=/';
    localStorage.setItem('stats-id', 'x');
    localStorage.setItem('secret-santa-theme', 'gingerbread');
    store.accept(['marketing']);
    expect(document.cookie).toContain('ads=x');
    expect(document.cookie).toContain('other=x');
    expect(document.cookie).not.toContain('_stats_A1');
    expect(localStorage.getItem('stats-id')).toBeNull();
    expect(localStorage.getItem('secret-santa-theme')).toBe('gingerbread');
    // Code that already runs can only be stopped by a new page
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('taking it back', () => {
  it('forgets the answer and asks again', async () => {
    const store = visit();
    store.accept(['marketing']);
    await store.withdraw();
    expect(store).toMatchObject({ isOpen: true, isDecided: false });
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('keeps the answer if the cookies could not be removed', async () => {
    const store = visit();
    store.accept();
    store.onWithdraw = async () => false;
    await store.withdraw();
    expect(store.isDecided).toBe(true);
    expect(store.isOpen).toBe(false);
  });
});

describe('the policy', () => {
  it('has its own address and opens with it', () => {
    history.replaceState(null, '', '/hr/gingerbread/#cookies');
    const store = visit();
    expect(store.showsPolicy).toBe(true);
    store.closePolicy();
    expect(store.showsPolicy).toBe(false);
    expect(location.pathname + location.hash).toBe('/hr/gingerbread/');
  });

  it('is a different page than the privacy notice', () => {
    history.replaceState(null, '', '/hr/gingerbread/#privacy');
    const store = visit();
    expect(store.page).toBe('privacy');
    expect(store.showsPolicy).toBe(true);
    store.openPolicy();
    expect([store.page, location.hash]).toEqual(['cookies', '#cookies']);
    store.openPolicy('privacy');
    expect([store.page, location.hash]).toEqual(['privacy', '#privacy']);
    store.closePolicy();
    expect([store.page, location.hash]).toEqual([null, '']);
  });

  it('closes with the back button', () => {
    const store = visit();
    store.openPolicy();
    expect(location.hash).toBe('#cookies');
    expect(store.showsPolicy).toBe(true);
    history.replaceState(null, '', '/');
    window.dispatchEvent(new Event('hashchange'));
    expect(store.showsPolicy).toBe(false);
  });
});
