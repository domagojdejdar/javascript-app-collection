/**
 * Validation utilities for user input and data integrity
 */

import { Participant, Group, ValidationResult } from '@/types';

/**
 * Generates a unique ID using timestamp and random string
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Trims a name and stores accents in one consistent form, so that
 * "Ž" typed as one character or as "Z" plus an accent is the same name
 */
export function normalizeName(value: string): string {
  return value.trim().normalize('NFC');
}

/**
 * Compares two names, ignoring case, outer spaces and accent encoding
 */
export function sameName(a: string, b: string): boolean {
  return normalizeName(a).toLowerCase() === normalizeName(b).toLowerCase();
}

/**
 * Validates the name of a draw
 */
export function validateDrawName(name: string): ValidationResult {
  const normalized = normalizeName(name);

  if (
    normalized.length < 2 ||
    normalized.length > 60 ||
    /\p{Cc}/u.test(normalized)
  ) {
    return {
      isValid: false,
      errorMessage: 'Name the draw first (2 to 60 characters).',
      errorKey: 'draw.nameRequired',
    };
  }

  return {
    isValid: true,
  };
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

/**
 * Validates name input for verification modal
 */
export function validateVerificationName(
  inputName: string,
  expectedName: string
): ValidationResult {
  if (inputName.trim().length === 0) {
    return {
      isValid: false,
      errorMessage: 'Please enter your name',
    };
  }

  // Case-insensitive comparison
  if (!sameName(inputName, expectedName)) {
    return {
      isValid: false,
      errorMessage: 'Name does not match. Please try again.',
    };
  }

  return {
    isValid: true,
  };
}

/**
 * Sanitizes a string for safe display (prevents XSS)
 */
export function sanitizeString(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
}

/**
 * Formats a timestamp to a readable date string
 */
export function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  };

  return date.toLocaleDateString(undefined, options);
}

/**
 * Formats a timestamp to a relative time string (e.g., "2 hours ago")
 */
export function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diff = now - timestamp;

  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) {
    return `${days} day${days > 1 ? 's' : ''} ago`;
  } else if (hours > 0) {
    return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  } else if (minutes > 0) {
    return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  } else {
    return 'Just now';
  }
}

/**
 * Checks if localStorage is available and functional
 */
export function isLocalStorageAvailable(): boolean {
  try {
    const testKey = '__localStorage_test__';
    localStorage.setItem(testKey, 'test');
    localStorage.removeItem(testKey);
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Creates a participant object from a name
 */
export function createParticipant(name: string): Participant {
  return {
    id: generateId(),
    name: normalizeName(name),
    createdAt: Date.now(),
  };
}

/**
 * Creates a group object from a name
 */
export function createGroup(name: string): Group {
  return {
    id: generateId(),
    name: normalizeName(name),
    participantIds: [],
    createdAt: Date.now(),
  };
}

/**
 * Debounce function for input handlers
 */
export function debounce<T extends (...args: unknown[]) => void>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  return function executedFunction(...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      func(...args);
    };

    if (timeout) {
      clearTimeout(timeout);
    }
    timeout = setTimeout(later, wait);
  };
}

/**
 * Gets a participant by ID
 */
export function getParticipantById(
  id: string,
  participants: Participant[]
): Participant | undefined {
  return participants.find((p) => p.id === id);
}

/**
 * Gets a group by ID
 */
export function getGroupById(id: string, groups: Group[]): Group | undefined {
  return groups.find((g) => g.id === id);
}
