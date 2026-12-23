import { beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import { initI18n } from '@/i18n';
import { createApiStorage } from '@/full/api-storage';
import { ApiError } from '@/full/client';
import { storage, useStorage } from '@/storage';
import { createBrowserStorage } from '@/storage/browser-storage';
import configStore from '@/stores/config';
import drawStore, { loadAll } from '@/stores/draw';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import i18nStore from '@/stores/i18n';
import participantsStore from '@/stores/participants';

const draw = {
  id: 'd1',
  name: 'Office',
  version: 2,
  timestamp: 5,
  participants: [
    { id: 'p1', name: 'Ana' },
    { id: 'p2', name: 'Ivan' },
  ],
  groups: [],
  assignments: [
    { id: 'a1', giverId: 'p1', revealed: false, revealedAt: null },
    { id: 'a2', giverId: 'p2', revealed: true, revealedAt: 7 },
  ],
};
const snapshot = {
  meta: { name: 'Office', lastVersion: 2 },
  participants: [{ id: 'p1', name: 'Ana', email: 'a@b.co', createdAt: 1 }],
  groups: [],
  currentDrawId: 'd1',
  historyLimit: 9,
  draws: [draw],
};
const store = (name: string) => Alpine.store(name) as any;

describe('storage through the backend', () => {
  const call = vi.fn();
  const api = () => createApiStorage('l1', call as any);

  beforeEach(async () => {
    localStorage.clear();
    call.mockReset().mockResolvedValue(undefined);
    await initI18n();
    (window as any).Alpine = Alpine;
    Alpine.store('i18n', i18nStore());
    await store('i18n').setLanguage('en');
    Alpine.store('config', configStore());
    Alpine.store('draw', drawStore());
    Alpine.store('participants', participantsStore());
    Alpine.store('groups', groupsStore());
    Alpine.store('history', historyStore());
    useStorage(api());
  });

  it('makes exactly the expected call for each change', async () => {
    const s = api();
    const answer = {
      person: { id: 'p' },
      group: { id: 'g' },
      receiver: 'Ivan',
      id: 'd',
    };
    call.mockResolvedValue(answer);
    const person = { name: 'Ana', email: 'a@b.co' };
    expect(await s.addParticipant(person)).toBe(answer.person);
    expect(await s.updateParticipant!('p', person)).toBe(answer.person);
    await s.removeParticipant('p');
    await s.clearParticipants();
    expect(await s.createGroup('Pair')).toBe(answer.group);
    await s.addGroupMember('g', 'p');
    await s.removeGroupMember('g', 'p');
    await s.removeGroup('g');
    await s.setDrawName('Office');
    await store('i18n').setLanguage('hr');
    await s.createDraw();
    await s.selectDraw('d');
    await s.restoreSetup('d');
    expect(await s.reveal('d', 'a', 'Ana')).toBe('Ivan');
    await s.clearCurrentDraw();
    await s.clearHistory();
    await s.setHistoryLimit(3);
    await s.startFresh();
    expect(call.mock.calls).toEqual([
      ['POST', '/api/lists/l1/people', person],
      ['PUT', '/api/lists/l1/people/p', person],
      ['DELETE', '/api/lists/l1/people/p'],
      ['DELETE', '/api/lists/l1/people'],
      ['POST', '/api/lists/l1/groups', { name: 'Pair' }],
      ['PUT', '/api/lists/l1/groups/g/members/p'],
      ['DELETE', '/api/lists/l1/groups/g/members/p'],
      ['DELETE', '/api/lists/l1/groups/g'],
      ['PUT', '/api/lists/l1/draw-name', { name: 'Office' }],
      ['POST', '/api/lists/l1/draws', { language: 'hr' }],
      ['POST', '/api/lists/l1/draws/d/select'],
      ['POST', '/api/lists/l1/draws/d/restore'],
      [
        'POST',
        '/api/lists/l1/draws/d/reveal',
        { assignmentId: 'a', name: 'Ana' },
      ],
      ['DELETE', '/api/lists/l1/current-draw'],
      ['DELETE', '/api/lists/l1/draws'],
      ['PUT', '/api/lists/l1/history-limit', { count: 3 }],
      ['POST', '/api/lists/l1/start-fresh'],
    ]);
  });

  it('shows a saved list and reveals a match in the draw and in history', async () => {
    call.mockResolvedValueOnce(snapshot);
    await loadAll();
    expect(store('draw')).toMatchObject({ name: 'Office', lastVersion: 2 });
    expect(store('participants').participants).toEqual(snapshot.participants);
    expect(store('config').maxHistoryCount).toBe(9);
    const history = store('history');
    expect(history.currentList.id).toBe('d1');
    expect(history.unrevealed()).toHaveLength(1);

    call.mockResolvedValueOnce({ receiver: null });
    expect(await history.reveal('d1', 'a1', 'Eva')).toBeNull();
    expect(history.unrevealed()).toHaveLength(1);
    call.mockResolvedValueOnce({ receiver: 'Ivan' });
    expect(await history.reveal('d1', 'a1', 'Ana')).toBe('Ivan');
    expect(history.unrevealed()).toHaveLength(0);
    expect(history.history[0].assignments[0].revealed).toBe(true);
  });

  it('explains what went wrong in the chosen language', async () => {
    await store('i18n').setLanguage('de');
    call.mockRejectedValueOnce(
      new ApiError('invalid', 422, 'errors.tooManyPeople', { max: 100 })
    );
    expect(await store('participants').add('Ana', 'a@b.co')).toBe(false);
    expect(store('participants').error).toContain('100');
    expect(store('participants').error).not.toMatch(/Browser/);

    call.mockRejectedValueOnce(new ApiError('offline', 0));
    await store('history').generate();
    expect(store('history').error).toBe(
      store('i18n').t('access.errors.offline')
    );
  });

  it('saves the history limit with the list, also when reset', async () => {
    let historyLimit = 9;
    call.mockImplementation(async (method, _path, body) => {
      if (method === 'GET') return { ...snapshot, historyLimit };
      historyLimit = body.count;
    });
    await loadAll();
    expect(await store('config').setMaxHistoryCount(12)).toBe(true);
    expect(await store('config').resetToDefaults()).toBe(true);
    const limits = call.mock.calls
      .filter(([method]) => method === 'PUT')
      .map(([, , body]) => body.count);
    expect(limits).toEqual([12, 5]);

    call.mockRejectedValueOnce(new ApiError('offline', 0));
    expect(await store('config').setMaxHistoryCount(20)).toBe(false);
    expect(store('config').maxHistoryCount).toBe(5);
  });

  it('ignores answers that arrive after another list was opened', async () => {
    let finish!: (value: unknown) => void;
    const slow = () =>
      call.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));

    slow();
    const adding = store('participants').add('Ana', 'a@b.co');
    useStorage(createApiStorage('l2', call as any));
    finish({ person: snapshot.participants[0] });
    expect(await adding).toBe(false);
    expect(store('participants').participants).toEqual([]);

    slow();
    const loading = loadAll();
    useStorage(createApiStorage('l3', call as any));
    finish(snapshot);
    await loading;
    expect(store('draw').name).toBe('');
  });

  it('keeps every group change when several are made quickly', async () => {
    const slow: (() => void)[] = [];
    call.mockImplementation(
      () => new Promise<void>((resolve) => slow.push(resolve))
    );
    const groups = store('groups');
    groups.groups = [
      { id: 'g', name: 'Pair', participantIds: [], createdAt: 1 },
    ];
    const adding = ['a', 'b', 'c'].map((id) => groups.addParticipant('g', id));
    slow.reverse().forEach((finish) => finish());
    await Promise.all(adding);
    expect([...groups.groups[0].participantIds].sort()).toEqual([
      'a',
      'b',
      'c',
    ]);

    slow.length = 0;
    const removing = ['a', 'b'].map((id) => groups.removeParticipant('g', id));
    slow.forEach((finish) => finish());
    await Promise.all(removing);
    expect(groups.groups[0].participantIds).toEqual(['c']);
  });

  it('draws only after earlier changes are saved', async () => {
    let finish!: () => void;
    call.mockReturnValueOnce(new Promise<void>((done) => (finish = done)));
    const groups = store('groups');
    groups.groups = [
      { id: 'g', name: 'Pair', participantIds: [], createdAt: 1 },
    ];
    const adding = groups.addParticipant('g', 'a');
    call.mockResolvedValue(snapshot);
    const drawing = store('history').generate();
    await Promise.resolve();
    expect(call).toHaveBeenCalledTimes(1);
    finish();
    await Promise.all([adding, drawing]);
    expect(call.mock.calls[1][1]).toBe('/api/lists/l1/draws');
  });

  it('does not call a saved draw a failure when refreshing fails', async () => {
    call
      .mockResolvedValueOnce({ id: 'd' })
      .mockRejectedValueOnce(new ApiError('offline', 0));
    expect(await store('history').generate()).toBe(true);
    expect(store('history').error).toMatch(/^Saved/);
  });

  it('keeps what is typed while an earlier draw name is saved', async () => {
    let finish!: (meta: unknown) => void;
    call.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    store('draw').draft = 'Office';
    const saving = store('draw').saveDraft();
    store('draw').draft = 'Office party';
    finish({ name: 'Office', lastVersion: 0 });
    await saving;
    expect(store('draw')).toMatchObject({
      name: 'Office',
      draft: 'Office party',
    });
  });

  it('can be the browser again', () => {
    const browser = createBrowserStorage();
    useStorage(browser);
    expect(storage).toBe(browser);
  });
});
