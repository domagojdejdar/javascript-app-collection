/**
 * Alpine component for managing page visibility
 */

import { getCurrentPage, onPageChange, type PageName } from '@/utils/router';

const TITLES: Record<PageName, string> = {
  home: 'home.title',
  participants: 'participants.manageTitle',
  groups: 'groups.createTitle',
  assignments: 'assignments.title',
  history: 'history.title',
  config: 'config.title',
  'how-to': 'howTo.title',
};

export default () => ({
  currentPage: 'home' as PageName,

  init() {
    // Subscribe to page changes
    onPageChange((page) => {
      this.currentPage = page;
    });

    // Set initial page
    this.currentPage = getCurrentPage();
  },

  /** The heading in the page's header */
  get title(): string {
    const { store } = (window as any).Alpine;
    const t = (key: string): string => store('i18n').t(key);
    if (this.currentPage === 'assignments' && store('draw').name) {
      return store('draw').name;
    }
    return t(TITLES[this.currentPage]);
  },

  /** One sentence below the heading, if there is something to say */
  get lead(): string {
    const { store } = (window as any).Alpine;
    const t = (key: string): string => store('i18n').t(key);
    if (this.currentPage === 'home') return t('home.subtitle');
    if (this.currentPage === 'groups') return t('groups.description');
    if (this.currentPage === 'assignments' && store('history').currentList) {
      return t('assignments.clickToReveal');
    }
    return '';
  },

  /**
   * Check if a specific page is active
   */
  isPage(page: PageName): boolean {
    return this.currentPage === page;
  },
});
