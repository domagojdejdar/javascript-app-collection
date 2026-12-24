import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { buildPage } from '../../page-parts';

const source = readFileSync('index.html', 'utf8');
const times = (text: string, part: string) => text.split(part).length - 1;

describe('page of each version', () => {
  it('leaves everything out of the free version', () => {
    const page = buildPage(source, false);
    expect(page).not.toMatch(
      /full:|type="email"|\$store\.(lists|access|emails)/
    );
    expect(page).toContain('<div id="app" x-data="pageContainer"');
  });

  it('puts each part into the full version once', () => {
    const page = buildPage(source, true);
    expect(page).not.toContain('<!-- full:');
    for (const id of [
      'access-password',
      'list-bar',
      'person-email-input',
      'send-emails',
    ]) {
      expect(times(page, `id="${id}"`), id).toBe(1);
    }
    expect(times(page, 'x-data="personEditor(participant)"')).toBe(1);
    expect(times(page, '<div id="app"')).toBe(1);
  });

  it('can mark the name and the address field in both forms', () => {
    const page = buildPage(source, true);
    for (const field of ['name', 'email']) {
      const mark = `:class="{ 'field-wrong': isWrong('${field}') }"`;
      expect(times(page, mark), field).toBe(2);
      expect(times(page, `:aria-invalid="isWrong('${field}')"`)).toBe(2);
    }
  });

  it('has the cookie banner and policy in both versions', () => {
    for (const isFull of [true, false]) {
      const page = buildPage(source, isFull);
      expect(page).not.toContain('<!-- part:');
      expect(times(page, 'id="cookie-banner"')).toBe(1);
      expect(times(page, 'id="cookie-policy"')).toBe(1);
      expect(page).toContain('$store.consent.openPolicy()');
      expect(times(page, 'id="privacy-notice"')).toBe(1);
      // In the menu, and next to the sign-in form
      expect(times(page, "$store.consent.openPolicy('privacy')")).toBe(
        isFull ? 2 : 1
      );
    }
  });

  it('can say in both versions that the theme did not load', () => {
    for (const isFull of [true, false]) {
      expect(times(buildPage(source, isFull), 'id="theme-missing"')).toBe(1);
    }
  });

  it('switches every sign-in form off until cookies are accepted', () => {
    const forms = buildPage(source, true)
      .split('<form ')
      .filter((form) => /^[^>]*\$store\.access\./.test(form));
    expect(forms).toHaveLength(3);
    for (const form of forms) {
      expect(form).toContain('<fieldset :disabled="$store.access.needsCookies"');
    }
  });

  it('stops if a part is missing', () => {
    expect(() => buildPage('<!-- full:nothing -->', true)).toThrow();
  });
});
