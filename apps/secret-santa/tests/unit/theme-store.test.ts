import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initI18n } from '@/i18n';
import i18nStore from '@/stores/i18n';
import themeStore, { startTheme, THEME_KEY } from '@/stores/theme';
import { loadStyle } from '@/themes';

vi.mock('@/themes', () => ({ loadStyle: vi.fn() }));

const styles = () =>
  [...document.querySelectorAll('[data-theme-style]')].map((e) =>
    e.getAttribute('data-theme-style')
  );
/** Adds the stylesheet like the real one, but answers when told to */
function addStyle(id: string): HTMLLinkElement {
  const link = document.createElement('link');
  link.setAttribute('data-theme-style', id);
  document.head.append(link);
  return link;
}

let stores: Record<string, any>;
beforeEach(async () => {
  localStorage.clear();
  document.head.innerHTML = '';
  document.documentElement.removeAttribute('data-theme');
  history.replaceState(null, '', '/');
  vi.mocked(loadStyle).mockReset();
  vi.mocked(loadStyle).mockImplementation(async (id) => addStyle(id));
  await initI18n('en');
  stores = { i18n: i18nStore() };
  (window as any).Alpine = { store: (name: string) => stores[name] };
  stores.theme = themeStore();
});
const theme = () => stores.theme;

describe('the theme at the start', () => {
  it('comes from the address, then from last time, then is the default', () => {
    expect(startTheme()).toBe('knitted-jumper');
    localStorage.setItem(THEME_KEY, 'disco');
    expect(startTheme()).toBe('knitted-jumper');
    localStorage.setItem(THEME_KEY, 'gingerbread');
    expect(startTheme()).toBe('gingerbread');
    history.replaceState(null, '', '/de/straw-stars/');
    expect(startTheme()).toBe('straw-stars');
  });

  it('keeps the stylesheet the page came with', async () => {
    history.replaceState(null, '', '/en/straw-stars/');
    const link = addStyle('straw-stars');
    Object.defineProperty(link, 'sheet', { value: { cssRules: [{}] } });
    await theme().start();
    expect(loadStyle).not.toHaveBeenCalled();
    expect(theme().current).toBe('straw-stars');
    // Opening an address is not a choice
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });
});

describe('a theme that does not load with the page', () => {
  const offline = () => Promise.reject(new Error('offline'));

  const unreadable = {
    get cssRules() {
      throw new DOMException('', 'SecurityError');
    },
  };
  // The second one: the server answered with a page instead of the file
  it.each([
    ['nothing', null],
    ['an empty one', { cssRules: [] }],
    ['an unreadable one', unreadable],
  ])('is tried once more if there is %s', async (_what, sheet) => {
    history.replaceState(null, '', '/en/straw-stars/');
    Object.defineProperty(addStyle('straw-stars'), 'sheet', { value: sheet });
    await theme().start();
    expect(loadStyle).toHaveBeenCalledTimes(1);
    expect(styles()).toEqual(['straw-stars']);
    expect(theme()).toMatchObject({ current: 'straw-stars', missing: null });
  });

  it('is reported on the page and can be tried again', async () => {
    history.replaceState(null, '', '/en/straw-stars/');
    vi.mocked(loadStyle).mockImplementation(offline);
    await theme().start();
    expect(theme().missing).toBe('straw-stars');
    await theme().retry();
    expect(theme().missing).toBe('straw-stars');
    vi.mocked(loadStyle).mockImplementation(async (id) => addStyle(id));
    await theme().retry();
    expect(theme()).toMatchObject({ current: 'straw-stars', missing: null });
  });

  it('is reported in the picker only if it was chosen there', async () => {
    await theme().start();
    vi.mocked(loadStyle).mockImplementation(offline);
    await theme().choose('gingerbread');
    expect(theme()).toMatchObject({ failure: 'loadFailed', missing: null });
    await theme().show('gingerbread');
    expect(theme()).toMatchObject({ failure: null, missing: 'gingerbread' });
  });
});

