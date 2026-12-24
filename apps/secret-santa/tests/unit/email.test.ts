import { describe, expect, it } from 'vitest';
import { cleanEmail } from '@/shared/email';
import { nameKey, validateListName } from '@/shared/rules';

describe('shared rules', () => {
  it('trims addresses and stores them in lower case', () => {
    expect(cleanEmail(' Ana@Example.COM ')).toBe('ana@example.com');
  });

  it.each([
    'a@b',
    'a b@c.de',
    '',
    'ana@example..com',
    `${'a'.repeat(243)}@example.com`,
    null,
    5,
  ])('refuses %j as an address', (value) => {
    expect(cleanEmail(value)).toBeNull();
  });

  it('gives names that look the same the same key', () => {
    expect(nameKey(' ČAJ ')).toBe(nameKey('c\u030Caj'));
  });

  it('asks for a list name of 2 to 60 characters', () => {
    expect(validateListName('Office 2026').isValid).toBe(true);
    for (const name of [' a ', 'a'.repeat(61), 'Of\nfice']) {
      expect(validateListName(name)).toMatchObject({
        isValid: false,
        errorKey: 'lists.nameRequired',
      });
    }
  });
});
