import { readRoute, routePath, type Language } from '../src/shared/route';
import { DEFAULT_THEME } from '../src/shared/themes';
import './style.css';
import { showPage } from './page';

const styles = import.meta.glob<string>('./themes/*.css', {
  query: '?url',
  import: 'default',
  eager: true,
});

const BASE = import.meta.env.BASE_URL;
const { language, theme } = readRoute(location.pathname, BASE);

/** So a reload keeps the language. Nothing is saved in the browser. */
const showInAddress = (chosen: Language) =>
  history.replaceState(
    null,
    '',
    routePath(BASE, chosen, theme ?? DEFAULT_THEME) +
      location.search +
      location.hash
  );
const show = () =>
  showPage(
    document,
    location.search,
    navigator.language,
    language,
    showInAddress
  );

if (document.querySelector('[data-theme-style]')) {
  show();
} else {
  // Links from before there were themes, or with an unknown one
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.onload = link.onerror = show;
  link.href = styles[`./themes/${theme ?? DEFAULT_THEME}.css`];
  document.documentElement.dataset.theme = theme ?? DEFAULT_THEME;
  document.head.append(link);
}
