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

/**
 * Runs a change that must be saved, and puts any failure in store.error
 *
 * @returns the saved result, or undefined if it failed
 */
export async function attempt<T>(
  store: { error: string | null },
  work: () => Promise<T>
): Promise<{ value: T } | undefined> {
  store.error = null;

  try {
    return { value: await work() };
  } catch (error) {
    store.error = messageFor(error);
    return undefined;
  }
}
