import { describe, expect, it } from 'vitest';
import { readRoute, routePath } from '@/shared/route';
import { DEFAULT_THEME, isTheme, THEMES } from '@/shared/themes';

const BASE = '/javascript-app-collection/secret-santa/';

describe('themes', () => {
  it('has eight, starting with the knitted jumper', () => {
    expect(THEMES).toHaveLength(8);
    expect(THEMES[0]).toBe('knitted-jumper');
    expect(DEFAULT_THEME).toBe('knitted-jumper');
    expect(isTheme('gingerbread')).toBe(true);
    for (const other of ['disco', '', null, 3, 'toString']) {
      expect(isTheme(other)).toBe(false);
    }
  });
});

describe('addresses', () => {
  it.each([
    [`${BASE}hr/christmas-post/`, BASE, 'hr', 'christmas-post'],
    [`${BASE}hr/christmas-post/index.html`, BASE, 'hr', 'christmas-post'],
    ['/de', '/', 'de', null],
    ['/', '/', null, null],
    [BASE, BASE, null, null],
    ['/fr/disco/', '/', null, null],
    ['/fr/straw-stars/', '/', null, 'straw-stars'],
    // The folder of the app is not a language
    ['/hr/christmas-post/', BASE, null, null],
  ])('reads %s', (path, base, language, theme) => {
    expect(readRoute(path, base)).toEqual({ language, theme });
  });

  it('writes them', () => {
    expect(routePath(BASE, 'en', 'straw-stars')).toBe(`${BASE}en/straw-stars/`);
    expect(routePath('/', 'hr', 'gingerbread')).toBe('/hr/gingerbread/');
  });
});
