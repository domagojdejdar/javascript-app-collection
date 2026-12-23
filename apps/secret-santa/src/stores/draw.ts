/**
 * Alpine.js store for the name and version of the draw being set up
 */

import { storage } from '@/storage';
import type { DrawMeta } from '@/storage/types';
import { attempt } from './attempt';

export interface DrawStore extends DrawMeta {
  error: string | null;

  // Actions
  apply(meta: DrawMeta): void;
  setName(name: string): Promise<boolean>;
}

export default (): DrawStore => ({
  name: '',
  lastVersion: 0,
  error: null,

  /**
   * Show a saved name and version
   */
  apply(meta: DrawMeta): void {
    this.name = meta.name;
    this.lastVersion = meta.lastVersion;
  },

  /**
   * Save the name of the draw
   */
  async setName(name: string): Promise<boolean> {
    const saved = await attempt(this, () => storage.setDrawName(name));
    if (saved) this.apply(saved.value);
    return saved !== undefined;
  },
});

/**
 * Fill every store from storage
 */
export async function loadAll(): Promise<void> {
  const snapshot = await storage.load();
  const store = (name: string) => (window as any).Alpine.store(name);

  store('draw').apply(snapshot.meta);
  store('participants').participants = snapshot.participants;
  store('groups').groups = snapshot.groups;
  store('history').currentList = snapshot.currentList;
  store('history').history = snapshot.history;
}
