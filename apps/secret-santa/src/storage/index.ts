import { createBrowserStorage } from './browser-storage';
import type { DrawStorage } from './types';

export const storage: DrawStorage = createBrowserStorage();
