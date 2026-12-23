/**
 * Alpine.js store for managing participants
 */

import type { Participant } from '@/types';
import { storage } from '@/storage';
import { getParticipantById, sameName } from '@/utils/validation';
import { attempt } from './attempt';

export interface ParticipantsStore {
  participants: Participant[];
  error: string | null;
  errorKey: string | null;

  // Actions
  add(name: string, email?: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  clear(): Promise<boolean>;
  getById(id: string): Participant | undefined;
  exists(name: string): boolean;
  count(): number;
}

export default (): ParticipantsStore => ({
  participants: [],
  error: null,
  errorKey: null,

  /**
   * Add a new participant
   * @param name - Name of the participant to add
   * @param email - Address, only in the full version
   * @returns true if successful, false if validation or saving fails
   */
  async add(name: string, email?: string): Promise<boolean> {
    const saved = await attempt(this, () =>
      storage.addParticipant({ name, email })
    );
    if (saved) this.participants.push(saved.value);
    return saved !== undefined;
  },

  /**
   * Remove a participant, also from their groups
   * @param id - ID of the participant to remove
   */
  async remove(id: string): Promise<boolean> {
    const saved = await attempt(this, () => storage.removeParticipant(id));
    if (!saved) return false;

    this.participants = this.participants.filter((p) => p.id !== id);
    (window as any).Alpine?.store('groups')?.forgetParticipant(id);
    return true;
  },

  /**
   * Clear all participants and groups
   */
  async clear(): Promise<boolean> {
    const saved = await attempt(this, () => storage.clearParticipants());
    if (!saved) return false;

    this.participants = [];
    const groupsStore = (window as any).Alpine?.store('groups');
    if (groupsStore) groupsStore.groups = [];
    return true;
  },

  /**
   * Get a participant by ID
   * @param id - Participant ID
   */
  getById(id: string): Participant | undefined {
    return getParticipantById(id, this.participants);
  },

  /**
   * Check if a participant with the given name exists (case-insensitive)
   * @param name - Name to check
   */
  exists(name: string): boolean {
    return this.participants.some((p) => sameName(p.name, name));
  },

  /**
   * Get the count of participants
   */
  count(): number {
    return this.participants.length;
  },
});
