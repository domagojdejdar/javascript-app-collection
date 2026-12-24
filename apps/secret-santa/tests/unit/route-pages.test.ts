import { describe, expect, it } from 'vitest';
import { routePages } from '../../route-pages';

const html =
  '<!doctype html>\n<html lang="en">\n<head><title>Old</title></head><body></body></html>';
const titles = { en: 'Secret Santa', de: 'Wichteln', hr: 'Tajni & Djed' };

describe('a page for every language and theme', () => {
  const pages = routePages(html, titles, {
    gingerbread: '/assets/gingerbread-abc.css',
  });
  const find = (name: string) => pages.find((p) => p.fileName === name)!.html;

  it('makes 24', () => {
    expect(pages).toHaveLength(24);
    expect(new Set(pages.map((p) => p.fileName)).size).toBe(24);
  });

  it('already has the language, title and look in the file', () => {
    const page = find('hr/gingerbread/index.html');
    expect(page).toContain('<html lang="hr" data-theme="gingerbread">');
    expect(page).toContain('<title>Tajni &amp; Djed</title>');
    expect(page).toContain(
      '<link rel="stylesheet" data-theme-style="gingerbread" href="/assets/gingerbread-abc.css">'
    );
    expect(find('de/straw-stars/index.html')).not.toContain('data-theme-style');
  });

  it('stops if the page has no place for them', () => {
    expect(() => routePages('<p>', titles, {})).toThrow();
  });
});
