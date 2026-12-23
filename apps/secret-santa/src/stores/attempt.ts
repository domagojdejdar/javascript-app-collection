import { ErrorType, SecretSantaError } from '@/types';

/**
 * Turns a failure into a message in the chosen language
 */
function messageFor(error: unknown): string {
  const translate = (key: string, fallback: string): string =>
    (window as any).Alpine?.store('i18n')?.t(key) || fallback;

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
  return error.message;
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
