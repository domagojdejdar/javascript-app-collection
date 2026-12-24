/**
 * Alpine component for viewing and managing assignment history
 */

import type { Assignment, GeneratedList } from '@/types';
import { formatTimestamp, formatRelativeTime } from '@/utils/validation';
import { showAlert, showConfirm, showStoreError } from '@/utils/modal';
import { navigateTo, onPageChange } from '@/utils/router';
import { createRevealTimer, type RevealTimer } from '@/utils/reveal-timer';
import { initialOf } from '@/utils/people-view';
import { confirmReveal, createRevealModal, resetRevealModal } from './reveal';

export default () => ({
  isOpen: false,
  selectedListId: null as string | null,
  verificationModal: createRevealModal(),
  revealTimer: null as RevealTimer | null,
  checkInputId: 'history-verification-name-input',
  initialOf,

  /** Whether the row of this person is open */
  isChecking(assignment: Assignment): boolean {
    return this.verificationModal.assignment?.id === assignment.id;
  },

  toggleCheck(assignment: Assignment) {
    if (this.isChecking(assignment)) this.closeVerificationModal();
    else this.openVerificationModal(assignment);
  },

  /**
   * Get i18n store
   */
  get i18nStore() {
    return (window as any).Alpine?.store('i18n');
  },

  /**
   * Get the history store
   */
  get historyStore() {
    return (window as any).Alpine?.store('history');
  },

  /**
   * Get the config store
   */
  get configStore() {
    return (window as any).Alpine?.store('config');
  },

  /**
   * Check if viewing assignments in history is allowed
   */
  get allowHistoryAssignmentView(): boolean {
    return this.configStore?.allowHistoryAssignmentView || false;
  },

  /**
   * Get history
   */
  get history(): GeneratedList[] {
    return this.historyStore?.history || [];
  },

  /**
   * Get the open list, or null if none is open or it no longer exists
   */
  get selectedList(): GeneratedList | null {
    return this.history.find((list) => list.id === this.selectedListId) ?? null;
  },

  /**
   * Check if there's any history
   */
  get hasHistory(): boolean {
    return this.history.length > 0;
  },

  /**
   * Get current list ID
   */
  get currentListId(): string | null {
    return this.historyStore?.currentList?.id || null;
  },

  /**
   * Open the modal
   */
  open() {
    this.isOpen = true;
    this.selectedListId = null;
  },

  /**
   * Close the modal
   */
  close() {
    this.closeVerificationModal();
    this.isOpen = false;
    this.selectedListId = null;
  },

  /**
   * Select a list for preview
   */
  selectList(list: GeneratedList) {
    this.closeVerificationModal();
    this.selectedListId = list.id;
  },

  /**
   * Deselect list
   */
  deselectList() {
    this.closeVerificationModal();
    this.selectedListId = null;
  },

  /**
   * Load a list from history
   */
  async loadList(listId: string) {
    const success = await this.historyStore?.loadFromHistory(listId);

    if (success) {
      this.close();

      // Scroll to assignment viewer
      (this as any).$nextTick(() => {
        const assignmentViewer = document.getElementById('assignment-viewer');
        assignmentViewer?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  },

  /**
   * Remake a list with the same participants and groups
   */
  remakeWithSameSettings(list: GeneratedList) {
    showConfirm('history.remakePrompt', () => {
      this.executeRemake(list);
    });
  },

  /**
   * Execute the remake operation
   */
  async executeRemake(list: GeneratedList) {
    if (!(await this.historyStore?.remake(list))) {
      showStoreError('history');
      return;
    }

    this.close();
    navigateTo('participants');
  },

  /**
   * Clear all history
   */
  clearHistory() {
    showConfirm(
      'history.clearPrompt',
      async () => {
        if (await this.historyStore?.clearHistory()) {
          this.close();
        } else {
          showStoreError('history');
        }
      },
      { count: this.history.length }
    );
  },

  /**
   * Check if this is the current list
   */
  isCurrentList(listId: string): boolean {
    return this.currentListId === listId;
  },

  /**
   * Format timestamp
   */
  formatTimestamp(timestamp: number): string {
    return formatTimestamp(timestamp, this.i18nStore.currentLanguage);
  },

  /**
   * Format relative time
   */
  formatRelativeTime(timestamp: number): string {
    return formatRelativeTime(timestamp, this.i18nStore.currentLanguage);
  },

  /**
   * Get assignment count for a list
   */
  getAssignmentCount(list: GeneratedList): number {
    return list.assignments.length;
  },

  /**
   * Get revealed count for a list
   */
  getRevealedCount(list: GeneratedList): number {
    return list.assignments.filter((a) => a.revealed).length;
  },

  /**
   * Get participant name by ID from a list
   */
  getParticipantName(list: GeneratedList, participantId: string): string {
    const participant = list.participants.find((p) => p.id === participantId);
    return participant?.name || 'Unknown';
  },

  /**
   * Get group names for a list
   */
  getGroupNames(list: GeneratedList): string[] {
    return list.groups.map((g) => g.name);
  },

  /**
   * Open verification modal for an assignment (history view)
   */
  openVerificationModal(assignment: Assignment) {
    if (!this.allowHistoryAssignmentView) {
      showAlert('history.verificationDisabled');
      return;
    }

    this.revealTimer?.stop();
    resetRevealModal(this.verificationModal, assignment);

    // Focus input after modal opens
    (this as any).$nextTick(() => {
      const input = document.getElementById('history-verification-name-input');
      input?.focus();
    });
  },

  /**
   * Close verification modal
   */
  closeVerificationModal() {
    this.revealTimer?.stop();
    resetRevealModal(this.verificationModal, null);
  },

  /**
   * Clear verification error
   */
  clearVerificationError() {
    this.verificationModal.error = null;
  },

  /**
   * Verify name and reveal assignment
   */
  async verifyAndReveal() {
    if (!this.selectedList) return;
    await confirmReveal(
      this.verificationModal,
      this.revealTimer,
      this.selectedList.id
    );
  },

  /**
   * Get giver name from assignment
   */
  get giverName(): string {
    if (!this.selectedList || !this.verificationModal.assignment) return '';
    return this.getParticipantName(
      this.selectedList,
      this.verificationModal.assignment.giverId
    );
  },

  /**
   * Get receiver name from assignment
   */
  get receiverName(): string {
    return this.verificationModal.receiverName;
  },

  /**
   * Handle Escape key to close modal
   */
  handleKeyPress(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (this.verificationModal.isOpen) {
        this.closeVerificationModal();
      } else if (this.selectedList) {
        this.deselectList();
      } else {
        this.close();
      }
    }
  },

  /**
   * Handle verification key press
   */
  handleVerificationKeyPress(event: KeyboardEvent) {
    if (event.key === 'Enter' && !this.verificationModal.isRevealing) {
      this.verifyAndReveal();
    }
  },

  /**
   * Initialize event listeners
   */
  init() {
    this.revealTimer = createRevealTimer(
      (secondsLeft) => {
        this.verificationModal.revealCountdown = secondsLeft;
      },
      () => this.closeVerificationModal()
    );
    onPageChange(() => this.closeVerificationModal());

    // Close modal on Escape key
    document.addEventListener('keydown', (e) => {
      if (this.isOpen) {
        this.handleKeyPress(e);
      }
    });
  },
});
