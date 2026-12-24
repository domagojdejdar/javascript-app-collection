/**
 * Rules for names, people and groups, shared by the browser and the server.
 * No browser features here.
 */

import type { Group, Participant, ValidationResult } from '../types';

/**
 * Trims a name and stores accents in one consistent form, so that
 * "Ž" typed as one character or as "Z" plus an accent is the same name
 */
export function normalizeName(value: string): string {
  return value.trim().normalize('NFC');
}

/** Names with the same key count as the same name */
export function nameKey(value: string): string {
  return normalizeName(value).toLowerCase();
}

/**
 * Compares two names, ignoring case, outer spaces and accent encoding
 */
export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b);
}

/** Draw and list names: 2 to 60 characters on one line */
function validateTitle(
  name: string,
  errorMessage: string,
  errorKey: string
): ValidationResult {
  const normalized = normalizeName(name);
  const isValid =
    normalized.length >= 2 &&
    normalized.length <= 60 &&
    !/\p{Cc}/u.test(normalized);
  return isValid ? { isValid } : { isValid, errorMessage, errorKey };
}

/**
 * Validates the name of a draw
 */
export function validateDrawName(name: string): ValidationResult {
  return validateTitle(
    name,
    'Name the draw first (2 to 60 characters).',
    'draw.nameRequired'
  );
}

/**
 * Validates the name of a saved list (full version)
 */
export function validateListName(name: string): ValidationResult {
  return validateTitle(
    name,
    'Name the list (2 to 60 characters).',
    'lists.nameRequired'
  );
}

/** Most people one draw can have */
export const MAX_PARTICIPANTS = 100;

/**
 * Validates that one more person fits in the draw
 */
export function validateParticipantLimit(count: number): ValidationResult {
  if (count >= MAX_PARTICIPANTS) {
    return {
      isValid: false,
      errorMessage: `A draw can have at most ${MAX_PARTICIPANTS} people.`,
      errorKey: 'errors.tooManyPeople',
      errorParams: { max: MAX_PARTICIPANTS },
    };
  }

  return {
    isValid: true,
  };
}

/**
 * Validates a participant name
 */
export function validateParticipantName(
  name: string,
  existingParticipants: Participant[] = []
): ValidationResult {
  // Trim whitespace
  const trimmedName = normalizeName(name);

  // Check if empty
  if (trimmedName.length === 0) {
    return {
      isValid: false,
      errorMessage: 'Name cannot be empty',
      errorKey: 'errors.nameEmpty',
    };
  }

  // Check minimum length
  if (trimmedName.length < 2) {
    return {
      isValid: false,
      errorMessage: 'Name must be at least 2 characters long',
      errorKey: 'errors.nameTooShort',
    };
  }

  // Check maximum length
  if (trimmedName.length > 50) {
    return {
      isValid: false,
      errorMessage: 'Name cannot exceed 50 characters',
      errorKey: 'errors.nameTooLong',
    };
  }

  // Check for special characters (allow letters in any language, numbers, spaces, hyphens, apostrophes)
  const validNamePattern = /^[\p{L}\p{M}0-9 \-']+$/u;
  if (!validNamePattern.test(trimmedName)) {
    return {
      isValid: false,
      errorMessage: 'Name contains invalid characters',
      errorKey: 'errors.nameInvalid',
    };
  }

  // Check for duplicates (case-insensitive)
  const isDuplicate = existingParticipants.some((p) =>
    sameName(p.name, trimmedName)
  );

  if (isDuplicate) {
    return {
      isValid: false,
      errorMessage: 'A participant with this name already exists',
      errorKey: 'errors.nameTaken',
    };
  }

  return {
    isValid: true,
  };
}

/**
 * Validates a group name
 */
export function validateGroupName(
  name: string,
  existingGroups: Group[] = []
): ValidationResult {
  // Trim whitespace
  const trimmedName = normalizeName(name);

  // Check if empty
  if (trimmedName.length === 0) {
    return {
      isValid: false,
      errorMessage: 'Group name cannot be empty',
      errorKey: 'errors.groupNameEmpty',
    };
  }

  // Check minimum length
  if (trimmedName.length < 2) {
    return {
      isValid: false,
      errorMessage: 'Group name must be at least 2 characters long',
      errorKey: 'errors.groupNameTooShort',
    };
  }

  // Check maximum length
  if (trimmedName.length > 30) {
    return {
      isValid: false,
      errorMessage: 'Group name cannot exceed 30 characters',
      errorKey: 'errors.groupNameTooLong',
    };
  }

  // Check for duplicates (case-insensitive)
  const isDuplicate = existingGroups.some((g) => sameName(g.name, trimmedName));

  if (isDuplicate) {
    return {
      isValid: false,
      errorMessage: 'A group with this name already exists',
      errorKey: 'errors.groupNameTaken',
    };
  }

  return {
    isValid: true,
  };
}

/**
 * Validates group configuration before generating assignments
 */
export function validateGroupConfiguration(
  groups: Group[],
  participants: Participant[]
): ValidationResult {
  // Check if any group is empty
  const emptyGroup = groups.find((g) => g.participantIds.length === 0);
  if (emptyGroup) {
    return {
      isValid: false,
      errorMessage: `Group "${emptyGroup.name}" is empty. Please add participants or remove the group.`,
      errorKey: 'errors.groupEmpty',
      errorParams: { name: emptyGroup.name },
    };
  }

  // Check if any group has only one member
  const singleMemberGroup = groups.find((g) => g.participantIds.length === 1);
  if (singleMemberGroup) {
    return {
      isValid: false,
      errorMessage: `Group "${singleMemberGroup.name}" has only one member. Groups should have at least 2 members or be removed.`,
      errorKey: 'errors.groupTooSmall',
      errorParams: { name: singleMemberGroup.name },
    };
  }

  // Check if any group contains all participants
  const fullGroup = groups.find(
    (g) => g.participantIds.length === participants.length
  );
  if (fullGroup) {
    return {
      isValid: false,
      errorMessage: `Group "${fullGroup.name}" contains all participants. This makes it impossible to generate assignments.`,
      errorKey: 'errors.groupHasEveryone',
      errorParams: { name: fullGroup.name },
    };
  }

  // Check if any group contains invalid participant IDs
  const participantIds = new Set(participants.map((p) => p.id));
  for (const group of groups) {
    const invalidIds = group.participantIds.filter(
      (id) => !participantIds.has(id)
    );
    if (invalidIds.length > 0) {
      return {
        isValid: false,
        errorMessage: `Group "${group.name}" contains participants that no longer exist.`,
        errorKey: 'errors.groupUnknownPeople',
        errorParams: { name: group.name },
      };
    }
  }

  return {
    isValid: true,
  };
}

/**
 * Validates that there are enough participants for Secret Santa
 */
export function validateMinimumParticipants(
  participants: Participant[]
): ValidationResult {
  if (participants.length < 2) {
    return {
      isValid: false,
      errorMessage: 'At least 2 participants are required for Secret Santa',
      errorKey: 'errors.tooFewPeople',
    };
  }

  return {
    isValid: true,
  };
}
