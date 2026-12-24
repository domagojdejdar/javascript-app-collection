/**
 * Keeps the cookie policy honest. If one of these fails, read "Cookies" in
 * CLAUDE.md before changing the test.
 */
import { createHash } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import de from '@/i18n/de';
import en from '@/i18n/en';
import hr from '@/i18n/hr';
import { COOKIES, POLICY_CHANGED } from '@/shared/cookies';

const read = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|html)$/.test(file))
    .map((file) => ({
      file: join(folder, file),
      text: readFileSync(join(folder, file), 'utf8'),
    }));
const app = [
  ...read('src'),
  ...read('match'),
  { file: 'index.html', text: readFileSync('index.html', 'utf8') },
];
const worker = read('worker/src');
const namesOf = (isCookie: boolean) =>
  COOKIES.filter(({ kind }) => (kind === 'cookie') === isCookie)
    .map(({ name }) => name)
    .sort();

describe('the list of cookies', () => {
  it('has every cookie of the backend, with its real duration', () => {
    const setters = worker.filter(({ text }) =>
      /\bsetCookie\(|Set-Cookie/.test(text.replace(/^import.*$/gm, ''))
    );
    const found = setters.flatMap(({ file, text }) => {
      if (/cookies\.ts$|index\.ts$|login\.ts$/.test(file)) return [];
      const name = text.match(/const COOKIE = '([\w-]+)'/)?.[1];
      const days = text.match(/MAX_AGE_SECONDS = (\d+) \* 24 \* 60 \* 60/)?.[1];
      expect(name, `${file} sets a cookie without a COOKIE name`).toBeTruthy();
      return [[`__Host-${name}`, { days: Number(days) }]];
    });
    expect(Object.fromEntries(found)).toEqual(
      Object.fromEntries(
        COOKIES.filter(({ kind }) => kind === 'cookie').map((c) => [
          c.name,
          c.duration,
        ])
      )
    );
  });

  it('has every value stored in the browser', () => {
    const keys = app
      .filter(({ file }) => !file.endsWith('cookies.ts'))
      .flatMap(
        ({ text }) => text.match(/(?<=')secret-santa-[\w-]+(?=')/g) ?? []
      );
    expect([...new Set(keys)].sort()).toEqual(namesOf(false));
    for (const { file, text } of app) {
      expect(text, `${file}: use a named key`).not.toMatch(
        /Storage\.setItem\(\s*['"`]/
      );
      if (!file.endsWith('stores/consent.ts')) {
        expect(text, `${file}: ask the consent store`).not.toMatch(
          /document\.cookie|indexedDB|cookieStore/
        );
      }
    }
  });

  it('explains each one in every language', () => {
    for (const texts of [en, de, hr]) {
      for (const { text } of COOKIES) {
        expect(texts.cookies.purposes[text]).toBeTruthy();
      }
    }
  });

  it('is only changed together with the policy and its date', () => {
    const policy = [COOKIES, en.cookies, de.cookies, hr.cookies];
    const fingerprint = createHash('sha256')
      .update(JSON.stringify(policy))
      .digest('hex')
      .slice(0, 12);
    expect({ changed: POLICY_CHANGED, fingerprint }).toEqual({
      changed: '2026-12-24',
      fingerprint: '0e7bddcefb19',
    });
  });
});
