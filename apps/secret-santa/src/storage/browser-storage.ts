/**
 * Saves everything in this browser's localStorage
 */

import {
  ErrorType,
  SecretSantaError,
  StorageKeys,
  type GeneratedList,
  type ValidationResult,
} from '@/types';
import {
  generateAssignments,
  validateAssignments,
} from '@/utils/assignment-logic';
import * as local from '@/utils/local-storage';
import {
  createGroup,
  createParticipant,
  generateId,
  normalizeName,
  sameName,
  validateDrawName,
  validateGroupConfiguration,
  validateGroupName,
  validateMinimumParticipants,
  validateParticipantLimit,
  validateParticipantName,
} from '@/utils/validation';
import type { DrawMeta, DrawStorage } from './types';

function loadMeta(): DrawMeta {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(StorageKeys.DRAW_META) ?? 'null'
    );
    if (
      typeof parsed?.name === 'string' &&
      Number.isInteger(parsed.lastVersion) &&
      parsed.lastVersion >= 0
    ) {
      return { name: parsed.name, lastVersion: parsed.lastVersion };
    }
  } catch {
    // Unreadable: ask for the name again
  }
  return { name: '', lastVersion: 0 };
}

function saveMeta(meta: DrawMeta): void {
  localStorage.setItem(StorageKeys.DRAW_META, JSON.stringify(meta));
}

const versionKey = (name: string) => normalizeName(name).toLowerCase();

/**
 * Highest version drawn under each name, kept after old draws leave history
 */
function loadVersions(): Map<string, number> {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(StorageKeys.DRAW_VERSIONS) ?? '[]'
    );
    if (Array.isArray(parsed)) {
      return new Map(
        parsed.filter(
          (entry): entry is [string, number] =>
            Array.isArray(entry) &&
            typeof entry[0] === 'string' &&
            Number.isInteger(entry[1]) &&
            entry[1] > 0
        )
      );
    }
  } catch {
    // Unreadable: history still knows the recent versions
  }
  return new Map();
}

function saveVersion(name: string, version: number): void {
  const versions = loadVersions().set(versionKey(name), version);
  localStorage.setItem(
    StorageKeys.DRAW_VERSIONS,
    JSON.stringify([...versions])
  );
}

function metaFor(name: string): DrawMeta {
  const previous = loadMeta();
  const current = local.loadCurrentList();
  const versions = [...local.loadHistory(), ...(current ? [current] : [])]
    .filter((list) => sameName(list.name ?? '', name))
    .map((list) => list.version ?? 0);

  if (sameName(previous.name, name)) versions.push(previous.lastVersion);
  versions.push(loadVersions().get(versionKey(name)) ?? 0);

  return { name: normalizeName(name), lastVersion: Math.max(0, ...versions) };
}

function assertValid(
  result: ValidationResult,
  type = ErrorType.VALIDATION_ERROR
): void {
  if (!result.isValid) {
    throw new SecretSantaError(
      type,
      result.errorMessage ?? 'Invalid input',
      result.errorKey,
      result.errorParams
    );
  }
}

/**
 * Runs a change and puts everything back if any part of it fails
 */
async function change<T>(work: () => T): Promise<T> {
  const before = Object.values(StorageKeys).map(
    (key) => [key, localStorage.getItem(key)] as const
  );

  try {
    return work();
  } catch (error) {
    for (const [key, value] of before) {
      if (localStorage.getItem(key) === value) continue;
      // Free the space first, so restoring the old value fits
      localStorage.removeItem(key);
      if (value !== null) localStorage.setItem(key, value);
    }
    throw error;
  }
}

function findDraw(id: string): GeneratedList {
  const current = local.loadCurrentList();
  const draw =
    current?.id === id
      ? current
      : local.loadHistory().find((list) => list.id === id);

  if (!draw) {
    throw new SecretSantaError(
      ErrorType.VALIDATION_ERROR,
      'List not found in history',
      'errors.drawNotFound'
    );
  }
  return draw;
}

function saveMembers(
  groupId: string,
  update: (members: string[]) => string[]
): void {
  local.saveGroups(
    local
      .loadGroups()
      .map((group) =>
        group.id === groupId
          ? { ...group, participantIds: update(group.participantIds) }
          : group
      )
      .filter(
        (group) => group.id !== groupId || group.participantIds.length > 0
      )
  );
}

