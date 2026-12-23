import { SecretSantaError } from '@/types';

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
    store.error =
      error instanceof SecretSantaError
        ? error.message
        : 'Failed to save data. Please try again.';
    return undefined;
  }
}
