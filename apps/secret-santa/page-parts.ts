import { readFileSync } from 'fs';
import { resolve } from 'path';

const MARKER = /[ \t]*<!-- full:([\w-]+) -->\n?/g;

/**
 * index.html marks where the full version has more on the page, such as
 * <!-- full:access -->. The free version leaves those places out.
 */
export function buildPage(html: string, isFull: boolean): string {
  if (!isFull) return html.replace(MARKER, '');
  return html
    .replace(MARKER, (_marker, name: string) =>
      readFileSync(resolve(__dirname, `src/full/parts/${name}.html`), 'utf8')
    )
    .replace(
      '<div id="app"',
      `<div id="app" x-show="$store.access.step === 'ready' && $store.lists.open" x-cloak`
    );
}