describe('two quick choices', () => {
  let answers: ((isSaved: boolean) => void)[];
  beforeEach(async () => {
    await theme().start();
    answers = [];
    theme().saveChoice = () =>
      new Promise<boolean>((resolve) => answers.push(resolve));
  });
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  it('go back to the saved theme if neither can be saved', async () => {
    const first = theme().choose('gingerbread');
    await tick();
    const second = theme().choose('straw-stars');
    await tick();
    answers[0](false);
    await first;
    expect(theme().current).toBe('straw-stars');
    answers[1](false);
    await second;
    expect(theme().current).toBe('knitted-jumper');
    expect(theme().error).toContain('could not be saved');
  });

  it('go back to the first if only that one was saved', async () => {
    const first = theme().choose('gingerbread');
    await tick();
    const second = theme().choose('straw-stars');
    await tick();
    answers[0](true);
    answers[1](false);
    await Promise.all([first, second]);
    expect(theme().current).toBe('gingerbread');
  });

  it('go back if one is not saved and the other does not load', async () => {
    const first = theme().choose('gingerbread');
    await tick();
    let fail = () => {};
    vi.mocked(loadStyle).mockImplementationOnce(
      () => new Promise((_, reject) => (fail = () => reject(new Error())))
    );
    const second = theme().choose('straw-stars');
    answers[0](false);
    await first;
    // The second one can still succeed
    expect(theme().current).toBe('gingerbread');
    fail();
    await second;
    expect(theme().current).toBe('knitted-jumper');
  });
});

describe('choosing a theme', () => {
  beforeEach(() => theme().start());

  it('changes the look and the address without a new page', async () => {
    history.replaceState(null, '', '/en/knitted-jumper/?a=1#cookies');
    const pages = history.length;
    await theme().choose('straw-stars');
    expect(document.documentElement.dataset.theme).toBe('straw-stars');
    expect(theme().current).toBe('straw-stars');
    expect(styles()).toEqual(['straw-stars']);
    expect(localStorage.getItem(THEME_KEY)).toBe('straw-stars');
    expect(location.pathname + location.search + location.hash).toBe(
      '/en/straw-stars/?a=1#cookies'
    );
    expect(history.length).toBe(pages);
  });

  it('is kept when the language changes', async () => {
    await theme().choose('gingerbread');
    await stores.i18n.setLanguage('hr');
    expect(location.pathname).toBe('/hr/gingerbread/');
    expect(document.documentElement.lang).toBe('hr');
    expect(document.title).toBe('Tajni Djed Mraz');
  });

  it('keeps the old look if the new one cannot be loaded', async () => {
    vi.mocked(loadStyle).mockRejectedValueOnce(new Error('offline'));
    await theme().choose('gingerbread');
    expect(theme().current).toBe('knitted-jumper');
    expect(styles()).toEqual(['knitted-jumper']);
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    expect(theme().error).toContain('could not be loaded');
    await theme().choose('gingerbread');
    expect(theme().error).toBeNull();
  });

  it('ends on the last of two quick choices', async () => {
    let finishFirst = () => {};
    vi.mocked(loadStyle).mockImplementationOnce(
      (id) =>
        new Promise((resolve) => {
          finishFirst = () => resolve(addStyle(id));
        })
    );
    const first = theme().choose('gingerbread');
    await theme().choose('straw-stars');
    finishFirst();
    await first;
    expect(theme().current).toBe('straw-stars');
    expect(styles()).toEqual(['straw-stars']);
    expect(localStorage.getItem(THEME_KEY)).toBe('straw-stars');
  });

  it('leaves what is typed alone', async () => {
    document.body.innerHTML = '<input id="who">';
    const input = document.querySelector('input')!;
    input.value = 'Ana';
    input.focus();
    await theme().choose('gingerbread');
    expect(document.querySelector('input')).toBe(input);
    expect(input.value).toBe('Ana');
    expect(document.activeElement).toBe(input);
  });

  it('can be saved elsewhere, and goes back if that fails', async () => {
    theme().saveChoice = vi.fn().mockResolvedValueOnce(true);
    await theme().choose('gingerbread');
    expect(theme().current).toBe('gingerbread');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    theme().saveChoice = vi.fn().mockResolvedValueOnce(false);
    await theme().choose('straw-stars');
    expect(theme().current).toBe('gingerbread');
    expect(styles()).toEqual(['gingerbread']);
    expect(theme().error).toContain('could not be saved');
    theme().saveChoice = null;
    await theme().choose('straw-stars');
    expect(theme().error).toBeNull();
  });
});
