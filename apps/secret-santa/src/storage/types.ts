/**
 * Where people, groups and draws are saved.
 * The free version saves in the browser, the full version through the API.
 */

import type { GeneratedList, Group, Participant } from '@/types';

export interface DrawMeta {
  /** Name of the draw being set up, empty until the host picks one */
  name: string;
  /** Highest version drawn so far under this name, 0 before the first */
  lastVersion: number;
  /** Only in saved lists, which have their own look */
  theme?: string;
}

export interface AppSnapshot {
  meta: DrawMeta;
  participants: Participant[];
  groups: Group[];
  currentList: GeneratedList | null;
  history: GeneratedList[];
  /** Only if it is saved with the list */
  historyLimit?: number;
}

/** Every method rejects if the change could not be saved */
export interface DrawStorage {
  load(): Promise<AppSnapshot>;
  setDrawName(name: string): Promise<DrawMeta>;
  addParticipant(input: { name: string; email?: string }): Promise<Participant>;
  /** Only in the full version */
  updateParticipant?(
    id: string,
    input: { name: string; email: string }
  ): Promise<Participant>;
  /** Also removes them from groups. Groups left empty are removed. */
  removeParticipant(id: string): Promise<void>;
  /** Also removes all groups */
  clearParticipants(): Promise<void>;
  createGroup(name: string): Promise<Group>;
  addGroupMember(groupId: string, participantId: string): Promise<void>;
  /** A group left empty is removed */
  removeGroupMember(groupId: string, participantId: string): Promise<void>;
  removeGroup(id: string): Promise<void>;
  /**
   * Rejects with a readable message and changes nothing if no draw is possible
   *
   * @param confirmed - drawn on purpose although people know their match
   */
  createDraw(confirmed?: boolean): Promise<unknown>;
  selectDraw(id: string): Promise<unknown>;
  /** Sets up a new draw with the people, groups and name of an old one */
  restoreSetup(drawId: string): Promise<void>;
  /** Resolves to the receiver's name, or null if the typed name is wrong */
  reveal(
    drawId: string,
    assignmentId: string,
    typedName: string
  ): Promise<string | null>;
  clearCurrentDraw(): Promise<void>;
  clearHistory(): Promise<void>;
  /** Keeps only the newest draws, now and after each new draw */
  setHistoryLimit(count: number): Promise<void>;
  /** Clears the current draw and its name. Keeps people, groups and history. */
  startFresh(): Promise<void>;
}
