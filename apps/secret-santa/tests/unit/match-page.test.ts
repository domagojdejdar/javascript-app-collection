import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import de from '@/i18n/de';
import en from '@/i18n/en';
import hr from '@/i18n/hr';
import {
  decodeMatch,
  encodeMatch,
  matchUrl,
  type MatchLink,
} from '@/shared/match-link';
import { THEMES } from '@/shared/themes';
import { showPage } from '../../match/page';
import { contrast } from './contrast';

const PAGE = 'https://match.test/';
const match: MatchLink = {
  giver: 'Đurđa',
  receiver: 'Željko',
  draw: 'Office 2026',
  version: 2,
  language: 'en',
};
const encodeAny = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

describe('match link', () => {
  it('keeps every letter and hides the names from a quick look', () => {
    const text = encodeMatch(match);
    expect(decodeMatch(text)).toEqual(match);
    expect(text).toMatch(/^[\w-]+$/);
    expect(text).not.toMatch(/eljko|ur.a|Office/);
  });

  it('puts the match into a named query parameter', () => {
    expect(matchUrl(PAGE, match, 'gingerbread')).toBe(
      `${PAGE}en/gingerbread/?myDrawResult=${encodeMatch(match)}`
    );
    const german = { ...match, language: 'de' } as const;
    expect(matchUrl('https://a.test/wichteln', german, 'straw-stars')).toBe(
      `https://a.test/wichteln/de/straw-stars/?myDrawResult=${encodeMatch(german)}`
    );
  });

  it.each([
    ['nothing', ''],
    ['cut off', encodeMatch(match).slice(0, -12)],
    ['not base64', '%%%'],
    ['not JSON', Buffer.from('hello').toString('base64url')],
    ['null', encodeAny(null)],
    ['a missing name', encodeAny(['Ana', undefined, 'Office', 1, 'en'])],
    ['an empty name', encodeAny(['Ana', ' ', 'Office', 1, 'en'])],
    ['a long name', encodeAny(['Ana', 'x'.repeat(51), 'Office', 1, 'en'])],
    ['a long draw name', encodeAny(['Ana', 'Ivan', 'x'.repeat(61), 1, 'en'])],
    ['version 0', encodeAny(['Ana', 'Ivan', 'Office', 0, 'en'])],
    ['half a version', encodeAny(['Ana', 'Ivan', 'Office', 1.5, 'en'])],
    ['another language', encodeAny(['Ana', 'Ivan', 'Office', 1, 'fr'])],
    ['too much text', 'a'.repeat(2001)],
  ])('refuses %s', (_name, text) => {
    expect(decodeMatch(text)).toBeNull();
  });
});

