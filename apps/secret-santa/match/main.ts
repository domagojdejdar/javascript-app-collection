import { readRoute } from '../src/shared/route';
import { DEFAULT_THEME } from '../src/shared/themes';
import './style.css';
import { showPage } from './page';

const styles = import.meta.glob<string>('./themes/*.css', {
  query: '?url',
  import: 'default',
  eager: true,
});

const { language, theme } = readRoute(
  location.pathname,
  import.meta.env.BASE_URL
);
const show = () =>
  showPage(document, location.search, navigator.language, language);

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
