import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import AssignmentGenerator from '@/components/AssignmentGenerator';
import GlobalModal from '@/components/GlobalModal';
import accessStore from '@/full/access-store';
import emailsStore, { followOpenDraw } from '@/full/emails-store';
import listsStore from '@/full/lists-store';
import { changeLanguage, initI18n } from '@/i18n';
import configStore from '@/stores/config';
import drawStore from '@/stores/draw';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import consentStore from '@/stores/consent';
import themeStore from '@/stores/theme';
import i18nStore from '@/stores/i18n';
import participantsStore from '@/stores/participants';
import { navigateTo } from '@/utils/router';

const store = (name: string) => Alpine.store(name) as any;
const json = (body: unknown, status = 200) =>
  Promise.resolve(Response.json(body, { status }));
const flush = () => new Promise((resolve) => setTimeout(resolve));

const DRAW = '/api/lists/a/draws/d2';
let user: string | null;
let mode: 'log' | 'live';
let calls: string[];
let bodies: Record<string, any>;
let answers: Record<string, () => Promise<Response>>;
let deliveries: { mode: string | null; isNewest: boolean; people: any[] };

const people = (...statuses: (string | null)[]) =>
  statuses.map((status, i) => ({
    assignmentId: `as${i}`,
    name: ['Ana', 'Ivan', 'Marta'][i],
    email: `p${i}@example.com`,
    listed: `p${i}@example.com`,
    status,
    reason: null,
  }));
const draws = ['d2', 'd1'].map((id, i) => ({
  id,
  name: 'Office',
  version: 2 - i,
  timestamp: 1,
  participants: [],
  groups: [],
  assignments: [],
}));
let currentDrawId: string | null;

const backend = (url: any, init?: RequestInit): Promise<Response> => {
  const call = `${init?.method ?? 'GET'} ${url}`;
  calls.push(call);
  bodies[call] = init?.body && JSON.parse(String(init.body));
  if (call === 'GET /api/status') {
    return json({
      gate: true,
      user: user && { email: user, isAdmin: false },
      csrf: 'token',
      emailMode: user && mode,
    });
  }
  if (!user) return json({ error: 'signed_out' }, 401);
  if (answers[call]) return answers[call]();
  if (call === 'GET /api/lists') {
    return json({
      lists: ['a', 'b'].map((id) => ({ id, name: id, peopleCount: 3 })),
    });
  }
  if (/^GET \/api\/lists\/\w+$/.test(call)) {
    return json({
      meta: { name: 'Office', lastVersion: 2 },
      participants: ['Ana', 'Ivan'].map((name) => ({ id: name, name })),
      groups: [],
      currentDrawId: url.endsWith('/a') ? currentDrawId : null,
      historyLimit: 5,
      draws: url.endsWith('/a') ? draws : [],
    });
  }
  if (call.endsWith('/deliveries')) return json(deliveries);
  return Promise.resolve(new Response(null, { status: 204 }));
};
const step = (counts: object, stopped: string | null = null) =>
  json({ counts, stopped });
const sends = () => calls.filter((c) => /send/.test(c));

