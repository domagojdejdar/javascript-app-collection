import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import { changeLanguage, initI18n } from '@/i18n';
import GroupManager from '@/components/GroupManager';
import NameInput from '@/components/NameInput';
import accessStore, { followCookies } from '@/full/access-store';
import listsStore from '@/full/lists-store';
import PersonEditor from '@/full/PersonEditor';
import GlobalModal from '@/components/GlobalModal';
import configStore from '@/stores/config';
import drawStore from '@/stores/draw';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import consentStore, { CONSENT_KEY } from '@/stores/consent';
import i18nStore from '@/stores/i18n';
import themeStore, { THEME_KEY } from '@/stores/theme';
import participantsStore from '@/stores/participants';
import { getCurrentPage } from '@/utils/router';

vi.mock('@/themes', () => ({
  loadStyle: async () => document.createElement('link'),
}));

const store = (name: string) => Alpine.store(name) as any;
const json = (body: unknown, status = 200) =>
  Promise.resolve(Response.json(body, { status }));
const flush = () => new Promise((resolve) => setTimeout(resolve));

/** A small backend: two lists, and one place to change what it answers */
let user: string | null;
let lists: { id: string; name: string; peopleCount: number }[];
let answers: Record<string, () => Promise<Response>>;
let calls: string[];

const THEMES: Record<string, string> = {
  Office: 'gingerbread',
  Family: 'straw-stars',
};

const content = (name: string) => ({
  meta: { name, lastVersion: 0, theme: THEMES[name] },
  participants: [
    { id: `${name}-p`, name: `${name} person`, email: 'p@b.co', createdAt: 1 },
  ],
  groups: [],
  currentDrawId: null,
  historyLimit: 5,
  draws: [],
});

const backend = (url: any, init?: RequestInit): Promise<Response> => {
  const call = `${init?.method ?? 'GET'} ${url}`;
  calls.push(call);
  if (answers[call]) return answers[call]();
  if (call === 'GET /api/status') {
    return json({
      gate: true,
      user: user && { email: user, isAdmin: false },
      csrf: 'token',
      emailMode: user && 'log',
    });
  }
  if (!user) return json({ error: 'signed_out' }, 401);
  if (call === 'GET /api/lists') return json({ lists });
  const list = lists.find(({ id }) => url.startsWith(`/api/lists/${id}`));
  if (!list && url.startsWith('/api/lists/')) {
    return json({ error: 'not_found' }, 404);
  }
  if (init?.method === 'GET') return json(content(list!.name));
  return Promise.resolve(new Response(null, { status: 204 }));
};

const names = () => store('participants').participants.map((p: any) => p.name);