describe('match page', () => {
  const root = () => document.querySelector('main')!;
  const show = (url: string) =>
    showPage(document, new URL(url).search, 'en-US');
  const reveal = () => root().querySelector('button')!.click();

  beforeEach(() => {
    const page = readFileSync('match/index.html', 'utf8');
    document.body.innerHTML = page.match(/<body>([\s\S]*?)<script/)![1];
  });

  it('shows the match only after Reveal', () => {
    show(matchUrl(PAGE, match, 'gingerbread'));
    expect(root().textContent).toContain('Office 2026');
    expect(root().textContent).toContain('Version 2');
    expect(root().textContent).toContain('Đurđa');
    expect(document.documentElement.outerHTML).not.toContain('Željko');
    reveal();
    expect(root().textContent).toContain('Željko');
    expect(root().querySelector('.reveal')!.className).toContain('is-open');
  });

  it('can hide the match again', () => {
    show(matchUrl(PAGE, match, 'gingerbread'));
    reveal();
    expect(root().querySelector('button')!.textContent).toBe('Hide it again');
    reveal();
    expect(document.documentElement.outerHTML).not.toContain('Željko');
    expect(root().querySelector('button')!.textContent).toBe('Reveal my match');
    reveal();
    expect(root().textContent).toContain('Željko');
  });

  it('still opens links from before there were themes', () => {
    show(`${PAGE}?myDrawResult=${encodeMatch(match)}`);
    reveal();
    expect(root().textContent).toContain('Željko');
  });

  it('gives long names smaller letters', () => {
    const size = (receiver: string) => {
      show(matchUrl(PAGE, { ...match, receiver }, 'gingerbread'));
      reveal();
      return root().querySelector('.receiver')!.className;
    };
    expect(size('Ana')).toBe('receiver');
    expect(size('Marija Magdalena')).toBe('receiver is-long');
    expect(size('x'.repeat(50))).toBe('receiver is-longest');
  });

  it('finds the match among other parameters', () => {
    const url = new URL(matchUrl(PAGE, match, 'gingerbread'));
    show(`${PAGE}?utm_source=mail&${url.search.slice(1)}&page=2#top`);
    reveal();
    expect(root().textContent).toContain('Željko');
  });

  it('hides the match again when the link changes', () => {
    show(matchUrl(PAGE, match, 'gingerbread'));
    reveal();
    show(matchUrl(PAGE, { ...match, receiver: 'Marta' }, 'gingerbread'));
    expect(root().textContent).not.toMatch(/Željko|Marta/);
    reveal();
    expect(root().textContent).toContain('Marta');
  });

  it('shows names as text, never as HTML', () => {
    const receiver = '<img src=x onerror=alert(1)>';
    show(
      matchUrl(
        PAGE,
        { ...match, receiver, draw: '<b>Office</b>' },
        'gingerbread'
      )
    );
    reveal();
    expect(root().querySelector('img, b')).toBeNull();
    expect(root().textContent).toContain(receiver);
  });

  it.each([
    ['de', 'Hallo Đurđa'],
    ['hr', 'Bok, Đurđa'],
  ] as const)('speaks the language of the draw: %s', (language, greeting) => {
    show(matchUrl(PAGE, { ...match, language }, 'gingerbread'));
    expect(root().textContent).toContain(greeting);
    expect(document.documentElement.lang).toBe(language);
  });

  it('prefers the language of the address to the one in the link', () => {
    showPage(document, `?myDrawResult=${encodeMatch(match)}`, 'de-AT', 'hr');
    expect(root().textContent).toContain('Bok, Đurđa');
    expect(document.documentElement.lang).toBe('hr');
  });

  const picker = () =>
    [...document.querySelectorAll<HTMLButtonElement>('.language')].map(
      (button) => [button.textContent, button.getAttribute('aria-pressed')]
    );
  const pick = (code: string) =>
    document.querySelector<HTMLButtonElement>(`.language[lang=${code}]`)!;

  it('can change the language, without showing or hiding the match', () => {
    const chosen: string[] = [];
    const url = `?myDrawResult=${encodeMatch(match)}`;
    showPage(document, url, 'en-US', 'en', (code) => chosen.push(code));
    expect(picker()).toEqual([
      ['EN', 'true'],
      ['HR', 'false'],
      ['DE', 'false'],
    ]);
    pick('hr').focus();
    pick('hr').click();
    expect(root().textContent).toContain('Bok, Đurđa');
    expect(document.documentElement.lang).toBe('hr');
    expect(document.documentElement.outerHTML).not.toContain('Željko');
    expect(document.activeElement).toBe(pick('hr'));
    expect(picker()[1]).toEqual(['HR', 'true']);
    reveal();
    pick('de').click();
    expect(root().textContent).toContain('Željko');
    expect(root().querySelector('.reveal')!.className).toContain('is-open');
    reveal();
    expect(document.documentElement.outerHTML).not.toContain('Željko');
    expect(chosen).toEqual(['hr', 'de']);
    // Opening another link does not add a second one
    show(matchUrl(PAGE, match, 'gingerbread'));
    expect(picker()).toHaveLength(3);
  });

  describe('and the privacy notice', () => {
    const goTo = (hash: string) => {
      history.replaceState(null, '', `/${hash}`);
      window.dispatchEvent(new Event('hashchange'));
    };
    const link = () =>
      document.querySelector<HTMLAnchorElement>('footer a[href="#privacy"]');
    beforeEach(() => () => history.replaceState(null, '', '/'));

    it('opens from the match and leads back to it', () => {
      show(matchUrl(PAGE, match, 'gingerbread'));
      expect(link()!.textContent).toBe('Privacy notice');
      goTo('#privacy');
      const { title, full } = en.privacy;
      expect(root().querySelector('h1')!.textContent).toBe(title);
      for (const { title, text } of Object.values(full)) {
        expect(root().textContent).toContain(title);
        expect(root().textContent).toContain(text);
      }
      expect(root().textContent).toContain('December 24, 2026');
      expect(document.activeElement).toBe(root().querySelector('h1'));
      expect(link()).toBeNull();
      pick('de').click();
      expect(root().textContent).toContain(de.privacy.full.stored.text);
      expect(root().querySelector('button.return')).not.toBeNull();
      goTo('');
      expect(root().textContent).toContain('Hallo Đurđa');
      expect(document.documentElement.outerHTML).not.toContain('Željko');
    });

    it('opens from the email, where there is no match to go back to', () => {
      history.replaceState(null, '', '/#privacy');
      showPage(document, '', 'en-US', 'hr');
      expect(root().textContent).toContain(hr.privacy.full.removal.text);
      expect(root().querySelector('.return')).toBeNull();
    });
  });

  it('can change the language of a damaged link', () => {
    showPage(document, '?myDrawResult=broken', 'en-US', 'hr');
    pick('de').click();
    expect(root().textContent).toContain('unvollständig');
  });

  it('explains a damaged link in the language of its address', () => {
    showPage(document, '?myDrawResult=broken', 'en-US', 'hr');
    expect(root().textContent).toContain('nepotpuna');
  });

  it.each([
    ['en-US', 'incomplete'],
    ['de-AT', 'unvollständig'],
    ['hr', 'nepotpuna'],
    ['fr', 'incomplete'],
  ])('explains a damaged link in the browser language %s', (language, text) => {
    showPage(document, '?myDrawResult=broken', language);
    expect(root().textContent).toContain(text);
    expect(root().querySelector('button')).toBeNull();
  });
});

