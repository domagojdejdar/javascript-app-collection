import { storage } from '@/storage';
import { ErrorType, SecretSantaError } from '@/types';

/**
 * Gets a text in the chosen language
 */
export function translate(
  key: string,
  fallback: string,
  params?: Record<string, string | number>
): string {
  return (window as any).Alpine?.store('i18n')?.t(key, params) || fallback;
}

/**
 * Turns a failure into a message in the chosen language
 */
function messageFor(error: unknown): string {
  if (
    !(error instanceof SecretSantaError) ||
    error.type === ErrorType.STORAGE_ERROR
  ) {
    return translate(
      'errors.saveFailed',
      'Failed to save. Your browser storage might be full.'
    );
  }
  if (error.type === ErrorType.GENERATION_FAILED) {
    return translate('errors.noValidDraw', error.message);
  }
  return error.key
    ? translate(error.key, error.message, error.params)
    : error.message;
}

/** Where a failure is shown. The key says which text it is. */
export interface ErrorHolder {
  error: string | null;
  errorKey?: string | null;
}

/** Whether the failure shown is about this field of a person */
export function isAbout(store: ErrorHolder, field: 'name' | 'email'): boolean {
  return !!store.error && !!store.errorKey?.startsWith(`errors.${field}`);
}

/** Changes that are being saved right now */
const running = new Set<Promise<unknown>>();

/** Resolves when every change made so far is saved or has failed */
export async function whenSaved(): Promise<void> {
  await Promise.allSettled([...running]);
}

/**
 * Runs a change that must be saved, and puts any failure in store.error
 *
 * @returns the saved result, or undefined if it failed or if another list
 *   was opened in the meantime
 */
export async function attempt<T>(
  store: ErrorHolder,
  work: () => Promise<T>
): Promise<{ value: T } | undefined> {
  const usedStorage = storage;
  store.error = null;
  store.errorKey = null;

  try {
    const saving = work();
    running.add(saving);
    const value = await saving.finally(() => running.delete(saving));
    return storage === usedStorage ? { value } : undefined;
  } catch (error) {
    if (storage !== usedStorage) return undefined;
    store.error = messageFor(error);
    store.errorKey = (error instanceof SecretSantaError && error.key) || null;
    return undefined;
  }
}
