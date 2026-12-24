/**
 * The stylesheets of the themes. Only the chosen one is loaded.
 */
import type { ThemeId } from '@/shared/themes';
import { hasRules } from '@/utils/style';

const files = import.meta.glob<string>('./*.css', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** Resolves when the look can be used. Leaves nothing behind if it fails. */
export function loadStyle(theme: ThemeId): Promise<HTMLLinkElement> {
  return new Promise((resolve, reject) => {
    const href = files[`./${theme}.css`];
    if (href === undefined)
      return reject(new Error(`No stylesheet for ${theme}`));
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.dataset.themeStyle = theme;
    const fail = () => {
      link.remove();
      reject(new Error(`Could not load ${theme}`));
    };
    link.onload = () => (hasRules(link) ? resolve(link) : fail());
    link.onerror = fail;
    link.href = href;
    document.head.append(link);
  });
}
