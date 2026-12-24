import { showStoreError } from '@/utils/modal';

/**
 * Clears the current draw, people and groups. History stays.
 *
 * @returns false, after showing why, if anything could not be cleared
 */
export async function resetSession(): Promise<boolean> {
  const store = (name: string) => (window as any).Alpine.store(name);

  if (!(await store('history').startFresh())) {
    showStoreError('history');
    return false;
  }
  if (!(await store('participants').clear())) {
    showStoreError('participants');
    return false;
  }
  return true;
}
