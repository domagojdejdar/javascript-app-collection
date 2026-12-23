/**
 * Alpine component where admins manage users and the email mode
 */
import { showConfirm } from '@/utils/modal';
import { messageFor, type EmailMode } from './access-store';
import { api } from './client';

interface User {
  id: string;
  email: string;
  isAdmin: boolean;
}

export default () => ({
  users: [] as User[],
  newEmail: '',
  busy: false,
  errorCode: null as string | null,

  get error(): string | null {
    return messageFor(this.errorCode);
  },

  get access() {
    return (window as any).Alpine.store('access');
  },

  init() {
    void this.load();
  },

  /**
   * Run a change, then show the list as the backend has it
   */
  async run(work: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.errorCode = await this.access.attempt(work);
    this.busy = false;
  },

  async fetchUsers(): Promise<void> {
    this.users = (await api<{ users: User[] }>('GET', '/api/users')).users;
  },

  load(): Promise<void> {
    return this.run(() => this.fetchUsers());
  },

  add(): Promise<void> {
    return this.run(async () => {
      await api('POST', '/api/users', { email: this.newEmail });
      this.newEmail = '';
      await this.fetchUsers();
    });
  },

  remove(user: User): void {
    showConfirm(
      'access.admin.removePrompt',
      () =>
        void this.run(async () => {
          await api('DELETE', `/api/users/${user.id}`);
          await this.fetchUsers();
        }),
      { email: user.email }
    );
  },

  changeMode(mode: EmailMode): void {
    if (mode === this.access.emailMode) return;
    showConfirm(
      `access.admin.${mode}Prompt`,
      () =>
        void this.run(async () => {
          await api('PUT', '/api/settings/email-mode', { mode });
          await this.access.refresh();
        })
    );
  },
});
