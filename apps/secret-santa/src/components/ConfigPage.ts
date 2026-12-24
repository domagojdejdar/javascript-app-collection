/**
 * Alpine component for Configuration page
 */

import { showAlert, showConfirm, showStoreError } from '@/utils/modal';
import { resetSession } from './reset-session';

export default () => ({
  tempMaxHistoryCount: 5,
  hasUnsavedChanges: false,

  /**
   * Get i18n store
   */
  get i18nStore() {
    return (window as any).Alpine?.store('i18n');
  },

  /**
   * Get config store
   */
  get configStore() {
    return (window as any).Alpine?.store('config');
  },

  /**
   * Get history store
   */
  get historyStore() {
    return (window as any).Alpine?.store('history');
  },

  /**
   * Initialize component
   */
  init() {
    this.cancelMaxHistoryCount();
    // In the full version each list has its own limit
    (this as any).$watch?.('maxHistoryCount', () =>
      this.cancelMaxHistoryCount()
    );
  },

  /**
   * Get current max history count
   */
  get maxHistoryCount(): number {
    return this.configStore?.maxHistoryCount || 5;
  },

  /**
   * Get current allow history assignment view setting
   */
  get allowHistoryAssignmentView(): boolean {
    return this.configStore?.allowHistoryAssignmentView || false;
  },

  /**
   * Get current history count
   */
  get currentHistoryCount(): number {
    return this.historyStore?.history?.length || 0;
  },

  /**
   * Update max history count input
   */
  updateMaxHistoryInput(value: string) {
    const num = parseInt(value, 10);
    if (!isNaN(num)) {
      this.tempMaxHistoryCount = num;
      this.hasUnsavedChanges = num !== this.maxHistoryCount;
    }
  },

  /**
   * Save max history count
   */
  async saveMaxHistoryCount() {
    if (this.tempMaxHistoryCount < 1 || this.tempMaxHistoryCount > 50) {
      showAlert('config.maxHistory.error');
      return;
    }

    await this.change(() =>
      this.configStore?.setMaxHistoryCount(this.tempMaxHistoryCount)
    );
  },

  /**
   * Change the settings, and say if that failed or removed old draws
   */
  async change(work: () => Promise<boolean>) {
    const before = this.currentHistoryCount;
    if (!(await work())) {
      showStoreError('history');
      return;
    }
    this.cancelMaxHistoryCount();

    const removed = before - this.currentHistoryCount;
    if (removed > 0) {
      showAlert('config.maxHistory.trimmed', { count: removed });
    }
  },

  /**
   * Cancel max history count changes
   */
  cancelMaxHistoryCount() {
    this.tempMaxHistoryCount = this.maxHistoryCount;
    this.hasUnsavedChanges = false;
  },

  /**
   * Toggle allow history assignment view
   */
  toggleAllowHistoryAssignmentView() {
    this.configStore?.setAllowHistoryAssignmentView(
      !this.allowHistoryAssignmentView
    );
  },

  /**
   * Reset all settings to defaults
   */
  resetToDefaults() {
    showConfirm('config.resetDefaults.prompt', () => {
      void this.change(() => this.configStore?.resetToDefaults());
    });
  },

  /**
   * Reset current session (clear participants, groups, and current list)
   * If current list has assignments, it will be kept in history
   */
  resetCurrentSession() {
    showConfirm('config.resetSession.prompt', async () => {
      if (!(await resetSession())) return;

      showAlert('config.resetSession.success');
    });
  },
});
