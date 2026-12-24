import { readFileSync } from 'fs';
import { resolve } from 'path';

/** In both versions, such as <!-- part:cookies --> */
const SHARED = /[ \t]*<!-- part:([\w-]+) -->\n?/g;
const MARKER = /[ \t]*<!-- full:([\w-]+) -->\n?/g;

/** Parts can contain others */
function withSharedParts(html: string): string {
  return html.replace(SHARED, (_marker, name: string) =>
    withSharedParts(
      readFileSync(resolve(__dirname, `src/parts/${name}.html`), 'utf8')
    )
  );
}

/**
 * index.html marks where the full version has more on the page, such as
 * <!-- full:access -->. The free version leaves those places out.
 */
export function buildPage(source: string, isFull: boolean): string {
  const html = source.replace(MARKER, (_marker, name: string) =>
    isFull
      ? readFileSync(resolve(__dirname, `src/full/parts/${name}.html`), 'utf8')
      : ''
  );
  const page = withSharedParts(html);
  if (!isFull) return page;
  return page.replace(
    '<div id="app"',
    `<div id="app" x-show="$store.access.step === 'ready' && $store.lists.open"`
  );
}
