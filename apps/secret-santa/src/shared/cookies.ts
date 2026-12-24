/**
 * Every cookie and every value this website keeps in a browser. The cookie
 * policy is made from this list. Read "Cookies" in CLAUDE.md before changing it.
 */
export type OptionalCategory = 'statistics' | 'marketing';
export type Category = 'necessary' | OptionalCategory;

export interface StoredItem {
  /** May end with * for names that are only partly known */
  name: string;
  kind: 'cookie' | 'local' | 'session';
  category: Category;
  versions: ('free' | 'full')[];
  /** Its purpose, in cookies.purposes of the translations */
  text:
    | 'gate'
    | 'session'
    | 'openList'
    | 'consent'
    | 'language'
    | 'theme'
    | 'settings'
    | 'draw';
  /** 'kept' stays until it is deleted, 'tab' until the tab is closed */
  duration: { days: number } | 'tab' | 'kept';
}

/** The day the policy last changed. Everyone is asked again after a change. */
export const POLICY_CHANGED = '2026-12-24';

const inBrowser = (
  name: string,
  text: StoredItem['text'],
  versions: StoredItem['versions'] = ['free', 'full']
): StoredItem => ({
  name,
  kind: 'local',
  category: 'necessary',
  versions,
  text,
  duration: 'kept',
});

export const COOKIES: StoredItem[] = [
  {
    name: '__Host-gate',
    kind: 'cookie',
    category: 'necessary',
    versions: ['full'],
    text: 'gate',
    duration: { days: 30 },
  },
  {
    name: '__Host-session',
    kind: 'cookie',
    category: 'necessary',
    versions: ['full'],
    text: 'session',
    duration: { days: 7 },
  },
  {
    name: 'secret-santa-open-list',
    kind: 'session',
    category: 'necessary',
    versions: ['full'],
    text: 'openList',
    duration: 'tab',
  },
  inBrowser('secret-santa-consent', 'consent'),
  inBrowser('secret-santa-language', 'language'),
  inBrowser('secret-santa-theme', 'theme'),
  inBrowser('secret-santa-config', 'settings'),
  inBrowser('secret-santa-participants', 'draw', ['free']),
  inBrowser('secret-santa-groups', 'draw', ['free']),
  inBrowser('secret-santa-current-list', 'draw', ['free']),
  inBrowser('secret-santa-history', 'draw', ['free']),
  inBrowser('secret-santa-draw-meta', 'draw', ['free']),
  inBrowser('secret-santa-draw-versions', 'draw', ['free']),
];
