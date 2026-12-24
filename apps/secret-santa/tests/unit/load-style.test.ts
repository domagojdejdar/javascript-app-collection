import { beforeEach, expect, it } from 'vitest';
import { loadStyle } from '@/themes';

const links = () => document.querySelectorAll('link');
/** Starts loading, and answers like a browser */
function load(rules: object[]) {
  const loading = loadStyle('gingerbread');
  const link = links()[0];
  Object.defineProperty(link, 'sheet', { value: { cssRules: rules } });
  link.onload!(new Event('load'));
  return loading;
}
beforeEach(() => {
  document.head.innerHTML = '';
});

it('gives the stylesheet once it can be used', async () => {
  expect((await load([{}])).dataset.themeStyle).toBe('gingerbread');
  expect(links()).toHaveLength(1);
});

it('fails if the server sent a page instead of the file', async () => {
  await expect(load([])).rejects.toThrow('gingerbread');
  expect(links()).toHaveLength(0);
});
