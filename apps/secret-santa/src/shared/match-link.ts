/**
 * The value of ?myDrawResult= in a "See your match" link. It is encoded so that nobody
 * reads the match by accident. It is not encrypted.
 */
import { routePath } from './route';
import type { ThemeId } from './themes';

export interface MatchLink {
  giver: string;
  receiver: string;
  draw: string;
  version: number;
  language: 'en' | 'de' | 'hr';
}

/** Named, so the website can get other pages and parameters later */
export const MATCH_PARAMETER = 'myDrawResult';

const MAX_LENGTH = 2000;

export function encodeMatch(match: MatchLink): string {
  const { giver, receiver, draw, version, language } = match;
  const bytes = new TextEncoder().encode(
    JSON.stringify([giver, receiver, draw, version, language])
  );
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** The link for the email. The theme is only in the path, not in the value. */
export function matchUrl(
  pageUrl: string,
  match: MatchLink,
  theme: ThemeId
): string {
  const url = new URL(pageUrl);
  const base = url.pathname.replace(/\/?$/, '/');
  url.pathname = routePath(base, match.language, theme);
  url.searchParams.set(MATCH_PARAMETER, encodeMatch(match));
  return url.href;
}

/** The notice is part of the match page, so the link needs no match */
export function privacyUrl(
  pageUrl: string,
  language: MatchLink['language'],
  theme: ThemeId
): string {
  const url = new URL(pageUrl);
  const base = url.pathname.replace(/\/?$/, '/');
  url.pathname = routePath(base, language, theme);
  url.hash = 'privacy';
  return url.href;
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= max;

/** Null if the link is damaged in any way */
export function decodeMatch(text: string): MatchLink | null {
  if (text.length > MAX_LENGTH) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (letter) => letter.charCodeAt(0));
    const parts: unknown = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    );
    if (!Array.isArray(parts)) return null;
    const [giver, receiver, draw, version, language] = parts;
    const isValid =
      isText(giver, 50) &&
      isText(receiver, 50) &&
      isText(draw, 60) &&
      Number.isSafeInteger(version) &&
      version >= 1 &&
      ['en', 'de', 'hr'].includes(language);
    return isValid ? { giver, receiver, draw, version, language } : null;
  } catch {
    return null;
  }
}
