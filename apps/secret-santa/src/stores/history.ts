/**
 * Alpine.js store for managing Secret Santa assignment history
 */

import type { GeneratedList, Assignment } from '@/types';
import { storage } from '@/storage';
import { attempt, translate, whenSaved } from './attempt';
import { loadAll } from './draw';

/** Error keys of draws that need a confirmation. The error is the question. */
export const REDRAW_PROMPTS: Record<string, string> = {
  already_emailed: 'emails.redrawPrompt',
  emails_waiting: 'emails.cancelPrompt',
};

export interface HistoryStore {
  currentList: GeneratedList | null;
  history: GeneratedList[];
  error: string | null;
  errorKey: string | null;
  isGenerating: boolean;

  // Actions
  generate(confirmed?: boolean): Promise<boolean>;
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
  setLimit(maxCount: number): Promise<boolean>;
  getMaxHistoryCount(): number;
}

/**
 * Saves a change and shows the result. If only the second part fails, the
 * change still counts as saved, so nobody repeats it.
 */
async function saveAndReload(
  store: { error: string | null },
  work: () => Promise<unknown>
): Promise<boolean> {
  if (!(await attempt(store, work))) return false;
  if (!(await attempt(store, loadAll)) && store.error) {
    store.error = translate(
      'errors.refreshFailed',
      'Saved, but the page could not be refreshed. Please reload it.'
    );
  }
  return true;
}

export default (): HistoryStore => ({
  currentList: null,
  history: [],
  error: null,
  errorKey: null,
  isGenerating: false,

  /**
   * Draw a new version
   * @returns true if successful
   */
  async generate(confirmed = false): Promise<boolean> {
    if (this.isGenerating) return false;
    this.isGenerating = true;

    // The draw must include changes that are still being saved
    await whenSaved();

    const saved = await saveAndReload(this, () =>
      storage.createDraw(confirmed)
    );

    this.isGenerating = false;
    return saved;
  },

  /**
   * Open a list from history as the current draw
   */
  async loadFromHistory(listId: string): Promise<boolean> {
    const saved = await saveAndReload(this, () => storage.selectDraw(listId));
    return saved;
  },

  /**
   * Clear all history
   */
  async clearHistory(): Promise<boolean> {
    const saved = await saveAndReload(this, () => storage.clearHistory());
    return saved;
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
    const saved = await saveAndReload(this, () => storage.startFresh());
    return saved;
  },

  /**
   * Set up a new draw with the people, groups and name of an old one
   */
  async remake(list: GeneratedList): Promise<boolean> {
    const saved = await saveAndReload(this, () =>
      storage.restoreSetup(list.id)
    );
    return saved;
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
   * Keep at most this many draws
   * @param maxCount - Maximum number of history items to keep
   */
  async setLimit(maxCount: number): Promise<boolean> {
    const saved = await saveAndReload(this, () =>
      storage.setHistoryLimit(maxCount)
    );
    return saved;
  },

  /**
   * Get the maximum history count from config
   */
  getMaxHistoryCount(): number {
    const configStore = (window as any).Alpine?.store('config');
    return configStore?.maxHistoryCount || 5;
  },
});
