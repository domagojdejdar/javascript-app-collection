/**
 * Alpine component for viewing Secret Santa assignments
 * Shows givers with hidden receivers that can be revealed via verification modal
 */

import type { Assignment, Participant } from '@/types';
import { onPageChange } from '@/utils/router';
import { sameName } from '@/utils/validation';
import { createRevealTimer, REVEAL_SECONDS, type RevealTimer } from '@/utils/reveal-timer';

export default () => ({
  verificationModal: {
    isOpen: false,
    assignment: null as Assignment | null,
    inputName: '',
    error: null as string | null,
    isRevealing: false,
    revealCountdown: REVEAL_SECONDS,
  },
  revealTimer: null as RevealTimer | null,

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
    const giver = this.participants.find((p) => p.id === assignment.giverId);
    if (!giver) return;

    this.verificationModal.isOpen = true;
    this.verificationModal.assignment = assignment;
    this.verificationModal.inputName = '';
    this.verificationModal.error = null;
    this.verificationModal.isRevealing = false;

    // Focus input after modal opens
    (this as any).$nextTick(() => {
      const input = document.getElementById('verification-name-input') as HTMLInputElement;
      input?.focus();
    });
  },

  /**
   * Close verification modal
   */
  closeVerificationModal() {
    this.revealTimer?.stop();

    this.verificationModal.isOpen = false;
    this.verificationModal.assignment = null;
    this.verificationModal.inputName = '';
    this.verificationModal.error = null;
    this.verificationModal.isRevealing = false;
    this.verificationModal.revealCountdown = REVEAL_SECONDS;
  },

  /**
   * Verify name and reveal receiver
   */
  verifyAndReveal() {
    const { assignment, inputName } = this.verificationModal;
    if (!assignment || this.verificationModal.isRevealing) return;

    const giver = this.participants.find((p) => p.id === assignment.giverId);
    if (!giver) return;

    // Validate name (case-insensitive)
    if (!sameName(inputName, giver.name)) {
      this.verificationModal.error = 'Name does not match. Please try again.';
      return;
    }

    // Clear error and start reveal
    this.verificationModal.error = null;
    this.verificationModal.isRevealing = true;
    this.verificationModal.revealCountdown = REVEAL_SECONDS;

    // Mark as revealed in store
    this.historyStore?.revealAssignment(assignment.id);

    // The countdown starts only now that the match is visible
    this.revealTimer?.start();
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
    const { assignment } = this.verificationModal;
    if (!assignment) return '';
    return this.getParticipantName(assignment.receiverId);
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
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  },
});
