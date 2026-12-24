/**
 * Alpine.js store for the emails of the draw on screen
 */
import type { Alpine } from 'alpinejs';
import { loadAll } from '@/stores/draw';
import { showConfirm } from '@/utils/modal';
import { getCurrentPage, onPageChange } from '@/utils/router';
import { getCurrentLanguage } from '@/i18n';
import { messageFor, nextReset, type EmailMode } from './access-store';
import { ApiError, type api } from './client';

type Status =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'logged'
  | 'failed'
  | 'unknown'
  | 'cancelled';
type Counts = Partial<Record<Status, number>>;

export interface Recipient {
  assignmentId: string;
  name: string;
  email: string;
  /** Their address in the list by now, null if they were removed */
  listed: string | null;
  /** Null until the host presses Send emails */
  status: Status | null;
  reason: string | null;
}

interface OpenDraw {
  listId: string;
  drawId: string;
}

const FINISHED: Status[] = ['sent', 'logged', 'failed', 'unknown', 'cancelled'];
const WAIT_FOR_OTHER_TAB_MS = 3000;

const store = (name: string) => (window as any).Alpine.store(name);
const t = (key: string, params?: object): string =>
  store('i18n').t(`emails.${key}`, params);

const nothing = () => ({
  mode: null as EmailMode | null,
  isNewest: false,
  people: [] as Recipient[],
  counts: {} as Counts,
  running: false,
  /** Why sending stopped before everyone was done */
  stopped: null as 'quota' | 'unavailable' | null,
  failure: null as ApiError | null,
  personNotUpdated: false,
  message: null as {
    id: string;
    subject: string;
    text: string;
    url: string | null;
  } | null,
  editing: null as string | null,
  newEmail: '',
  updatePerson: true,
  saving: false,
});