describe('lists on screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    user = 'ana@example.com';
    lists = [
      { id: 'a', name: 'Office', peopleCount: 1 },
      { id: 'b', name: 'Family', peopleCount: 1 },
    ];
    answers = {};
    calls = [];
    vi.stubGlobal('fetch', vi.fn(backend));
    window.scrollTo = vi.fn() as any;
    await initI18n();
    await changeLanguage('en');
    (window as any).Alpine = Alpine;
    Alpine.store('i18n', i18nStore());
    Alpine.store('globalModal', GlobalModal());
    Alpine.store('config', configStore());
    Alpine.store('draw', drawStore());
    Alpine.store('participants', participantsStore());
    Alpine.store('groups', groupsStore());
    Alpine.store('history', historyStore());
    Alpine.store('theme', themeStore());
    await store('theme').show('northern-lights');
    Alpine.store('lists', listsStore());
    Alpine.store('consent', consentStore());
    Alpine.store('consent').accept();
    Alpine.store('access', accessStore());
    await store('access').refresh();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the lists after signing in and opens one at its people', async () => {
    expect(store('lists').lists).toHaveLength(2);
    expect(store('lists').open).toBeNull();
    await store('lists').openList('a');
    expect(store('lists').open).toEqual({ id: 'a', name: 'Office' });
    expect(names()).toEqual(['Office person']);
    expect(getCurrentPage()).toBe('participants');
  });

  it('does not carry an old error into another list', async () => {
    await store('lists').openList('a');
    for (const name of ['participants', 'groups', 'draw', 'history']) {
      store(name).error = 'Old error';
    }
    await store('lists').openList('b');
    for (const name of ['participants', 'groups', 'draw', 'history']) {
      expect(store(name).error, name).toBeNull();
    }
  });

  it('shows only the list opened last', async () => {
    let finish!: () => void;
    answers['GET /api/lists/a'] = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(content('Office')));
      });
    const slow = store('lists').openList('a');
    await store('lists').openList('b');
    finish();
    await slow;
    expect(store('lists').open.name).toBe('Family');
    expect(names()).toEqual(['Family person']);
    expect(store('lists').error).toBeNull();
  });

  it('stays closed until cookies are accepted, even if signed in', async () => {
    followCookies(Alpine);
    await store('lists').openList('a');
    // Taken back or run out in another tab
    localStorage.removeItem(CONSENT_KEY);
    store('consent').use(null);
    await vi.waitFor(() => expect(store('access').step).toBe('cookies'));
    expect(store('lists')).toMatchObject({ open: null, lists: [] });
    expect(names()).toEqual([]);
    store('consent').later();
    await store('access').refresh();
    expect(store('access').step).toBe('cookies');
    store('consent').accept();
    await vi.waitFor(() => expect(store('lists').open?.name).toBe('Office'));
    expect(store('access').step).toBe('ready');
  });

  it('creates a list and opens it', async () => {
    answers['POST /api/lists'] = () => {
      lists.push({ id: 'c', name: 'Club', peopleCount: 0 });
      return json({ id: 'c' }, 201);
    };
    store('lists').newName = 'Club';
    await store('lists').create();
    expect(store('lists').open.name).toBe('Club');
    expect(store('lists').newName).toBe('');
  });

  it('says why a name cannot be used, in the chosen language', async () => {
    answers['POST /api/lists'] = () =>
      json({ error: 'invalid', key: 'lists.nameTaken' }, 422);
    store('lists').newName = 'Office';
    await store('lists').create();
    expect(store('lists').error).toBe(
      'You already have a list with this name.'
    );
    await store('i18n').setLanguage('de');
    expect(store('lists').error).toMatch(/bereits/);
    expect(store('lists').newName).toBe('Office');
  });

  it('asks before deleting, with the name and number of people', async () => {
    store('lists').remove(lists[0]);
    expect(store('globalModal').message).toContain('Office');
    expect(store('globalModal').message).toContain('1');
    expect(calls).not.toContain('DELETE /api/lists/a');
    store('globalModal').handleConfirm();
    await flush();
    expect(calls).toContain('DELETE /api/lists/a');
  });

  it('returns to the open list after a reload, keeping only its ID', async () => {
    await store('lists').openList('b');
    expect(Object.values({ ...sessionStorage })).toEqual(['b']);
    Alpine.store('lists', listsStore());
    Alpine.store('access', accessStore());
    await store('access').refresh();
    expect(store('lists').open?.name).toBe('Family');
  });

  it('hides the list when the session ends and returns to it afterwards', async () => {
    await store('lists').openList('a');
    user = null;
    await store('participants').add('Eva', 'e@b.co');
    await flush();
    expect(store('access').step).toBe('email');
    expect(store('lists').open).toBeNull();
    expect(names()).toEqual([]);

    user = 'ana@example.com';
    await store('access').refresh();
    expect(store('lists').open?.name).toBe('Office');
  });

  it("shows another user's own lists", async () => {
    await store('lists').openList('a');
    user = null;
    await store('access').refresh();
    user = 'ivan@example.com';
    lists = [{ id: 'z', name: 'Club', peopleCount: 0 }];
    await store('access').refresh();
    expect(store('lists').open).toBeNull();
    expect(store('lists').lists).toEqual(lists);
    expect(store('lists').error).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps the list when the daily limit is reached', async () => {
    await store('lists').openList('a');
    answers['POST /api/lists/a/people'] = () =>
      Promise.resolve(new Response('limit', { status: 429 }));
    await store('participants').add('Eva', 'e@b.co');
    expect(store('access').step).toBe('unavailable');
    await store('access').refresh();
    expect(store('access').step).toBe('ready');
    expect(store('lists').open?.name).toBe('Office');
    expect(names()).toEqual(['Office person']);
  });

  it('goes back to the overview if the list was deleted elsewhere', async () => {
    await store('lists').openList('a');
    lists = lists.slice(1);
    await store('participants').add('Eva', 'e@b.co');
    await flush();
    expect(store('lists').open).toBeNull();
    expect(store('lists').lists).toHaveLength(1);
    expect(store('lists').error).toBe('This list no longer exists.');
  });

  it('does not close another list when a slow check finishes', async () => {
    await store('lists').openList('a');
    let finish!: () => void;
    answers['POST /api/lists/a/people'] = () =>
      json({ error: 'not_found' }, 404);
    answers['GET /api/lists'] = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json({ lists: lists.slice(1) }));
      });
    const adding = store('participants').add('Eva', 'e@b.co');
    await flush();
    await store('lists').openList('b');
    finish();
    await adding;
    expect(store('lists').open?.name).toBe('Family');
    expect(store('lists').error).toBeNull();
  });

  it('loads the lists of a user who signed in while a change ran', async () => {
    answers['PUT /api/lists/a'] = () => json({ error: 'bad_csrf' }, 403);
    user = 'ivan@example.com';
    lists = [{ id: 'z', name: 'Club', peopleCount: 0 }];
    store('lists').startRename({ id: 'a', name: 'Office' });
    await store('lists').rename();
    expect(store('lists').user).toBe('ivan@example.com');
    expect(store('lists').lists).toEqual(lists);
  });

  it('creates a group once, however often the button is pressed', async () => {
    await store('lists').openList('a');
    answers['POST /api/lists/a/groups'] = () =>
      json({ group: { id: 'g', name: 'Pair', participantIds: [] } }, 201);
    const manager = GroupManager() as any;
    manager.newGroupName = 'Pair';
    await Promise.all([manager.createGroup(), manager.createGroup()]);
    expect(calls.filter((c) => c === 'POST /api/lists/a/groups')).toHaveLength(
      1
    );
  });

  it.each([
    ['errors.emailInvalid', 'email'],
    ['errors.emailTaken', 'email'],
    ['errors.nameTaken', 'name'],
    ['errors.tooManyPeople', null],
  ])('marks the field that %s is about', async (key, field) => {
    await store('lists').openList('a');
    const refuse = () => json({ error: 'invalid', key }, 422);
    answers['POST /api/lists/a/people'] = refuse;
    answers['PUT /api/lists/a/people/Office-p'] = refuse;

    const input = NameInput() as any;
    Object.assign(input, { name: 'Ana', email: 'ana@example' });
    await input.submit();
    const editor = PersonEditor(store('participants').participants[0]) as any;
    editor.start();
    await editor.save();

    for (const form of [input, editor]) {
      expect(form.error).toBeTruthy();
      expect(form.isWrong('name')).toBe(field === 'name');
      expect(form.isWrong('email')).toBe(field === 'email');
    }
    input.clearError();
    expect(input.isWrong('email')).toBe(false);
  });

  it('refreshes the list if only a person was removed elsewhere', async () => {
    await store('lists').openList('a');
    answers['DELETE /api/lists/a/people/old'] = () =>
      json({ error: 'not_found' }, 404);
    calls = [];
    expect(await store('participants').remove('old')).toBe(false);
    await flush();
    expect(store('lists').open?.name).toBe('Office');
    expect(calls).toContain('GET /api/lists/a');
    expect(store('participants').error).toMatch(/changed/);
  });

  describe('and their themes', () => {
    const SAVE = 'PUT /api/lists/a/theme';

    it('shows the theme of the open list, and its own one afterwards', async () => {
      localStorage.setItem(THEME_KEY, 'glass-baubles');
      await store('lists').openList('a');
      await flush();
      expect(store('theme').current).toBe('gingerbread');
      expect(location.pathname).toContain('/en/gingerbread/');
      await store('lists').closeList();
      await flush();
      expect(store('theme').current).toBe('glass-baubles');
    });

    it('starts a new list in the theme on the screen', async () => {
      await store('theme').choose('wrapping-paper');
      answers['POST /api/lists'] = () => {
        lists.push({ id: 'c', name: 'Club', peopleCount: 0 });
        return json({ id: 'c' }, 201);
      };
      store('lists').newName = 'Club';
      await store('lists').create();
      const [, init] = vi
        .mocked(fetch)
        .mock.calls.find(([, call]) => call?.method === 'POST')!;
      expect(JSON.parse(String(init!.body))).toEqual({
        name: 'Club',
        theme: 'wrapping-paper',
      });
    });

    it('saves a choice in the open list, otherwise in the browser', async () => {
      await store('theme').choose('wrapping-paper');
      expect(localStorage.getItem(THEME_KEY)).toBe('wrapping-paper');
      await store('lists').openList('a');
      await store('theme').choose('christmas-post');
      expect(calls).toContain(SAVE);
      expect(localStorage.getItem(THEME_KEY)).toBe('wrapping-paper');
      await store('lists').closeList();
      await store('theme').choose('straw-stars');
      expect(calls.filter((call) => call.endsWith('/theme'))).toEqual([SAVE]);
      expect(localStorage.getItem(THEME_KEY)).toBe('straw-stars');
    });

    it('goes back and says so if saving fails', async () => {
      await store('lists').openList('a');
      answers[SAVE] = () => json({ error: 'unavailable' }, 503);
      await store('theme').choose('christmas-post');
      expect(store('theme').current).toBe('gingerbread');
      expect(store('theme').error).toContain('could not be saved');
    });

    it('saves two quick choices in their order', async () => {
      await store('lists').openList('a');
      let finish = () => {};
      answers[SAVE] = () =>
        new Promise((resolve) => {
          finish = () => resolve(new Response(null, { status: 204 }));
        });
      const first = store('theme').choose('christmas-post');
      await flush();
      const second = store('theme').choose('straw-stars');
      await flush();
      expect(calls.filter((call) => call === SAVE)).toHaveLength(1);
      finish();
      await first;
      await flush();
      expect(calls.filter((call) => call === SAVE)).toHaveLength(2);
      finish();
      await second;
      expect(store('theme').current).toBe('straw-stars');
    });

    it('ignores a late answer for a closed list', async () => {
      await store('lists').openList('a');
      let fail = () => {};
      answers[SAVE] = () =>
        new Promise((resolve) => {
          fail = () => resolve(Response.json({}, { status: 503 }));
        });
      const choice = store('theme').choose('christmas-post');
      await flush();
      await store('lists').openList('b');
      await flush();
      fail();
      await choice;
      expect(store('theme').current).toBe('straw-stars');
      expect(store('theme').error).toBeNull();
      expect(store('lists').open?.name).toBe('Family');
    });
  });

  it('leaves nothing behind after signing out', async () => {
    await store('lists').openList('a');
    const input = NameInput() as any;
    input.init();
    input.name = 'Half typed';
    answers['POST /api/logout'] = () => {
      user = null;
      return Promise.resolve(new Response(null, { status: 204 }));
    };
    await store('access').signOut();
    expect(names()).toEqual([]);
    expect(store('draw').name).toBe('');
    expect(store('lists')).toMatchObject({ open: null, lists: [] });
    expect(sessionStorage.length).toBe(0);
    expect(input.name).toBe('');
  });

  it('needs an address for each person, and can change both', async () => {
    await store('lists').openList('a');
    const input = NameInput() as any;
    input.name = 'Eva';
    expect(input.isValid).toBe(false);
    input.email = 'e@b.co';
    expect(input.isValid).toBe(true);

    const person = store('participants').participants[0];
    const editor = PersonEditor(person) as any;
    editor.start();
    expect(editor).toMatchObject({ name: 'Office person', email: 'p@b.co' });
    answers[`PUT /api/lists/a/people/${person.id}`] = () =>
      json({ error: 'invalid', key: 'errors.emailTaken' }, 422);
    await editor.save();
    expect(editor.isEditing).toBe(true);
    expect(editor.error).toMatch(/address/);

    answers[`PUT /api/lists/a/people/${person.id}`] = () =>
      json({ person: { ...person, name: 'Ana', email: 'new@b.co' } });
    await editor.save();
    expect(editor.isEditing).toBe(false);
    expect(store('participants').participants).toEqual([
      { ...person, name: 'Ana', email: 'new@b.co' },
    ]);
  });
});