describe('match page themes', () => {
  it.each(THEMES)('%s has its own reveal and all its pictures', (theme) => {
    const folder = 'match/themes';
    const css = readFileSync(`${folder}/${theme}.css`, 'utf8');
    expect(css).toContain(`@import '../../src/themes/${theme}.css'`);
    expect(css).toContain('.is-open');
    expect(css).not.toMatch(/https?:/);
    for (const [, path] of css.matchAll(/(?:url\(|@import )'([^']+)'/g)) {
      expect(existsSync(resolve(folder, path)), path).toBe(true);
    }
  });

  it.each(THEMES)('%s shows a match that can be read', (theme) => {
    const css = readFileSync(`match/themes/${theme}.css`, 'utf8');
    const card = css.match(/\n\[data-theme\] \.card \{([^}]*)\}/)![1];
    const value = (name: string) =>
      card.match(new RegExp(`(?:^|\\s)${name}: (#[0-9a-f]{6});`))?.[1] ?? '';
    // --card is what is behind the text, also where that is a picture
    expect(contrast(value('--card'), value('color'))).toBeGreaterThan(4.5);
    expect(contrast(value('--card'), value('--match'))).toBeGreaterThan(4.5);
  });

  it('may only load its own files', () => {
    const headers = readFileSync('match/public/_headers', 'utf8');
    expect(headers).toContain("default-src 'none'");
    expect(headers).toContain("font-src 'self'");
    expect(headers).toContain("img-src 'self' data:");
    expect(headers).not.toMatch(/https?:|unsafe|\*\./);
  });
});
