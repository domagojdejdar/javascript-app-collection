/**
 * Alpine.js store for managing groups
 */

import type { Group } from '@/types';
import { storage } from '@/storage';
import { getGroupById, validateGroupConfiguration } from '@/utils/validation';
import { attempt, translate } from './attempt';

export interface GroupsStore {
  groups: Group[];
  error: string | null;

  // Actions
  create(name: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  addParticipant(groupId: string, participantId: string): Promise<boolean>;
  removeParticipant(groupId: string, participantId: string): Promise<boolean>;
  setMember(groupId: string, participantId: string, isMember: boolean): void;
  /** Drop someone from the groups on screen after they were removed */
  forgetParticipant(participantId: string): void;
  getById(id: string): Group | undefined;
  getGroupsForParticipant(participantId: string): Group[];
  isInSameGroup(participantId1: string, participantId2: string): boolean;
  validate(): boolean;
}

export default (): GroupsStore => ({
  groups: [],
  error: null,

  /**
   * Create a new group
   * @returns true if successful, false if validation or saving fails
   */
  async create(name: string): Promise<boolean> {
    const saved = await attempt(this, () => storage.createGroup(name));
    if (saved) this.groups.push(saved.value);
    return saved !== undefined;
  },

  /**
   * Remove a group by ID
   */
  async remove(id: string): Promise<boolean> {
    const saved = await attempt(this, () => storage.removeGroup(id));
    if (saved) this.groups = this.groups.filter((g) => g.id !== id);
    return saved !== undefined;
  },

  /**
   * Add a participant to a group
   */
  async addParticipant(
    groupId: string,
    participantId: string
  ): Promise<boolean> {
    const group = this.groups.find((g) => g.id === groupId);

    if (!group) {
      this.error = translate('errors.groupNotFound', 'Group not found');
      return false;
    }

    if (group.participantIds.includes(participantId)) {
      this.error = translate(
        'errors.alreadyInGroup',
        'Participant is already in this group'
      );
      return false;
    }

    const saved = await attempt(this, () =>
      storage.addGroupMember(groupId, participantId)
    );
    // The group may have changed while this was being saved
    if (saved) this.setMember(groupId, participantId, true);
    return saved !== undefined;
  },

  /**
   * Remove a participant from a group. A group left empty is removed.
   */
  async removeParticipant(
    groupId: string,
    participantId: string
  ): Promise<boolean> {
    const group = this.groups.find((g) => g.id === groupId);

    if (!group) {
      this.error = translate('errors.groupNotFound', 'Group not found');
      return false;
    }

    const saved = await attempt(this, () =>
      storage.removeGroupMember(groupId, participantId)
    );
    if (saved) this.setMember(groupId, participantId, false);
    return saved !== undefined;
  },

  /**
   * Show someone in a group or not. A group left empty disappears.
   */
  setMember(groupId: string, participantId: string, isMember: boolean): void {
    this.groups = this.groups
      .map((group) => {
        if (group.id !== groupId) return group;
        const others = group.participantIds.filter(
          (id) => id !== participantId
        );
        return {
          ...group,
          participantIds: isMember ? [...others, participantId] : others,
        };
      })
      .filter(
        (group) => group.id !== groupId || group.participantIds.length > 0
      );
  },

  forgetParticipant(participantId: string): void {
    this.groups = this.groups
      .map((group) => ({
        ...group,
        participantIds: group.participantIds.filter(
          (id) => id !== participantId
        ),
      }))
      .filter((group) => group.participantIds.length > 0);
  },

  /**
   * Get a group by ID
   * @param id - Group ID
   */
  getById(id: string): Group | undefined {
    return getGroupById(id, this.groups);
  },

  /**
   * Get all groups that contain a specific participant
   * @param participantId - ID of the participant
   */
  getGroupsForParticipant(participantId: string): Group[] {
    return this.groups.filter((group) =>
      group.participantIds.includes(participantId)
    );
  },

  /**
   * Check if two participants are in the same group
   * @param participantId1 - First participant ID
   * @param participantId2 - Second participant ID
   */
  isInSameGroup(participantId1: string, participantId2: string): boolean {
    return this.groups.some(
      (group) =>
        group.participantIds.includes(participantId1) &&
        group.participantIds.includes(participantId2)
    );
  },

  /**
   * Validate the current group configuration
   * @returns true if valid
   */
  validate(): boolean {
    this.error = null;

    const participantsStore = (window as any).Alpine?.store('participants');
    if (!participantsStore) {
      this.error = 'Participants store not available';
      return false;
    }

    const validation = validateGroupConfiguration(
      this.groups,
      participantsStore.participants
    );

    if (!validation.isValid) {
      this.error = validation.errorMessage || 'Invalid group configuration';
      return false;
    }

    return true;
  },
});
