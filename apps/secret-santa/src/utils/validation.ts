/**
 * Validation utilities for user input and data integrity
 */

import type { Participant, Group, ValidationResult } from '@/types';
import { normalizeName, sameName } from '@/shared/rules';

export * from '@/shared/rules';

/**
 * Generates a unique ID using timestamp and random string
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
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
 * Formats a timestamp as a date and time in the given language
 */
export function formatTimestamp(timestamp: number, language: string): string {
  return new Date(timestamp).toLocaleString(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Formats a timestamp as a time from now, such as "2 hours ago"
 */
export function formatRelativeTime(
  timestamp: number,
  language: string
): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  // "always", so yesterday evening is "1 day ago", not the calendar day
  const exact = new Intl.RelativeTimeFormat(language, { numeric: 'always' });
  if (days > 0) return exact.format(-days, 'day');
  if (hours > 0) return exact.format(-hours, 'hour');
  if (minutes > 0) return exact.format(-minutes, 'minute');
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(
    0,
    'second'
  );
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
