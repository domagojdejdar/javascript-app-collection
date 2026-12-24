/**
 * Keeps the address and title in step with the language and theme on screen
 */
import { getCurrentLanguage, t } from '@/i18n';
import { readRoute, routePath } from '@/shared/route';
import type { ThemeId } from '@/shared/themes';

const BASE = import.meta.env.BASE_URL;

export const currentRoute = () => readRoute(location.pathname, BASE);

/** Without a new page or an extra step for the back button */
export function showInAddress(theme: ThemeId): void {
  const language = getCurrentLanguage();
  document.documentElement.lang = language;
  document.title = t('home.title');
  history.replaceState(
    history.state,
    '',
    routePath(BASE, language, theme) + location.search + location.hash
  );
}
