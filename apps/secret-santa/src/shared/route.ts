/**
 * Every language and theme has its own address: <base>/<language>/<theme>/
 */
import { isTheme, type ThemeId } from './themes';

export const LANGUAGE_CODES = ['en', 'de', 'hr'] as const;
export type Language = (typeof LANGUAGE_CODES)[number];

export const isLanguage = (value: unknown): value is Language =>
  (LANGUAGE_CODES as readonly unknown[]).includes(value);

/** Null for each part that is missing or unknown */
export function readRoute(
  path: string,
  base: string
): { language: Language | null; theme: ThemeId | null } {
  const [language, theme] = path.startsWith(base)
    ? path.slice(base.length).split('/')
    : [];
  return {
    language: isLanguage(language) ? language : null,
    theme: isTheme(theme) ? theme : null,
  };
}

export const routePath = (base: string, language: Language, theme: ThemeId) =>
  `${base}${language}/${theme}/`;
