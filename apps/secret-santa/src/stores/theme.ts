/**
 * Alpine.js store for the look of the app
 */
import { DEFAULT_THEME, isTheme, THEMES, type ThemeId } from '@/shared/themes';
import { loadStyle } from '@/themes';
import { currentRoute, showInAddress } from '@/utils/address';

export const THEME_KEY = 'secret-santa-theme';

function savedTheme(): ThemeId | null {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return isTheme(saved) ? saved : null;
  } catch {
    return null;
  }
}

function saveInBrowser(theme: ThemeId): boolean {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // It still counts for this visit
  }
  return true;
}

export const startTheme = (): ThemeId =>
  currentRoute().theme ?? savedTheme() ?? DEFAULT_THEME;

export default () => ({
  current: null as ThemeId | null,
  options: THEMES,
  failed: false,
  /** Tells late answers apart */
  turn: 0,
  /** Replaced while a list with its own theme is open */
  saveChoice: null as ((theme: ThemeId) => Promise<boolean>) | null,

  get error(): string | null {
    return this.failed
      ? (window as any).Alpine.store('i18n').t('theme.loadFailed')
      : null;
  },

  /** Before the page is shown */
  async start(): Promise<void> {
    const theme = startTheme();
    if (document.querySelector(`[data-theme-style="${theme}"]`)) {
      this.apply(theme);
    } else {
      await this.show(theme);
    }
  },

  /** What this browser would use without a list */
  ownTheme: (): ThemeId => savedTheme() ?? DEFAULT_THEME,

  /**
   * Change the look without saving it
   * @returns false if it failed or something else was chosen meanwhile
   */
  async show(theme: ThemeId): Promise<boolean> {
    const turn = ++this.turn;
    this.failed = false;
    if (theme === this.current) return true;
    try {
      const style = await loadStyle(theme);
      if (turn !== this.turn) {
        style.remove();
        return false;
      }
    } catch {
      if (turn === this.turn) this.failed = true;
      return false;
    }
    this.apply(theme);
    return true;
  },

  apply(theme: ThemeId): void {
    this.current = theme;
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('[data-theme-style]').forEach((style) => {
      if (style.getAttribute('data-theme-style') !== theme) style.remove();
    });
    showInAddress(theme);
  },

  async choose(theme: ThemeId): Promise<void> {
    const before = this.current;
    if (!(await this.show(theme))) return;
    const { turn } = this;
    const isSaved = this.saveChoice
      ? await this.saveChoice(theme)
      : saveInBrowser(theme);
    if (!isSaved && turn === this.turn && before) await this.show(before);
  },
});
