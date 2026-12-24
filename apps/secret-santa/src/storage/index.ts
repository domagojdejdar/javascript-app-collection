import { createBrowserStorage } from './browser-storage';
import type { DrawStorage } from './types';

export let storage: DrawStorage = createBrowserStorage();

/**
 * Save somewhere else from now on. Answers still on their way from the old
 * storage are ignored.
 */
export function useStorage(next: DrawStorage): void {
  storage = next;
}
