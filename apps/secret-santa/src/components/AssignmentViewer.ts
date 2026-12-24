/**
 * Alpine component for viewing Secret Santa assignments
 * Shows givers with hidden receivers that can be revealed via verification modal
 */

import type { Assignment, Participant } from '@/types';
import { onPageChange } from '@/utils/router';
import { createRevealTimer, type RevealTimer } from '@/utils/reveal-timer';
import { initialOf, isCompact } from '@/utils/people-view';
import { confirmReveal, createRevealModal, resetRevealModal } from './reveal';

export default () => ({
  verificationModal: createRevealModal(),
  revealTimer: null as RevealTimer | null,
  isCompact,
  checkInputId: 'verification-name-input',
  initialOf,

  /** Whether the row of this person is open */
  isChecking(assignment: Assignment): boolean {
    return this.verificationModal.assignment?.id === assignment.id;
  },

  toggleCheck(assignment: Assignment) {
    if (this.isChecking(assignment)) this.closeVerificationModal();
    else this.openVerificationModal(assignment);
  },

  /** Only the full version knows about emails */
  needsCare(assignment: Assignment): boolean {
    const emails = (window as any).Alpine?.store('emails');
    return Boolean(emails?.forMatch(assignment.id).some(emails.needsCare));
  },

  /**
   * Set up the reveal countdown
   */
  init() {
    this.revealTimer = createRevealTimer(
      (secondsLeft) => {
        this.verificationModal.revealCountdown = secondsLeft;
      },
      () => this.closeVerificationModal()
    );
    onPageChange(() => this.closeVerificationModal());
  },

  /**
   * Get the history store
   */
  get historyStore() {
    return (window as any).Alpine?.store('history');
  },

  /**
   * Get current list
   */
  get currentList() {
    return this.historyStore?.currentList;
  },

  /**
   * Check if there's a current list
   */
  get hasCurrentList(): boolean {
    return this.currentList !== null;
  },

  /**
   * Name of the draw these matches belong to, or its date if it has none.
   * The draw being set up may already have a different name.
   */
  get drawLabel(): string {
    if (!this.currentList) return '';
    return this.currentList.name || this.formatDate(this.currentList.timestamp);
  },

  /**
   * Get all assignments
   */
  get assignments(): Assignment[] {
    return this.currentList?.assignments || [];
  },

  /**
   * Get participants from current list
   */
  get participants(): Participant[] {
    return this.currentList?.participants || [];
  },

  /**
   * Get unrevealed assignments count
   */
  get unrevealedCount(): number {
    return this.historyStore?.unrevealed()?.length || 0;
  },

  /**
   * Get revealed assignments count
   */
  get revealedCount(): number {
    return this.historyStore?.revealed()?.length || 0;
  },

  /**
   * Get participant name by ID
   */
  getParticipantName(participantId: string): string {
    const participant = this.participants.find((p) => p.id === participantId);
    return participant?.name || 'Unknown';
  },

  /**
   * Open verification modal for an assignment
   */
  openVerificationModal(assignment: Assignment) {
    this.revealTimer?.stop();
    resetRevealModal(this.verificationModal, assignment);

    // Focus input after modal opens
    (this as any).$nextTick(() => {
      const input = document.getElementById(
        'verification-name-input'
      ) as HTMLInputElement;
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
   * Verify name and reveal receiver
   */
  async verifyAndReveal() {
    if (!this.currentList) return;
    await confirmReveal(
      this.verificationModal,
      this.revealTimer,
      this.currentList.id
    );
  },

  /**
   * Handle Enter key in verification input
   */
  handleVerificationKeyPress(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.verifyAndReveal();
    } else if (event.key === 'Escape') {
      this.closeVerificationModal();
    }
  },

  /**
   * Clear verification error when typing
   */
  clearVerificationError() {
    this.verificationModal.error = null;
  },

  /**
   * Get receiver name for modal
   */
  get receiverName(): string {
    return this.verificationModal.receiverName;
  },

  /**
   * Get giver name for modal
   */
  get giverName(): string {
    const { assignment } = this.verificationModal;
    if (!assignment) return '';
    return this.getParticipantName(assignment.giverId);
  },

  /**
   * Check if assignment is revealed
   */
  isRevealed(assignment: Assignment): boolean {
    return assignment.revealed;
  },

  /**
   * Format timestamp for display
   */
  formatDate(timestamp: number): string {
    const date = new Date(timestamp);
    return date.toLocaleString(
      (window as any).Alpine.store('i18n').currentLanguage,
      {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }
    );
  },
});
