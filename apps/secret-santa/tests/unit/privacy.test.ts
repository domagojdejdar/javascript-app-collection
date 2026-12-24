/**
 * Keeps the privacy notice honest. If one of these fails, read "Privacy
 * notice" in CLAUDE.md before changing the test.
 */
import { createHash } from 'crypto';
import { readdirSync, readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import de from '@/i18n/de';
import en from '@/i18n/en';
import hr from '@/i18n/hr';
import { PRIVACY_CHANGED, PRIVACY_SECTIONS } from '@/shared/privacy';

const languages = { en, de, hr };

describe('the privacy notice', () => {
  it.each(['en', 'de', 'hr'] as const)('is complete in %s', (language) => {
    const { privacy } = languages[language];
    for (const version of ['free', 'full'] as const) {
      expect(Object.keys(privacy[version])).toEqual(PRIVACY_SECTIONS[version]);
      for (const { title, text } of Object.values(privacy[version])) {
        expect(title && text).toBeTruthy();
      }
    }
    // Both get data, so they are named
    expect(JSON.stringify(privacy.full)).toMatch(/Cloudflare.*Google/);
    expect(JSON.stringify(privacy)).not.toContain('@');
  });

  it('is checked whenever the database changes', () => {
    const migrations = readdirSync('worker/migrations')
      .sort()
      .map((file) => readFileSync(`worker/migrations/${file}`, 'utf8'))
      .join('\n')
      .replace(/--.*$/gm, '');
    const fingerprint = createHash('sha256')
      .update(migrations.replace(/\s+/g, ' '))
      .digest('hex')
      .slice(0, 12);
    expect({ changed: PRIVACY_CHANGED, fingerprint }).toEqual({
      changed: '2026-12-24',
      fingerprint: '1ec49f2b2c2b',
    });
  });
});
