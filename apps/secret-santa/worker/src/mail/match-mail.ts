/**
 * The email with the button to a match. The match itself is only inside the
 * encoded link, because Gmail keeps a readable copy of every sent email.
 */
import de from '../../../src/i18n/privacy/de';
import en from '../../../src/i18n/privacy/en';
import hr from '../../../src/i18n/privacy/hr';
import {
  matchUrl,
  privacyUrl,
  type MatchLink,
} from '../../../src/shared/match-link';
import type { ThemeId } from '../../../src/shared/themes';
import type { Mail } from './message';

const privacyTitles = { en: en.title, de: de.title, hr: hr.title };

const texts = {
  en: {
    version: (n: number) => `version ${n}`,
    replaces: 'replaces the earlier email',
    hello: (name: string) => `Hi ${name}!`,
    ready: (draw: string, version: string) =>
      `Names have been drawn for "${draw}" (${version}).`,
    old: 'This replaces the earlier email. Your match may have changed, so please ignore the old one.',
    careful: 'Open this when nobody else can see your screen.',
    button: 'See your match',
  },
  de: {
    version: (n: number) => `Version ${n}`,
    replaces: 'ersetzt die frühere E-Mail',
    hello: (name: string) => `Hallo ${name}!`,
    ready: (draw: string, version: string) =>
      `Die Namen für „${draw}“ (${version}) wurden ausgelost.`,
    old: 'Diese E-Mail ersetzt die frühere. Ihre Auslosung kann sich geändert haben, bitte ignorieren Sie die alte.',
    careful: 'Öffnen Sie sie, wenn niemand auf Ihren Bildschirm schaut.',
    button: 'Auslosung ansehen',
  },
  hr: {
    version: (n: number) => `verzija ${n}`,
    replaces: 'zamjenjuje raniju poruku',
    hello: (name: string) => `Bok, ${name}!`,
    ready: (draw: string, version: string) =>
      `Imena za „${draw}” (${version}) su izvučena.`,
    old: 'Ova poruka zamjenjuje raniju. Ime koje ste izvukli možda se promijenilo, pa staru poruku zanemarite.',
    careful: 'Otvorite kada nitko drugi ne vidi vaš zaslon.',
    button: 'Pogledajte koga ste izvukli',
  },
};

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (letter) => ESCAPED[letter]);

export function matchMail({
  to,
  replyTo,
  link,
  pageUrl,
  theme,
  replacesEarlier,
}: {
  to: string;
  replyTo: string;
  link: MatchLink;
  pageUrl: string;
  theme: ThemeId;
  replacesEarlier: boolean;
}): Mail {
  const text = texts[link.language];
  const version = text.version(link.version);
  const note = [version, ...(replacesEarlier ? [text.replaces] : [])];
  const url = matchUrl(pageUrl, link, theme);
  const privacy = {
    title: privacyTitles[link.language],
    url: privacyUrl(pageUrl, link.language, theme),
  };
  const lines = [
    text.hello(link.giver),
    text.ready(link.draw, version),
    ...(replacesEarlier ? [text.old] : []),
    text.careful,
  ];

  return {
    to,
    replyTo,
    subject: `Secret Santa: ${link.draw}${
      link.version > 1 ? ` (${note.join(', ')})` : ''
    }`,
    text: `${lines.join('\n\n')}\n\n${text.button}:\n${url}\n\n${privacy.title}:\n${privacy.url}\n`,
    html: `<div style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#1f2937">${lines
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join(
        ''
      )}<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#c41e3a;color:#ffffff;font-weight:bold;text-decoration:none">${text.button}</a></p><p style="margin-top:32px;font-size:14px"><a href="${escapeHtml(privacy.url)}" style="color:#4b5563">${privacy.title}</a></p></div>`,
  };
}
