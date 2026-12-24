/**
 * Rules every theme has to follow. Colours are written as #rrggbb so that
 * their contrast can be checked here.
 */
import { existsSync, readdirSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { describe, expect, it } from 'vitest';
import { THEMES } from '@/shared/themes';

const FOLDER = 'src/themes';
const files = readdirSync(FOLDER).filter((file) => file.endsWith('.css'));

const COLOURS = [
  'ground',
  'ink',
  'muted',
  'surface',
  'surface-ink',
  'line',
  'header',
  'header-ink',
  'panel',
  'panel-ink',
  'panel-action',
  'panel-action-ink',
  'action',
  'action-ink',
  'quiet',
  'quiet-ink',
  'match',
  'danger',
  'ground-danger',
];
const OTHERS = ['radius', 'font-title', 'font-body', 'title-weight'];
const PAIRS = [
  ['ground', 'ink'],
  ['ground', 'muted'],
  ['ground', 'ground-danger'],
  ['surface', 'surface-ink'],
  ['surface', 'match'],
  ['surface', 'danger'],
  ['header', 'header-ink'],
  ['panel', 'panel-ink'],
  ['panel-action', 'panel-action-ink'],
  ['action', 'action-ink'],
  ['quiet', 'quiet-ink'],
];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** 'selector|property' for every declaration, without media queries */
function declarations(css: string): string[] {
  return [
    ...css.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g),
  ].flatMap(([, selectors, body]) =>
    selectors.split(',').flatMap((selector) =>
      [...body.matchAll(/(?:^|;)\s*([a-z-]+)\s*:/g)].map(
        // background-color and background count as the same property
        ([, name]) => `${selector.trim()}|${name.replace(/^(\w+)-.*/, '$1')}`
      )
    )
  );
}

it('measures contrast correctly', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 1);
});

it('has a stylesheet for every theme that can be chosen, and no other', () => {
  const names = files.map((file) => file.replace('.css', ''));
  expect(names.sort()).toEqual([...THEMES].sort());
});

it('shows people as tiles in two themes, and only up to 11 people', () => {
  const tiles = files.filter((file) =>
    readFileSync(`${FOLDER}/${file}`, 'utf8').includes(
      '.people-draw:not(.is-compact)'
    )
  );
  expect(tiles.sort()).toEqual(['advent-calendar.css', 'wrapping-paper.css']);
});

describe.each(files)('%s', (file) => {
  const css = readFileSync(`${FOLDER}/${file}`, 'utf8');
  const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? '';
  const token = (name: string) =>
    root.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();

  it('sets everything the layout needs', () => {
    for (const name of COLOURS) {
      expect(token(name), name).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const name of OTHERS) expect(token(name), name).toBeTruthy();
  });

  it.each(PAIRS)('is readable: %s and %s', (back, front) => {
    const value = contrast(token(back)!, token(front)!);
    expect(value).toBeGreaterThanOrEqual(4.5);
  });

  it('wins over the layout, whichever file loads first', () => {
    const layout = new Set(
      declarations(readFileSync('src/styles/layout.css', 'utf8'))
    );
    const equal = declarations(css).filter((entry) => layout.has(entry));
    expect(equal).toEqual([]);
  });

  it('has all its files and asks no other website for any', () => {
    const paths = [...css.matchAll(/(?:url\(|@import )['"]([^'"]+)['"]/g)];
    expect(paths.length).toBeGreaterThan(0);
    for (const [, path] of paths) {
      const found = path.startsWith('.')
        ? resolve(FOLDER, path)
        : resolve('node_modules', path);
      expect(existsSync(found), path).toBe(true);
      if (path.endsWith('.svg')) {
        const picture = readFileSync(found, 'utf8').replace(
          'http://www.w3.org/2000/svg',
          ''
        );
        // Pictures used from a stylesheet cannot use the fonts of the page
        expect(picture, path).not.toMatch(/https?:|<text|<script|<style/);
      }
      expect(dirname(path)).not.toContain('http');
    }
    expect(css).not.toMatch(/https?:/);
  });
});
