/**
 * Match window shared by the draw page and the history page
 */

import type { Assignment } from '@/types';
import { REVEAL_SECONDS, type RevealTimer } from '@/utils/reveal-timer';

export interface RevealModal {
  isOpen: boolean;
  assignment: Assignment | null;
  inputName: string;
  error: string | null;
  isChecking: boolean;
  isRevealing: boolean;
  revealCountdown: number;
  receiverName: string;
  /** Changes whenever the window opens or closes */
  session: number;
}

export const createRevealModal = (): RevealModal => ({
  isOpen: false,
  assignment: null,
  inputName: '',
  error: null,
  isChecking: false,
  isRevealing: false,
  revealCountdown: REVEAL_SECONDS,
  receiverName: '',
  session: 0,
});

/**
 * Empties the window, then shows it for an assignment or leaves it closed
 */
export function resetRevealModal(
  modal: RevealModal,
  assignment: Assignment | null
): void {
  Object.assign(modal, createRevealModal(), {
    assignment,
    isOpen: assignment !== null,
    session: modal.session + 1,
  });
}

/**
 * Checks the typed name and shows the match. The countdown starts only
 * once the match is visible.
 */
export async function confirmReveal(
  modal: RevealModal,
  timer: RevealTimer | null,
  listId: string
): Promise<void> {
  const { assignment, inputName, session } = modal;
  if (!assignment || modal.isChecking || modal.isRevealing) return;

  const history = (window as any).Alpine?.store('history');
  const t = (key: string) => (window as any).Alpine?.store('i18n')?.t(key);

  if (!inputName.trim()) {
    modal.error = t('viewer.nameRequired') || 'Please enter your name';
    return;
  }

  modal.error = null;
  modal.isChecking = true;
  const receiverName = await history.reveal(listId, assignment.id, inputName);

  // The window was closed, or opened for someone else, in the meantime
  if (modal.session !== session) return;
  modal.isChecking = false;

  if (receiverName === null) {
    modal.error =
      history.error ||
      t('viewer.nameError') ||
      'Name does not match. Please try again.';
    return;
  }

  modal.receiverName = receiverName;
  modal.isRevealing = true;
  timer?.start();
}
