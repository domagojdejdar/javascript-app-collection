/**
 * Alpine.js store for the look of the app
 */
import { DEFAULT_THEME, isTheme, THEMES, type ThemeId } from '@/shared/themes';
import { loadStyle } from '@/themes';
import { hasRules } from '@/utils/style';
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
  /** What went wrong with a choice. Shown in the picker. */
  failure: null as 'loadFailed' | 'saveFailed' | null,
  /** The page should have this look, but it could not be loaded */
  missing: null as ThemeId | null,
  /** The last look that needs no more saving */
  saved: null as ThemeId | null,
  /** Tells late answers apart */
  turn: 0,
  isLoading: false,
  /** The turn that led to what is on the screen */
  shownBy: 0,
  /** The turn whose choice could not be saved */
  refused: null as number | null,
  /** Replaced while a list with its own theme is open */
  saveChoice: null as ((theme: ThemeId) => Promise<boolean>) | null,

  get error(): string | null {
    return this.failure
      ? (window as any).Alpine.store('i18n').t(`theme.${this.failure}`)
      : null;
  },

  /** Before the page is shown */
  async start(): Promise<void> {
    const theme = startTheme();
    const link = document.querySelector<HTMLLinkElement>(
      `[data-theme-style="${theme}"]`
    );
    if (link && hasRules(link)) {
      this.apply(theme);
      this.saved = theme;
      return;
    }
    // Came with the page, but could not be loaded
    link?.remove();
    await this.show(theme);
  },

  /** What this browser would use without a list */
  ownTheme: (): ThemeId => savedTheme() ?? DEFAULT_THEME,

  /** Change the look without saving it */
  async show(theme: ThemeId): Promise<boolean> {
    const isShown = await this.load(theme);
    if (isShown) this.saved = theme;
    return isShown;
  },

  retry(): Promise<boolean> {
    return this.show(this.missing ?? startTheme());
  },

  /** @returns false if it failed or something else was chosen meanwhile */
  async load(theme: ThemeId): Promise<boolean> {
    const turn = ++this.turn;
    this.failure = null;
    this.missing = null;
    this.isLoading = false;
    if (theme !== this.current) {
      this.isLoading = true;
      try {
        const style = await loadStyle(theme);
        if (turn !== this.turn) {
          style.remove();
          return false;
        }
      } catch {
        if (turn === this.turn) {
          this.isLoading = false;
          this.missing = theme;
        }
        return false;
      }
      this.isLoading = false;
      this.apply(theme);
    }
    this.shownBy = turn;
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
    if (!(await this.load(theme))) {
      if (this.missing === theme && this.current) {
        this.missing = null;
        this.failure = 'loadFailed';
      }
      return this.undoRefused();
    }
    const { turn, saveChoice } = this;
    const isSaved = await (saveChoice ?? saveInBrowser)(theme);
    // The answer can be about a list that is closed by now
    if (saveChoice !== this.saveChoice) return;
    if (isSaved) {
      this.saved = theme;
      return;
    }
    this.refused = turn;
    return this.undoRefused();
  },

  /** Unless a newer choice can still replace what could not be saved */
  async undoRefused(): Promise<void> {
    if (this.isLoading || this.refused !== this.shownBy || !this.saved) return;
    if (await this.show(this.saved)) this.failure = 'saveFailed';
  },
});
