import { readFileSync } from 'fs';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  decodeMatch,
  encodeMatch,
  matchUrl,
  type MatchLink,
} from '@/shared/match-link';
import { showPage } from '../../match/page';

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
    expect(matchUrl(PAGE, match)).toBe(
      `${PAGE}?myDrawResult=${encodeMatch(match)}`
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
    show(matchUrl(PAGE, match));
    expect(root().textContent).toContain('Office 2026');
    expect(root().textContent).toContain('Version 2');
    expect(root().textContent).toContain('Đurđa');
    expect(document.documentElement.outerHTML).not.toContain('Željko');
    reveal();
    expect(root().textContent).toContain('Željko');
    expect(root().querySelector('button')).toBeNull();
  });

  it('finds the match among other parameters', () => {
    const url = new URL(matchUrl(PAGE, match));
    show(`${PAGE}?utm_source=mail&${url.search.slice(1)}&page=2#top`);
    reveal();
    expect(root().textContent).toContain('Željko');
  });

  it('hides the match again when the link changes', () => {
    show(matchUrl(PAGE, match));
    reveal();
    show(matchUrl(PAGE, { ...match, receiver: 'Marta' }));
    expect(root().textContent).not.toMatch(/Željko|Marta/);
    reveal();
    expect(root().textContent).toContain('Marta');
  });

  it('shows names as text, never as HTML', () => {
    const receiver = '<img src=x onerror=alert(1)>';
    show(matchUrl(PAGE, { ...match, receiver, draw: '<b>Office</b>' }));
    reveal();
    expect(root().querySelector('img, b')).toBeNull();
    expect(root().textContent).toContain(receiver);
  });

  it.each([
    ['de', 'Hallo Đurđa'],
    ['hr', 'Bok, Đurđa'],
  ] as const)('speaks the language of the draw: %s', (language, greeting) => {
    show(matchUrl(PAGE, { ...match, language }));
    expect(root().textContent).toContain(greeting);
    expect(document.documentElement.lang).toBe(language);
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
