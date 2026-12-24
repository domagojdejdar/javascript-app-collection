import AlpineJs from 'alpinejs';
import { readFileSync } from 'fs';
import { afterEach, beforeEach, expect, it } from 'vitest';
import consentStore from '@/stores/consent';

/** What a screen reader or keyboard meets when the banner opens and closes */
const part = readFileSync('src/parts/cookies.html', 'utf8');
const tick = () => new Promise((done) => setTimeout(done, 40));
// Its types leave out what is used here
const Alpine = AlpineJs as any;
const focused = () => document.activeElement?.id;
const consent = () => Alpine.store('consent');

beforeEach(async () => {
  localStorage.clear();
  history.replaceState(null, '', '/');
  (window as any).Alpine = Alpine;
  Alpine.magic('t', () => (key: string) => key);
  Alpine.store('i18n', { currentLanguage: 'en' });
  document.body.innerHTML = `<h1 id="heading">Santa</h1><button id="open-it">x</button>${part}`;
  Alpine.store('consent', consentStore());
  Alpine.initTree(document.body);
  await tick();
});
afterEach(() => Alpine.destroyTree(document.body));

it('goes to the banner, and to the page after an answer', async () => {
  expect(focused()).toBe('cookie-banner-title');
  const banner = document.querySelector('#cookie-banner')!;
  expect(banner.getAttribute('role')).toBe('dialog');
  expect(banner.getAttribute('aria-describedby')).toBe('cookie-banner-text');
  expect(document.querySelector('#cookie-banner-text')).not.toBeNull();
  consent().accept();
  await tick();
  expect(focused()).toBe('heading');
});

it('returns to the button that opened it', async () => {
  consent().accept();
  await tick();
  document.querySelector<HTMLElement>('#open-it')!.focus();
  consent().open();
  await tick();
  expect(focused()).toBe('cookie-banner-title');
  consent().later();
  await tick();
  expect(focused()).toBe('open-it');
});