export default () => ({
  ...nothing(),
  draw: null as OpenDraw | null,
  /** Changes with every draw shown, so late answers can be ignored */
  visit: 0,

  get total(): number {
    return this.people.length;
  },

  get progress(): { done: number; total: number } {
    const done = FINISHED.reduce(
      (n: number, s) => n + (this.counts[s] ?? 0),
      0
    );
    return { done, total: this.total };
  },

  get isPaused(): boolean {
    const waiting = (this.counts.pending ?? 0) + (this.counts.sending ?? 0);
    return !this.running && waiting > 0;
  },

  /** Never sent, or only logged so far */
  get canStart(): boolean {
    return (
      this.isNewest &&
      !this.running &&
      !this.isPaused &&
      this.mode !== 'live' &&
      !store('history').isGenerating
    );
  },

  /** A send keeps its mode, even if the setting changes later */
  get shownMode(): EmailMode | null {
    const isDecided = this.mode === 'live' || this.running || this.isPaused;
    return isDecided ? this.mode : store('access').emailMode;
  },

  /** The email would not go where the list says by now */
  differs({ email, listed, status }: Recipient): boolean {
    return (
      this.isNewest &&
      listed !== email &&
      !['sent', 'sending', 'cancelled'].includes(status ?? '')
    );
  },

  get differing(): number {
    return this.people.filter((person) => this.differs(person)).length;
  },

  get summary(): string {
    return FINISHED.filter((status) => this.counts[status])
      .map((status) => `${t(`status.${status}`)}: ${this.counts[status]}`)
      .join(' · ');
  },

  /** The recipient of this match as a list, for x-for */
  forMatch(assignmentId: string): Recipient[] {
    return this.people.filter((person) => person.assignmentId === assignmentId);
  },

  /** Something went wrong, or the address may be old */
  needsCare(person: Recipient): boolean {
    return (
      ['failed', 'unknown'].includes(person.status ?? '') ||
      store('emails').differs(person)
    );
  },

  get error(): string | null {
    if (!this.failure) return null;
    const { code, key, params } = this.failure;
    return key ? store('i18n').t(key, params) : messageFor(code);
  },

  get note(): string | null {
    if (this.stopped === 'quota') {
      const time = nextReset(new Date()).toLocaleString(getCurrentLanguage(), {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      return t('stoppedQuota', { time });
    }
    if (this.stopped) return t('stoppedUnavailable');
    return this.personNotUpdated ? t('personNotUpdated') : null;
  },

  /** Show another draw, or none */
  async follow(draw: OpenDraw | null): Promise<void> {
    if (
      draw?.listId === this.draw?.listId &&
      draw?.drawId === this.draw?.drawId
    ) {
      return;
    }
    this.visit++;
    this.draw = draw;
    Object.assign(this, nothing());
    if (draw) await this.load();
  },

  call<T>(
    method: Parameters<typeof api>[0],
    path: string,
    body?: unknown
  ): Promise<T> {
    const { listId, drawId } = this.draw!;
    return store('lists').callFrom(
      listId,
      method,
      `/api/lists/${listId}/draws/${drawId}${path}`,
      body
    );
  },

  /**
   * Run calls for this draw and show what went wrong
   * @returns false if something did, or if another draw is shown by now
   */
  async attempt(work: () => Promise<void>): Promise<boolean> {
    const { visit } = this;
    this.failure = null;
    this.personNotUpdated = false;
    try {
      await work();
      return visit === this.visit;
    } catch (error) {
      if (visit !== this.visit) return false;
      this.failure =
        error instanceof ApiError ? error : new ApiError('unavailable', 0);
      return false;
    }
  },

  async load(): Promise<void> {
    const { visit } = this;
    await this.attempt(async () => {
      const answer = await this.call<{
        mode: EmailMode | null;
        isNewest: boolean;
        people: Recipient[];
      }>('GET', '/deliveries');
      if (visit === this.visit) this.show(answer);
    });
  },

  show(answer: {
    mode: EmailMode | null;
    isNewest: boolean;
    people: Recipient[];
  }): void {
    this.mode = answer.mode;
    this.isNewest = answer.isNewest;
    this.people = answer.people;
    const counts: Counts = {};
    for (const { status } of answer.people) {
      if (status) counts[status] = (counts[status] ?? 0) + 1;
    }
    this.counts = counts;
  },

  /** Asks first. Does nothing if another draw is on screen by then. */
  confirmFor(key: string, work: () => Promise<void>, params?: object): void {
    const { visit } = this;
    showConfirm(
      `emails.${key}`,
      () => {
        if (visit === this.visit) void work();
      },
      params
    );
  },

  /** Says exactly what will happen before anything does */
  ask(): void {
    if (!this.canStart) return;
    const mode: EmailMode = store('access').emailMode;
    const { name, version } = store('history').currentList ?? {};
    this.confirmFor(
      mode === 'live' ? 'confirmLive' : 'confirmLog',
      () => this.start(mode),
      { name, version, count: this.total }
    );
  },

  async start(mode: EmailMode): Promise<void> {
    if (this.running) return;
    this.running = true;
    const { visit } = this;
    const started = await this.attempt(() =>
      this.call('POST', '/send', { mode })
    );
    if (visit !== this.visit) return;
    this.running = false;
    if (started) {
      this.mode = mode;
      this.counts = { pending: this.total };
      await this.resume();
      return;
    }
    if (this.failure?.code === 'mode_changed') {
      // Show the new mode and let the host decide again
      await store('access').refresh();
      if (visit !== this.visit || store('access').emailMode === mode) return;
      this.failure = null;
      this.ask();
    } else if (this.failure?.status === 409) {
      const { failure } = this;
      await this.load();
      if (visit === this.visit) this.failure = failure;
    }
  },

  /** Nobody should send for real while the setting says otherwise */
  askToContinue(): void {
    if (this.mode === 'live' && store('access').emailMode !== 'live') {
      this.confirmFor('confirmContinue', () => this.resume());
    } else {
      void this.resume();
    }
  },

  /** Send step by step until nobody is left */
  async resume(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.stopped = null;
    const { visit } = this;

    const isDone = await this.attempt(async () => {
      let last = '';
      for (;;) {
        const { counts, stopped } = await this.call<{
          counts: Counts;
          stopped: 'quota' | 'unavailable' | null;
        }>('POST', '/send/next');
        if (visit !== this.visit) return;
        this.counts = counts;
        this.stopped = stopped;
        if (stopped) return;
        if (counts.pending) {
          // Nothing moved, so another step would not help either
          if (last === JSON.stringify(counts)) return;
          last = JSON.stringify(counts);
        } else if (counts.sending) {
          await new Promise((resolve) =>
            setTimeout(resolve, WAIT_FOR_OTHER_TAB_MS)
          );
          if (visit !== this.visit) return;
        } else {
          return;
        }
      }
    });
    if (visit !== this.visit) return;
    this.running = false;
    // After an error the list may be unreachable, so the message stays
    if (isDone) await this.load();
  },

  canResend(person: Pick<Recipient, 'status'>): boolean {
    return (
      this.isNewest &&
      !this.running &&
      this.mode === 'live' &&
      ['sent', 'failed', 'unknown'].includes(person.status ?? '')
    );
  },

  askAgain(person: Recipient): void {
    this.confirmFor(
      this.isPaused ? 'resendPromptWaiting' : 'resendPrompt',
      () => this.sendAgain(person.assignmentId),
      { name: person.name, email: person.email }
    );
  },

  async sendAgain(assignmentId: string): Promise<void> {
    if (this.running) return;
    if (
      await this.attempt(() => this.call('POST', '/resend', { assignmentId }))
    )
      await this.resume();
  },

  canCorrect(person: Pick<Recipient, 'status'>): boolean {
    return (
      this.isNewest &&
      !this.running &&
      !['sending', 'cancelled'].includes(person.status ?? '')
    );
  },

  edit(person: Recipient): void {
    this.failure = null;
    this.editing = person.assignmentId;
    this.newEmail = person.email;
    this.updatePerson = true;
  },

  /** Send to the address the list has by now */
  async useListed(person: Recipient): Promise<void> {
    if (!person.listed) return;
    this.edit(person);
    this.newEmail = person.listed;
    this.updatePerson = false;
    await this.saveAddress();
  },

  async saveAddress(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    const { visit, editing, newEmail, updatePerson } = this;
    let personUpdated = false;
    const saved = await this.attempt(async () => {
      ({ personUpdated } = await this.call<{ personUpdated: boolean }>(
        'PUT',
        `/addresses/${editing}`,
        { email: newEmail, updatePerson }
      ));
    });
    if (visit !== this.visit) return;
    this.saving = false;
    if (!saved) return;

    this.editing = null;
    await this.load();
    if (visit !== this.visit) return;
    this.personNotUpdated = updatePerson && !personUpdated;
    // The list of people shows the address too
    if (personUpdated) await loadAll().catch(() => undefined);
  },

  /** Only emails that were logged have one */
  async toggleMessage(person: Recipient): Promise<void> {
    const id = person.assignmentId;
    const isOpen = this.message?.id === id;
    this.message = null;
    if (isOpen) return;
    const { visit } = this;
    await this.attempt(async () => {
      const { subject, text } = await this.call<{
        subject: string;
        text: string;
      }>('GET', `/deliveries/${id}/message`);
      if (visit !== this.visit) return;
      const url = text.match(/https?:\/\/\S+/)?.[0] ?? null;
      this.message = { id, subject, text, url };
    });
  },
});

/** Keeps the store on the draw that is on screen */
export function followOpenDraw(alpine: Alpine): void {
  alpine.effect(() => {
    const listId = store('lists').open?.id;
    const drawId = store('history').currentList?.id;
    const draw = listId && drawId ? { listId, drawId } : null;
    // Later, so this only runs again for another list or draw
    queueMicrotask(() => void store('emails').follow(draw));
  });
  // People may have been changed on another page
  onPageChange(() => {
    const emails = store('emails');
    const isShown = getCurrentPage() === 'assignments';
    if (isShown && emails.draw && !emails.running) void emails.load();
  });
}
