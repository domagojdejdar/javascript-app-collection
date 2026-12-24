import type { Plugin } from 'vite';
import { LANGUAGE_CODES, type Language } from './src/shared/route';
import { THEMES, type ThemeId } from './src/shared/themes';

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * One file per language and theme, because GitHub Pages cannot rewrite
 * addresses. Each already has the right look before any script runs.
 */
export function routePages(
  html: string,
  titles: Record<Language, string>,
  styles: Partial<Record<ThemeId, string>>
): { fileName: string; html: string }[] {
  const root = /<html lang="en">/;
  const title = /<title>[^<]*<\/title>/;
  if (!root.test(html) || !title.test(html)) {
    throw new Error('index.html needs <html lang="en"> and a <title>');
  }
  return LANGUAGE_CODES.flatMap((language) =>
    THEMES.map((theme) => {
      const style = styles[theme]
        ? `<link rel="stylesheet" data-theme-style="${theme}" href="${styles[theme]}">`
        : '';
      return {
        fileName: `${language}/${theme}/index.html`,
        html: html
          .replace(
            root,
            () => `<html lang="${language}" data-theme="${theme}">`
          )
          .replace(
            title,
            () => `<title>${escapeHtml(titles[language])}</title>${style}`
          ),
      };
    })
  );
}

/** Writes them next to the start page */
export function routePagesPlugin(titles: Record<Language, string>): Plugin {
  let base = '/';
  return {
    name: 'route-pages',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      base = config.base;
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('index.html is missing');
        const styles: Partial<Record<ThemeId, string>> = {};
        for (const theme of THEMES) {
          const file = Object.keys(bundle).find((name) =>
            new RegExp(`(^|/)${theme}-[\\w-]{8}\\.css$`).test(name)
          );
          if (file) styles[theme] = base + file;
        }
        for (const { fileName, html } of routePages(
          String(page.source),
          titles,
          styles
        )) {
          this.emitFile({ type: 'asset', fileName, source: html });
        }
      },
    },
  };
}
