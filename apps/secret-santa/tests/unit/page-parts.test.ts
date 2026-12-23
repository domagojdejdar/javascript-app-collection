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
      const mark = `:class="{ 'input-error': isWrong('${field}') }"`;
      expect(times(page, mark), field).toBe(2);
      expect(times(page, `:aria-invalid="isWrong('${field}')"`)).toBe(2);
    }
  });

  it('stops if a part is missing', () => {
    expect(() => buildPage('<!-- full:nothing -->', true)).toThrow();
  });
});