describe('emails on screen', () => {
  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    user = 'ana@example.com';
    mode = 'live';
    calls = [];
    bodies = {};
    answers = {};
    currentDrawId = 'd2';
    deliveries = {
      mode: null,
      isNewest: true,
      people: people(null, null, null),
    };
    vi.stubGlobal('fetch', vi.fn(backend));
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    window.Alpine = Alpine;
    await initI18n('en');
    Alpine.store('i18n', i18nStore());
    Alpine.store('globalModal', GlobalModal());
    Alpine.store('config', configStore());
    Alpine.store('draw', drawStore());
    Alpine.store('participants', participantsStore());
    Alpine.store('groups', groupsStore());
    Alpine.store('history', historyStore());
    Alpine.store('lists', listsStore());
    Alpine.store('theme', themeStore());
    Alpine.store('consent', consentStore());
    Alpine.store('consent').accept();
    Alpine.store('access', accessStore());
    Alpine.store('emails', emailsStore());
    followOpenDraw(Alpine as any);
    await store('access').refresh();
    await store('lists').openList('a');
    await vi.waitFor(() => expect(store('emails').people).toHaveLength(3));
    calls = [];
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends nothing without a confirmation that says what happens', async () => {
    store('emails').ask();
    const { message } = store('globalModal');
    for (const fact of ['Office', 'version 2', '3', 'Really send']) {
      expect(message).toContain(fact);
    }
    store('globalModal').handleCancel();
    await flush();
    expect(calls).toEqual([]);

    mode = 'log';
    await store('access').refresh();
    store('emails').ask();
    expect(store('globalModal').message).toContain('Nothing is sent');
  });

  it('forgets a confirmation when another draw is on screen by now', async () => {
    store('emails').ask();
    const { confirmCallback } = store('globalModal');
    store('emails').askAgain(store('emails').people[0]);
    const again = store('globalModal').confirmCallback;
    store('history').currentList = draws[1];
    await vi.waitFor(() => expect(store('emails').draw.drawId).toBe('d1'));
    confirmCallback();
    again();
    await flush();
    expect(sends()).toEqual([]);
  });

  it('cannot be started while a new draw is made', () => {
    expect(store('emails').canStart).toBe(true);
    store('history').isGenerating = true;
    expect(store('emails').canStart).toBe(false);
  });

  it('shows the mode of a send that has started, and asks before going on', async () => {
    mode = 'log';
    await store('access').refresh();
    expect(store('emails').shownMode).toBe('log');
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'pending', 'failed'),
    };
    await store('emails').load();
    expect(store('emails').shownMode).toBe('live');
    store('emails').askToContinue();
    expect(store('globalModal').message).toContain('really sent');
    await flush();
    expect(sends()).toEqual([]);
    answers[`POST ${DRAW}/send/next`] = () => step({ sent: 2, failed: 1 });
    store('globalModal').handleConfirm();
    await vi.waitFor(() => expect(sends()).toHaveLength(1));
    await vi.waitFor(() => expect(store('emails').running).toBe(false));

    store('emails').askAgain(store('emails').people[2]);
    expect(store('globalModal').message).toContain('Really send');
    // Others are still waiting, and would get theirs too
    expect(store('globalModal').message).toContain('still waiting');
  });

  it('points out addresses that differ from the list', async () => {
    const [ana, ivan, marta] = people(null, null, null);
    deliveries.people = [
      { ...ana, listed: 'new@example.com' },
      { ...ivan, listed: null },
      marta,
    ];
    navigateTo('groups');
    navigateTo('assignments');
    await vi.waitFor(() => expect(store('emails').people[1].listed).toBeNull());
    expect(
      store('emails')
        .people.filter(store('emails').needsCare)
        .map((p: any) => p.name)
    ).toEqual(['Ana', 'Ivan']);
    const path = `PUT ${DRAW}/addresses/as0`;
    answers[path] = () => json({ personUpdated: false });
    await store('emails').useListed(store('emails').people[0]);
    expect(bodies[path]).toEqual({
      email: 'new@example.com',
      updatePerson: false,
    });
    expect(store('emails').note).toBeNull();
  });

  it('can be loaded again after a failure', async () => {
    answers[`GET ${DRAW}/deliveries`] = () => Promise.reject(new Error('x'));
    await store('emails').follow(null);
    await store('emails').follow({ listId: 'a', drawId: 'd2' });
    expect(store('emails').error).toContain('No connection');
    delete answers[`GET ${DRAW}/deliveries`];
    await store('emails').load();
    expect(store('emails').error).toBeNull();
    expect(store('emails').total).toBe(3);
  });

  it('sends step by step and shows the result', async () => {
    const steps = [
      { sent: 2, pending: 1 },
      { sent: 2, failed: 1 },
    ];
    answers[`POST ${DRAW}/send/next`] = () => step(steps.shift()!);
    store('emails').ask();
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'failed', 'sent'),
    };
    store('globalModal').handleConfirm();
    store('emails').ask();
    await vi.waitFor(() => expect(store('emails').running).toBe(false));
    expect(bodies[`POST ${DRAW}/send`]).toEqual({ mode: 'live' });
    expect(sends()).toEqual([
      `POST ${DRAW}/send`,
      `POST ${DRAW}/send/next`,
      `POST ${DRAW}/send/next`,
    ]);
    expect(store('emails').summary).toBe('Accepted: 2 · Failed: 1');
    expect(
      store('emails')
        .people.filter(store('emails').needsCare)
        .map((p: any) => p.name)
    ).toEqual(['Ivan']);
    expect(store('emails').canStart).toBe(false);
  });

  it('starts one send however often it is confirmed', async () => {
    answers[`POST ${DRAW}/send/next`] = () => step({ sent: 3 });
    await Promise.all([
      store('emails').start('live'),
      store('emails').start('live'),
    ]);
    expect(sends()).toHaveLength(2);
  });

  it('asks again when the mode was changed elsewhere', async () => {
    answers[`POST ${DRAW}/send`] = () => json({ error: 'mode_changed' }, 409);
    mode = 'log';
    await store('emails').start('live');
    expect(store('access').emailMode).toBe('log');
    expect(sends()).toHaveLength(1);
    expect(store('globalModal').isOpen).toBe(true);
    expect(store('globalModal').message).toContain('Nothing is sent');
    expect(store('emails').running).toBe(false);
  });

  it.each([
    ['quota', 'limit'],
    ['unavailable', 'Nothing is lost'],
  ])('stops and can continue after %s', async (stopped, text) => {
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'pending', 'pending'),
    };
    answers[`POST ${DRAW}/send/next`] = () =>
      step({ sent: 1, pending: 2 }, stopped);
    await store('emails').start('live');
    expect(sends()).toHaveLength(2);
    expect(store('emails').isPaused).toBe(true);
    expect(store('emails').note).toContain(text);
    expect(store('emails').progress).toMatchObject({ done: 1, total: 3 });

    deliveries.people = people('sent', 'sent', 'sent');
    answers[`POST ${DRAW}/send/next`] = () => step({ sent: 3 });
    await store('emails').resume();
    expect(store('emails').isPaused).toBe(false);
    expect(store('emails').note).toBeNull();
  });

  it('does not repeat steps that change nothing', async () => {
    answers[`POST ${DRAW}/send/next`] = () => step({ pending: 3 });
    await store('emails').resume();
    expect(sends().length).toBeLessThanOrEqual(2);
  });

  it('waits for a step of another tab', async () => {
    vi.useFakeTimers();
    const steps = [{ sending: 3 }, { sent: 3 }];
    answers[`POST ${DRAW}/send/next`] = () => step(steps.shift()!);
    const done = store('emails').resume();
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    expect(sends()).toHaveLength(2);
  });

  it('stops when another list is opened', async () => {
    let finish!: () => void;
    answers[`POST ${DRAW}/send/next`] = () =>
      new Promise((resolve) => {
        finish = () => void step({ sent: 1, pending: 2 }).then(resolve);
      });
    const sending = store('emails').resume();
    await flush();
    await store('lists').openList('b');
    await flush();
    finish();
    await sending;
    expect(sends()).toHaveLength(1);
    expect(store('emails')).toMatchObject({ people: [], running: false });
    expect(store('emails').counts).toEqual({});
  });

  it('pauses when the session ends and offers to continue', async () => {
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'pending', 'pending'),
    };
    answers[`POST ${DRAW}/send/next`] = () => {
      user = null;
      return json({ error: 'signed_out' }, 401);
    };
    await store('emails').resume();
    await flush();
    expect(store('access').step).toBe('email');
    expect(store('emails').people).toEqual([]);
    user = 'ana@example.com';
    await store('access').refresh();
    await vi.waitFor(() => expect(store('emails').isPaused).toBe(true));
    expect(store('emails').running).toBe(false);
  });

  it('shows a lost connection and can continue', async () => {
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'pending', 'pending'),
    };
    await store('emails').load();
    answers[`POST ${DRAW}/send/next`] = () => Promise.reject(new Error('x'));
    await store('emails').resume();
    expect(store('emails').error).toContain('No connection');
    changeLanguage('de');
    store('i18n').currentLanguage = 'de';
    expect(store('emails').error).toContain('Keine Verbindung');
    expect(store('emails').isPaused).toBe(true);
  });

  it('can continue if the very first step fails', async () => {
    answers[`POST ${DRAW}/send/next`] = () => Promise.reject(new Error('x'));
    await store('emails').start('live');
    expect(store('emails').isPaused).toBe(true);
    expect(store('emails').progress).toEqual({ done: 0, total: 3 });
  });

  it('offers to really send what was only logged', async () => {
    deliveries = {
      mode: 'log',
      isNewest: true,
      people: people('logged', 'logged', 'logged'),
    };
    await store('emails').load();
    expect(store('emails').canStart).toBe(true);
    answers[`GET ${DRAW}/deliveries/as0/message`] = () =>
      json({
        subject: 'Hello',
        text: 'Hi\nhttps://match.test/?myDrawResult=abc\n',
      });
    await store('emails').toggleMessage(store('emails').people[0]);
    expect(store('emails').message).toMatchObject({
      id: 'as0',
      subject: 'Hello',
      url: 'https://match.test/?myDrawResult=abc',
    });
    await store('emails').toggleMessage(store('emails').people[0]);
    expect(store('emails').message).toBeNull();
  });

  it('only shows the results of an older draw', async () => {
    deliveries = {
      mode: null,
      isNewest: false,
      people: people(null, null, null),
    };
    await store('emails').load();
    expect(store('emails').canStart).toBe(false);
    expect(store('emails').canResend({ status: 'sent' })).toBe(false);
    expect(store('emails').canCorrect({ status: 'failed' })).toBe(false);
  });

  it('corrects an address, then sends again only when asked', async () => {
    deliveries = {
      mode: 'live',
      isNewest: true,
      people: people('sent', 'failed', 'sent'),
    };
    await store('emails').load();
    const ivan = store('emails').people[1];
    store('emails').edit(ivan);
    expect(store('emails').newEmail).toBe('p1@example.com');
    const path = `PUT ${DRAW}/addresses/as1`;
    answers[path] = () =>
      json({ error: 'invalid', key: 'errors.emailTaken' }, 422);
    await store('emails').saveAddress();
    expect(store('emails').editing).toBe('as1');
    expect(store('emails').error).toContain('already has this address');

    store('emails').newEmail = 'new@example.com';
    answers[path] = () => json({ personUpdated: false });
    await store('emails').saveAddress();
    expect(bodies[path]).toEqual({
      email: 'new@example.com',
      updatePerson: true,
    });
    expect(store('emails').editing).toBeNull();
    expect(store('emails').note).toContain('list');
    expect(sends()).toEqual([]);

    answers[`POST ${DRAW}/send/next`] = () => step({ sent: 3 });
    store('emails').askAgain(store('emails').people[1]);
    expect(store('globalModal').message).toContain('Ivan');
    expect(calls.some((c) => c.endsWith('/resend'))).toBe(false);
    store('globalModal').handleConfirm();
    await vi.waitFor(() => expect(sends()).toHaveLength(2));
    expect(bodies[`POST ${DRAW}/resend`]).toEqual({ assignmentId: 'as1' });
  });

  describe('drawing again', () => {
    const generator = () => {
      const page = AssignmentGenerator() as any;
      page.$nextTick = () => undefined;
      return page;
    };
    const path = 'POST /api/lists/a/draws';

    it('warns only if people already know their match', async () => {
      answers[path] = () =>
        bodies[path].confirmed
          ? json({ id: 'd3' }, 201)
          : json({ error: 'already_emailed' }, 409);
      await generator().generate();
      expect(store('history').error).toBeNull();
      expect(store('globalModal').message).toContain('already received');
      expect(store('history').isGenerating).toBe(false);
      store('globalModal').handleCancel();
      expect(calls.filter((c) => c === path)).toHaveLength(1);

      await generator().generate();
      store('globalModal').handleConfirm();
      await vi.waitFor(() =>
        expect(calls.filter((c) => c === path)).toHaveLength(3)
      );
      expect(bodies[path]).toMatchObject({ confirmed: true });
    });

    it('says how many people would never get their email', async () => {
      answers[path] = () =>
        bodies[path].confirmed
          ? json({ id: 'd3' }, 201)
          : json({ error: 'emails_waiting', params: { count: 2 } }, 409);
      await generator().generate();
      expect(store('globalModal').message).toContain('2');
      expect(store('globalModal').message).toContain('never');
      expect(store('history').error).toBeNull();
      store('globalModal').handleConfirm();
      await vi.waitFor(() => expect(bodies[path].confirmed).toBe(true));
    });

    it('explains that emails are leaving right now', async () => {
      answers[path] = () => json({ error: 'emails_running' }, 409);
      await generator().generate();
      expect(store('globalModal').isOpen).toBe(false);
      expect(store('history').error).toContain('being sent');
    });
  });
});
