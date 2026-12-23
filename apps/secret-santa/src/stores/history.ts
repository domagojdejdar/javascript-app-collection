/**
 * Alpine.js store for managing Secret Santa assignment history
 */

import type { GeneratedList, Assignment } from '@/types';
import { storage } from '@/storage';
import { attempt } from './attempt';
import { loadAll } from './draw';

export interface HistoryStore {
  currentList: GeneratedList | null;
  history: GeneratedList[];
  error: string | null;
  isGenerating: boolean;

  // Actions
  generate(): Promise<boolean>;
  loadFromHistory(listId: string): Promise<boolean>;
  clearHistory(): Promise<boolean>;
  clearCurrent(): Promise<boolean>;
  startFresh(): Promise<boolean>;
  remake(list: GeneratedList): Promise<boolean>;
  reveal(
    listId: string,
    assignmentId: string,
    typedName: string
  ): Promise<string | null>;
  unrevealed(): Assignment[];
  revealed(): Assignment[];
  getAssignmentForGiver(giverId: string): Assignment | undefined;
  canGenerate(): boolean;
  trimHistory(maxCount: number): Promise<boolean>;
  getMaxHistoryCount(): number;
}

export default (): HistoryStore => ({
  currentList: null,
  history: [],
  error: null,
  isGenerating: false,

  /**
   * Draw a new version
   * @returns true if successful
   */
  async generate(): Promise<boolean> {
    if (this.isGenerating) return false;
    this.isGenerating = true;

    const saved = await attempt(this, () => storage.createDraw());
    if (saved) await loadAll();

    this.isGenerating = false;
    return saved !== undefined;
  },

  /**
   * Open a list from history as the current draw
   */
  async loadFromHistory(listId: string): Promise<boolean> {
    const saved = await attempt(this, () => storage.selectDraw(listId));
    if (saved) await loadAll();
    return saved !== undefined;
  },

  /**
   * Clear all history
   */
  async clearHistory(): Promise<boolean> {
    const saved = await attempt(this, () => storage.clearHistory());
    if (saved) this.history = [];
    return saved !== undefined;
  },

  /**
   * Clear the current list
   */
  async clearCurrent(): Promise<boolean> {
    const saved = await attempt(this, () => storage.clearCurrentDraw());
    if (saved) this.currentList = null;
    return saved !== undefined;
  },

  /**
   * Begin a new draw, keeping people, groups and history
   */
  async startFresh(): Promise<boolean> {
    const saved = await attempt(this, () => storage.startFresh());
    if (saved) await loadAll();
    return saved !== undefined;
  },

  /**
   * Set up a new draw with the people, groups and name of an old one
   */
  async remake(list: GeneratedList): Promise<boolean> {
    const saved = await attempt(this, async () => {
      await storage.replaceSetup(list.participants, list.groups);
      await storage.startFresh();
      if (list.name) await storage.setDrawName(list.name);
    });
    await loadAll();
    return saved !== undefined;
  },

  /**
   * Check a typed name and get the match
   * @returns the receiver's name, or null if the name is wrong or saving failed
   */
  async reveal(
    listId: string,
    assignmentId: string,
    typedName: string
  ): Promise<string | null> {
    const saved = await attempt(this, () =>
      storage.reveal(listId, assignmentId, typedName)
    );
    if (!saved || saved.value === null) return null;

    for (const list of [this.currentList, ...this.history]) {
      const assignment =
        list?.id === listId &&
        list.assignments.find((a) => a.id === assignmentId);
      if (assignment) {
        assignment.revealed = true;
        assignment.revealedAt = Date.now();
      }
    }
    return saved.value;
  },

  /**
   * Get unrevealed assignments
   */
  unrevealed(): Assignment[] {
    if (!this.currentList) return [];
    return this.currentList.assignments.filter((a) => !a.revealed);
  },

  /**
   * Get revealed assignments
   */
  revealed(): Assignment[] {
    if (!this.currentList) return [];
    return this.currentList.assignments.filter((a) => a.revealed);
  },

  /**
   * Get the assignment for a specific giver
   * @param giverId - ID of the giver
   */
  getAssignmentForGiver(giverId: string): Assignment | undefined {
    if (!this.currentList) return undefined;
    return this.currentList.assignments.find((a) => a.giverId === giverId);
  },

  /**
   * Check if assignments can be generated
   */
  canGenerate(): boolean {
    const participantsStore = (window as any).Alpine?.store('participants');
    if (!participantsStore) return false;

    return participantsStore.count() >= 2;
  },

  /**
   * Trim history to a specific maximum count
   * @param maxCount - Maximum number of history items to keep
   */
  async trimHistory(maxCount: number): Promise<boolean> {
    const saved = await attempt(this, () => storage.trimHistory(maxCount));
    if (saved) this.history = this.history.slice(0, maxCount);
    return saved !== undefined;
  },

  /**
   * Get the maximum history count from config
   */
  getMaxHistoryCount(): number {
    const configStore = (window as any).Alpine?.store('config');
    return configStore?.maxHistoryCount || 5;
  },
});
