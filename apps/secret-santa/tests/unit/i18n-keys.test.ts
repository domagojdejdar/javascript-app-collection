import { describe, expect, it } from 'vitest';
import de from '@/i18n/de';
import en from '@/i18n/en';
import hr from '@/i18n/hr';

const keysOf = (value: object, prefix = ''): string[] =>
  Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object' && child !== null
      ? keysOf(child, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );
const english = keysOf(en).sort();

describe('translations', () => {
  it.each([
    ['German', de],
    ['Croatian', hr],
  ])('%s has exactly the same texts as English', (_name, language) => {
    const keys = keysOf(language).sort();
    expect(english.filter((key) => !keys.includes(key))).toEqual([]);
    expect(keys.filter((key) => !english.includes(key))).toEqual([]);
  });

  it('has the draw name and version texts', () => {
    expect(english).toEqual(
      expect.arrayContaining([
        'draw.nameLabel',
        'draw.namePlaceholder',
        'draw.nameRequired',
        'draw.version',
      ])
    );
  });
});