export function createBrowserStorage() {
  return {
    async load() {
      return {
        meta: loadMeta(),
        participants: local.loadParticipants(),
        groups: local.loadGroups(),
        currentList: local.loadCurrentList(),
        history: local.loadHistory(),
      };
    },

    setDrawName: (name) =>
      change(() => {
        assertValid(validateDrawName(name));
        const meta = metaFor(name);
        saveMeta(meta);
        return meta;
      }),

    addParticipant: ({ name }) =>
      change(() => {
        const participants = local.loadParticipants();
        assertValid(validateParticipantLimit(participants.length));
        assertValid(validateParticipantName(name, participants));
        const participant = createParticipant(name);
        local.saveParticipants([...participants, participant]);
        return participant;
      }),

    removeParticipant: (id) =>
      change(() => {
        local.saveParticipants(
          local.loadParticipants().filter((p) => p.id !== id)
        );
        local.saveGroups(
          local
            .loadGroups()
            .map((group) => ({
              ...group,
              participantIds: group.participantIds.filter((p) => p !== id),
            }))
            .filter((group) => group.participantIds.length > 0)
        );
      }),

    clearParticipants: () =>
      change(() => {
        local.clearParticipants();
        local.clearGroups();
      }),

    createGroup: (name) =>
      change(() => {
        const groups = local.loadGroups();
        assertValid(validateGroupName(name, groups));
        const group = createGroup(name);
        local.saveGroups([...groups, group]);
        return group;
      }),

    addGroupMember: (groupId, participantId) =>
      change(() =>
        saveMembers(groupId, (members) => [
          ...members.filter((id) => id !== participantId),
          participantId,
        ])
      ),

    removeGroupMember: (groupId, participantId) =>
      change(() =>
        saveMembers(groupId, (members) =>
          members.filter((id) => id !== participantId)
        )
      ),

    removeGroup: (id) =>
      change(() => {
        local.saveGroups(local.loadGroups().filter((g) => g.id !== id));
      }),

    restoreSetup: (drawId) =>
      change(() => {
        const draw = findDraw(drawId);
        local.saveParticipants(draw.participants);
        local.saveGroups(draw.groups);
        local.clearCurrentList();
        saveMeta(draw.name ? metaFor(draw.name) : { name: '', lastVersion: 0 });
      }),

    createDraw: () =>
      change(() => {
        const { name } = loadMeta();
        const participants = local.loadParticipants();
        const groups = local.loadGroups();

        assertValid(validateDrawName(name));
        assertValid(
          validateMinimumParticipants(participants),
          ErrorType.INSUFFICIENT_PARTICIPANTS
        );
        assertValid(
          validateGroupConfiguration(groups, participants),
          ErrorType.INVALID_GROUP_CONFIGURATION
        );

        const result = generateAssignments(participants, groups);
        if (!result.success || !result.assignments) {
          throw new SecretSantaError(
            ErrorType.GENERATION_FAILED,
            result.error ?? 'Failed to generate assignments'
          );
        }

        const version = metaFor(name).lastVersion + 1;
        const draw: GeneratedList = {
          id: generateId(),
          name,
          version,
          timestamp: Date.now(),
          assignments: result.assignments,
          participants,
          groups,
        };

        local.saveCurrentList(draw);
        local.saveToHistory(draw);
        saveMeta({ name, lastVersion: version });
        saveVersion(name, version);
        return draw;
      }),

    selectDraw: (id) =>
      change(() => {
        const draw = findDraw(id);
        if (
          !validateAssignments(draw.assignments, draw.participants, draw.groups)
        ) {
          throw new SecretSantaError(
            ErrorType.VALIDATION_ERROR,
            'This historical list contains invalid assignments',
            'errors.drawInvalid'
          );
        }
        local.saveCurrentList(draw);
        if (draw.name) saveMeta(metaFor(draw.name));
        return draw;
      }),

    reveal: (drawId, assignmentId, typedName) =>
      change(() => {
        const draw = findDraw(drawId);
        const assignment = draw.assignments.find((a) => a.id === assignmentId);
        const nameOf = (id?: string) =>
          draw.participants.find((p) => p.id === id)?.name;
        const giver = nameOf(assignment?.giverId);
        const receiver = nameOf(assignment?.receiverId);

        if (!assignment || !giver || !receiver) {
          throw new SecretSantaError(
            ErrorType.VALIDATION_ERROR,
            'Assignment not found',
            'errors.matchNotFound'
          );
        }
        if (!sameName(typedName, giver)) return null;

        assignment.revealed = true;
        assignment.revealedAt = Date.now();
        if (local.loadCurrentList()?.id === drawId) local.saveCurrentList(draw);
        local.updateHistoryEntry(draw);
        return receiver;
      }),

    clearCurrentDraw: () => change(() => local.clearCurrentList()),

    clearHistory: () => change(() => local.clearHistory()),

    // The limit itself is saved with the other settings
    setHistoryLimit: (maxCount) =>
      change(() => {
        localStorage.setItem(
          StorageKeys.HISTORY,
          JSON.stringify(local.loadHistory().slice(0, maxCount))
        );
      }),

    startFresh: () =>
      change(() => {
        local.clearCurrentList();
        saveMeta({ name: '', lastVersion: 0 });
      }),
  } satisfies DrawStorage;
}
