/**
 * Alpine.js store for the saved lists and the one that is open
 */
import { storage as openStorage, useStorage } from '@/storage';
import { isTheme, type ThemeId } from '@/shared/themes';
import type { AppSnapshot } from '@/storage/types';
import { showSnapshot } from '@/stores/draw';
import { showConfirm } from '@/utils/modal';
import { navigateTo } from '@/utils/router';
import { messageFor } from './access-store';
import { createApiStorage } from './api-storage';
import { ApiError, api } from './client';

export interface SavedList {
  id: string;
  name: string;
  peopleCount: number;
}

/** Only the ID is kept, so a reload returns to the same list */
const OPEN_LIST = 'secret-santa-open-list';

const EMPTY: AppSnapshot = {
  meta: { name: '', lastVersion: 0 },
  participants: [],
  groups: [],
  currentList: null,
  history: [],
};

const access = () => (window as any).Alpine.store('access');
const look = () => (window as any).Alpine.store('theme');

/** Replaces the storage, so late answers for the last list are ignored */
function switchTo(listId: string, call: typeof api) {
  const storage = createApiStorage(listId, call);
  useStorage(storage);
  // New arrays each time, because the stores add to them
  showSnapshot({ ...EMPTY, participants: [], groups: [], history: [] });
  for (const name of ['participants', 'groups', 'draw', 'history']) {
    (window as any).Alpine.store(name).error = null;
  }
  // Forms empty themselves
  window.dispatchEvent(new CustomEvent('list-changed'));
  return storage;
}

export default () => ({
  lists: [] as SavedList[],
  open: null as { id: string; name: string } | null,
  user: null as string | null,
  busy: false,
  failure: null as ApiError | null,

  // What is typed in the forms
  newName: '',
  renaming: null as string | null,
  renamed: '',

  get error(): string | null {
    if (!this.failure) return null;
    const { code, key, params } = this.failure;
    return key
      ? (window as any).Alpine.store('i18n').t(key, params)
      : messageFor(code);
  },

  /**
   * Follow who is signed in: show their lists, or nothing
   */
  async follow(user: string | null): Promise<void> {
    if (user === this.user) return;
    this.close();
    this.user = user;
    this.lists = [];
    this.newName = '';
    this.renaming = null;
    this.failure = null;
    if (!user) return;

    // Not run(): the change that found out about the new user is still busy
    try {
      await this.load();
    } catch (error) {
      await this.explain(error);
    }
    const last = sessionStorage.getItem(OPEN_LIST);
    if (!last) return;
    if (this.lists.some(({ id }) => id === last)) await this.openList(last);
    else sessionStorage.removeItem(OPEN_LIST);
  },

  async load(): Promise<void> {
    this.lists = (await api<{ lists: SavedList[] }>('GET', '/api/lists')).lists;
  },

  /** One change at a time, with what went wrong below the lists */
  async run(work: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.failure = null;
    try {
      await work();
    } catch (error) {
      await this.explain(error);
    }
    this.busy = false;
  },

  /** The sign-in screens take over if the session or the limit ended */
  async explain(error: unknown): Promise<void> {
    const code = await access().attempt(() => Promise.reject(error));
    if (code === null || code === 'daily_limit') return;
    this.failure =
      error instanceof ApiError ? error : new ApiError('unavailable', 0);
  },

  async openList(id: string): Promise<void> {
    this.failure = null;
    const storage = switchTo(id, (method, path, body) =>
      this.callFrom(id, method, path, body)
    );
    let snapshot: AppSnapshot;
    try {
      snapshot = await storage.load();
    } catch {
      return; // callFrom() has already dealt with it
    }
    const list = this.lists.find((entry) => entry.id === id);
    if (openStorage !== storage || !list) return;

    showSnapshot(snapshot);
    this.open = { id, name: list.name };
    sessionStorage.setItem(OPEN_LIST, id);
    navigateTo('participants');

    const { theme } = snapshot.meta;
    if (isTheme(theme)) void look().show(theme);
    // One after the other, so the last choice is the one that stays
    let saving: Promise<unknown> = Promise.resolve();
    look().saveChoice = (choice: ThemeId): Promise<boolean> => {
      const saved = saving.then(() =>
        this.callFrom(id, 'PUT', `/api/lists/${id}/theme`, { theme: choice })
      );
      saving = saved.catch(() => {});
      return saved.then(
        () => true,
        () => false
      );
    };
  },

  /** A call for the open list. Handles what concerns more than one field. */
  async callFrom<T>(
    id: string,
    ...[method, path, body]: Parameters<typeof api>
  ): Promise<T> {
    const usedStorage = openStorage;
    try {
      return await api<T>(method, path, body);
    } catch (error) {
      if (usedStorage === openStorage) {
        if (error instanceof ApiError && error.code === 'not_found') {
          await this.findOutWhatIsGone(id);
        } else if (error instanceof ApiError && !this.open) {
          await this.explain(error);
        } else {
          await access().attempt(() => Promise.reject(error));
        }
      }
      throw error;
    }
  },

  /** Something was deleted in another tab: the list, or a part of it */
  async findOutWhatIsGone(id: string): Promise<void> {
    const storage = openStorage;
    try {
      await this.load();
    } catch {
      return;
    }
    if (openStorage !== storage) return; // Another list was opened meanwhile
    if (!this.lists.some((list) => list.id === id)) {
      this.close();
      sessionStorage.removeItem(OPEN_LIST);
      this.failure = new ApiError('invalid', 404, 'lists.gone');
      return;
    }
    const snapshot = await storage.load().catch(() => null);
    if (snapshot && openStorage === storage) showSnapshot(snapshot);
  },

  /** Leave the list, keeping nothing of it in memory */
  close(): void {
    if (this.open) {
      look().saveChoice = null;
      void look().show(look().ownTheme());
    }
    this.open = null;
    switchTo('none', api);
    // Also closes any window with a match
    navigateTo('home');
  },

  async closeList(): Promise<void> {
    this.close();
    sessionStorage.removeItem(OPEN_LIST);
    await this.run(() => this.load());
  },

  async create(): Promise<void> {
    let created: string | undefined;
    await this.run(async () => {
      const { id } = await api<{ id: string }>('POST', '/api/lists', {
        name: this.newName,
        theme: look().current ?? look().ownTheme(),
      });
      this.newName = '';
      await this.load();
      created = id;
    });
    if (created) await this.openList(created);
  },

  startRename(list: SavedList): void {
    this.renaming = list.id;
    this.renamed = list.name;
    this.failure = null;
  },

  rename(): Promise<void> {
    return this.run(async () => {
      await api('PUT', `/api/lists/${this.renaming}`, { name: this.renamed });
      this.renaming = null;
      await this.load();
    });
  },

  remove(list: SavedList): void {
    showConfirm(
      'lists.removePrompt',
      () =>
        void this.run(async () => {
          await api('DELETE', `/api/lists/${list.id}`);
          await this.load();
        }),
      { name: list.name, count: list.peopleCount }
    );
  },

  /** After signing out on purpose, not even the ID stays */
  forget(): void {
    sessionStorage.removeItem(OPEN_LIST);
  },
});
