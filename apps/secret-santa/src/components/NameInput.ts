/**
 * Alpine component for name input
 * Handles adding new participants to the Secret Santa
 */

import { storage } from '@/storage';
import { isAbout } from '@/stores/attempt';

export default () => ({
  name: '',
  /** Only asked for in the full version */
  email: '',
  isSubmitting: false,

  init() {
    window.addEventListener('list-changed', () => {
      this.name = '';
      this.email = '';
    });
  },

  /**
   * Get the participants store
   */
  get participantsStore() {
    return (window as any).Alpine?.store('participants');
  },

  /**
   * Get error from participants store
   */
  get error() {
    return this.participantsStore?.error || null;
  },

  /**
   * Whether the error is about this field
   */
  isWrong(field: 'name' | 'email'): boolean {
    return !!this.participantsStore && isAbout(this.participantsStore, field);
  },

  /**
   * Check if input is valid (not empty after trim)
   */
  get isValid() {
    if (storage.updateParticipant && !this.email.trim()) return false;
    return this.name.trim().length > 0;
  },

  /**
   * Handle form submission
   */
  async submit() {
    if (!this.isValid || this.isSubmitting) return;

    this.isSubmitting = true;

    const success = await this.participantsStore?.add(
      this.name,
      this.email || undefined
    );

    if (success) {
      // Clear input on success
      this.name = '';
      this.email = '';

      // Show success feedback (optional toast notification)
      this.showSuccessNotification();
    }

    this.isSubmitting = false;
  },

  /**
   * Handle Enter key press
   */
  handleKeyPress(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.submit();
    }
  },

  /**
   * Clear error when user starts typing
   */
  clearError() {
    if (this.participantsStore?.error) {
      this.participantsStore.error = null;
    }
  },

  /**
   * Show success notification (can be extended with toast library)
   */
  showSuccessNotification() {
    // Simple feedback - can be enhanced with a toast notification system
    console.log('✅ Participant added successfully');
  },
});
