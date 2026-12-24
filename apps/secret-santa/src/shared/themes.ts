/** The names are also used in addresses. The first one is the default. */
export const THEMES = [
  'knitted-jumper',
  'christmas-post',
  'wrapping-paper',
  'gingerbread',
  'northern-lights',
  'advent-calendar',
  'glass-baubles',
  'straw-stars',
] as const;

export type ThemeId = (typeof THEMES)[number];
export const DEFAULT_THEME: ThemeId = THEMES[0];

export const isTheme = (value: unknown): value is ThemeId =>
  (THEMES as readonly unknown[]).includes(value);
