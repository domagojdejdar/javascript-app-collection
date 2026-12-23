/**
 * Alpine component for changing a saved person's name and address
 */
import { storage } from '@/storage';
import { attempt, isAbout } from '@/stores/attempt';
import type { Participant } from '@/types';

export default (person: Participant) => ({
  isEditing: false,
  busy: false,
  name: '',
  email: '',
  error: null as string | null,
  errorKey: null as string | null,

  /** Whether the error is about this field */
  isWrong(field: 'name' | 'email'): boolean {
    return isAbout(this, field);
  },

  start(): void {
    const { participants } = (window as any).Alpine.store('participants');
    const saved: Participant =
      participants.find((p: Participant) => p.id === person.id) ?? person;
    this.name = saved.name;
    this.email = saved.email ?? '';
    this.error = null;
    this.isEditing = true;
  },

  async save(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const saved = await attempt(this, () =>
      storage.updateParticipant!(person.id, {
        name: this.name,
        email: this.email,
      })
    );
    this.busy = false;
    if (!saved) return;

    const store = (window as any).Alpine.store('participants');
    store.participants = store.participants.map((p: Participant) =>
      p.id === person.id ? saved.value : p
    );
    this.isEditing = false;
  },
});
