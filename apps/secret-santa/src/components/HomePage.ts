/**
 * Alpine component for Home page
 */

import { showStoreError } from '@/utils/modal';
import { navigateTo } from '@/utils/router';

export default () => ({
  /**
   * Check if there are saved people, groups or a draw to continue with
   */
  get hasSavedSetup(): boolean {
    const store = (name: string) => (window as any).Alpine?.store(name);
    return (
      store('participants')?.count() > 0 ||
      store('groups')?.groups.length > 0 ||
      Boolean(store('history')?.currentList)
    );
  },

  /**
   * Start a new draw with the same people and groups
   */
  async startFresh() {
    const history = (window as any).Alpine?.store('history');
    if (await history?.startFresh()) {
      this.goTo('participants');
    } else {
      showStoreError('history');
    }
  },

  /**
   * Navigate to a page
   */
  goTo(page: string) {
    navigateTo(page as any);
  },

  /**
   * Get participant count from store
   */
  get participantCount(): number {
    const store = (window as any).Alpine?.store('participants');
    return store?.count() || 0;
  },
});
