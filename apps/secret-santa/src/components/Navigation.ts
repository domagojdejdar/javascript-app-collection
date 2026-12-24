/**
 * Alpine component for hamburger menu navigation
 */

import {
  navigateTo,
  getCurrentPage,
  onPageChange,
  type PageName,
} from '@/utils/router';
import { showConfirm } from '@/utils/modal';
import { resetSession } from './reset-session';

export default () => ({
  isMenuOpen: false,
  currentPage: 'home' as PageName,

  init() {
    // Subscribe to page changes
    onPageChange((page) => {
      this.currentPage = page;
      this.isMenuOpen = false; // Close menu on navigation
    });

    // Set initial page
    this.currentPage = getCurrentPage();
  },

  /**
   * Get participants store
   */
  get participantsStore() {
    return (window as any).Alpine?.store('participants');
  },

  /**
   * Get groups store
   */
  get groupsStore() {
    return (window as any).Alpine?.store('groups');
  },

  /**
   * Get history store
   */
  get historyStore() {
    return (window as any).Alpine?.store('history');
  },

  /**
   * Get i18n store
   */
  get i18nStore() {
    return (window as any).Alpine?.store('i18n');
  },

  /**
   * Check if there's any session data (participants, groups, or current list)
   */
  get hasSessionData(): boolean {
    const hasParticipants = this.participantsStore?.count() > 0;
    const hasGroups = this.groupsStore?.groups?.length > 0;
    const hasCurrentList = this.historyStore?.currentList !== null;
    return hasParticipants || hasGroups || hasCurrentList;
  },

  /**
   * Translate a key
   */
  t(key: string, options?: any): string {
    return this.i18nStore?.t(key, options) || key;
  },

  /**
   * Get the label for the get started button
   */
  get getStartedLabel(): string {
    return this.hasSessionData
      ? this.t('nav.continue')
      : this.t('nav.getStarted');
  },

  /**
   * Toggle menu open/close
   */
  toggleMenu() {
    this.isMenuOpen = !this.isMenuOpen;
  },

  /**
   * Close menu
   */
  closeMenu() {
    this.isMenuOpen = false;
  },

  /**
   * Navigate to a page
   */
  goTo(page: PageName) {
    this.closeMenu();
    navigateTo(page);
  },

  /**
   * Start/continue action - goes to participants
   */
  handleGetStarted() {
    this.closeMenu();
    navigateTo('participants');
  },

  /**
   * Reset current session - clears participants, groups, and current list
   * Returns to homepage
   */
  resetCurrentSession() {
    showConfirm('config.resetSession.prompt', () => {
      this.executeReset();
    });
  },

  /**
   * Execute the session reset
   */
  async executeReset() {
    if (!(await resetSession())) return;

    // Close menu and navigate to home
    this.closeMenu();
    navigateTo('home');
  },

  /**
   * Check if on a specific page
   */
  isActive(page: PageName): boolean {
    return this.currentPage === page;
  },

  /** The ones there is room for in the header */
  get mainItems() {
    const names = ['participants', 'groups', 'assignments', 'history'];
    return this.menuItems.filter(({ name }) => names.includes(name));
  },

  /**
   * Get menu items
   */
  get menuItems() {
    return [
      { name: 'home', label: this.t('nav.home') },
      { name: 'participants', label: this.t('nav.participants') },
      { name: 'groups', label: this.t('nav.groups') },
      { name: 'assignments', label: this.t('nav.assignments') },
      { name: 'history', label: this.t('nav.history') },
      { name: 'config', label: this.t('nav.config') },
      { name: 'how-to', label: this.t('nav.howTo') },
    ];
  },
});
