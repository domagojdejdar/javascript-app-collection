import { describe, expect, it } from 'vitest';
import { decodeMatch, type MatchLink } from '../../src/shared/match-link';
import { matchMail } from '../src/mail/match-mail';
import { buildMessage } from '../src/mail/message';

const link: MatchLink = {
  giver: 'Đurđa',
  receiver: 'Željko',
  draw: 'Ured 2026',
  version: 1,
  language: 'en',
};
const write = (changes: Partial<MatchLink> = {}, replacesEarlier = false) =>
  matchMail({
    to: 'durda@example.com',
    replyTo: 'host@example.com',
    link: { ...link, ...changes },
    pageUrl: 'https://match.test/',
    theme: 'gingerbread',
    replacesEarlier,
  });
const decodeParts = (message: string) =>
  [...message.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n--/g)].map((part) =>
    new TextDecoder().decode(
      Uint8Array.from(atob(part[1].replace(/\s/g, '')), (c) => c.charCodeAt(0))
    )
  );

describe('email with a match', () => {
  it.each(['en', 'de', 'hr'] as const)(
    'never names the match: %s',
    (language) => {
      const mail = write({ language, version: 2 }, true);
      const message = buildMessage(
        mail,
        { name: 'Secret Santa', address: 'sender@example.com' },
        'id',
        new Date()
      );
      const parts = decodeParts(message);
      expect(parts).toHaveLength(2);
      const all = [
        mail.subject,
        mail.text,
        mail.html,
        message,
        ...parts,
      ].join();
      expect(all).not.toMatch(/eljko/i);
      for (const part of parts) {
        expect(part).toContain('Đurđa');
        expect(part).toContain('Ured 2026');
      }
      expect(message).toContain('\r\nReply-To: <host@example.com>\r\n');
    }
  );

  it('links to the page with everything it needs', () => {
    const { text, html } = write();
    const [url] = text.match(/https:\S+/)!;
    expect(url.startsWith('https://match.test/en/gingerbread/?myDrawResult=')).toBe(true);
    expect(decodeMatch(url.split('myDrawResult=')[1])).toEqual(link);
    expect(html).toContain(`href="${url}"`);
    expect(html).toContain('See your match');
  });

  it.each(['en', 'de', 'hr'] as const)(
    'links to the privacy notice, without the match: %s',
    (language) => {
      const { text, html } = write({ language });
      const url = `https://match.test/${language}/gingerbread/#privacy`;
      expect(text.trim().endsWith(url)).toBe(true);
      expect(html).toContain(`href="${url}"`);
    }
  );

  it('says which version it is', () => {
    expect(write().subject).toBe('Secret Santa: Ured 2026');
    expect(write({ version: 2 }).subject).toBe(
      'Secret Santa: Ured 2026 (version 2)'
    );
    expect(write({ version: 2 }, true).subject).toBe(
      'Secret Santa: Ured 2026 (version 2, replaces the earlier email)'
    );
    expect(write().text).toContain('version 1');
    expect(write({ version: 2 }, true).text).toContain('replaces');
    expect(write({ version: 2 }).text).not.toContain('replaces');
  });

  it('shows typed text as text', () => {
    const { html } = write({ giver: '<b>"Ana"</b>', draw: 'A & <i>B</i>' });
    expect(html).not.toMatch(/<b>|<i>/);
    expect(html).toContain('&lt;b&gt;&quot;Ana&quot;&lt;/b&gt;');
    expect(html).toContain('A &amp; &lt;i&gt;B&lt;/i&gt;');
  });
});
