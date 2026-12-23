/**
 * Alpine.js store for the name and version of the draw being set up
 */

import { storage } from '@/storage';
import type { AppSnapshot, DrawMeta } from '@/storage/types';
import { validateDrawName } from '@/utils/validation';
import { attempt } from './attempt';

export interface DrawStore extends DrawMeta {
  /** What is typed in the name field, saved or not */
  draft: string;
  error: string | null;

  // Actions
  isReady(): boolean;
  saveDraft(): Promise<boolean>;
  apply(meta: DrawMeta): void;
  setName(name: string): Promise<boolean>;
}

export default (): DrawStore => ({
  name: '',
  lastVersion: 0,
  draft: '',
  error: null,

  /**
   * Check if the typed name can be used
   */
  isReady(): boolean {
    return validateDrawName(this.draft).isValid;
  },

  /**
   * Save the typed name
   */
  async saveDraft(): Promise<boolean> {
    return this.setName(this.draft);
  },

  /**
   * Show a saved name and version
   */
  apply(meta: DrawMeta): void {
    this.name = meta.name;
    this.draft = meta.name;
    this.lastVersion = meta.lastVersion;
  },

  /**
   * Save the name of the draw
   */
  async setName(name: string): Promise<boolean> {
    const typed = this.draft;
    const saved = await attempt(this, () => storage.setDrawName(name));
    if (saved) {
      // Keep what was typed in the meantime
      const { draft } = this;
      this.apply(saved.value);
      if (draft !== typed) this.draft = draft;
    }
    return saved !== undefined;
  },
});

/**
 * Fill every store with what was saved
 */
export function showSnapshot(snapshot: AppSnapshot): void {
  const store = (name: string) => (window as any).Alpine.store(name);

  store('draw').apply(snapshot.meta);
  store('participants').participants = snapshot.participants;
  store('groups').groups = snapshot.groups;
  store('history').currentList = snapshot.currentList;
  store('history').history = snapshot.history;
  if (snapshot.historyLimit) {
    store('config').maxHistoryCount = snapshot.historyLimit;
  }
}

/**
 * Load everything from storage, unless another list was opened meanwhile
 */
export async function loadAll(): Promise<void> {
  const usedStorage = storage;
  const snapshot = await storage.load();
  if (storage === usedStorage) showSnapshot(snapshot);
}
