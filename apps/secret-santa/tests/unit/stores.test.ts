import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import configStore from '@/stores/config';
import drawStore, { loadAll, type DrawStore } from '@/stores/draw';
import groupsStore, { type GroupsStore } from '@/stores/groups';
import historyStore, { type HistoryStore } from '@/stores/history';
import participantsStore, {
  type ParticipantsStore,
} from '@/stores/participants';
import { storage } from '@/storage';

const seedPeople = (count: number) =>
  localStorage.setItem(
    'secret-santa-participants',
    JSON.stringify(
      ['Ana', 'Ivan', 'Petra', 'Luka', 'Nina']
        .slice(0, count)
        .map((name, i) => ({ id: `p${i}`, name, createdAt: 1 }))
    )
  );

describe('stores', () => {
  let draw: DrawStore;
  let participants: ParticipantsStore;
  let groups: GroupsStore;
  let history: HistoryStore;

  beforeEach(async () => {
    localStorage.clear();
    seedPeople(3);
    window.Alpine = Alpine;
    Alpine.store('config', configStore());
    Alpine.store('draw', drawStore());
    Alpine.store('participants', participantsStore());
    Alpine.store('groups', groupsStore());
    Alpine.store('history', historyStore());
    await loadAll();
    draw = Alpine.store('draw');
    participants = Alpine.store('participants');
    groups = Alpine.store('groups');
    history = Alpine.store('history');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is ready only while the typed draw name is valid', async () => {
    expect(draw.isReady()).toBe(false);
    draw.draft = 'Office 2026';
    expect(draw.isReady()).toBe(true);

    expect(await draw.saveDraft()).toBe(true);

    expect(draw.name).toBe('Office 2026');
    expect((await storage.load()).meta.name).toBe('Office 2026');
  });

  it('empties the typed name when a new draw starts', async () => {
    draw.draft = 'Office';
    await draw.saveDraft();
    await history.startFresh();
    expect(draw.draft).toBe('');
  });

  it('keeps saved people when one is added after a finished draw', async () => {
    await draw.setName('Office');
    await history.generate();
    await loadAll();

    expect(await participants.add('Marta')).toBe(true);

    expect(participants.count()).toBe(4);
    expect((await storage.load()).participants).toHaveLength(4);
  });

  it('starts a new draw with the same people and groups', async () => {
    await participants.add('Luka');
    await draw.setName('Office');
    await groups.create('Pair');
    await groups.addParticipant(groups.groups[0].id, 'p0');
    await groups.addParticipant(groups.groups[0].id, 'p1');
    await history.generate();

    await history.startFresh();

    expect(history.currentList).toBeNull();
    expect(draw.name).toBe('');
    expect(participants.count()).toBe(4);
    expect(groups.groups[0].participantIds).toEqual(['p0', 'p1']);
    expect(history.history).toHaveLength(1);
  });

  it('shows an error and does not add the person when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    expect(await participants.add('Marta')).toBe(false);

    expect(participants.error).toBe(
      'Failed to save data. Your browser storage might be full.'
    );
    expect(participants.count()).toBe(3);
  });

  it('keeps the previous draw and version when no valid draw exists', async () => {
    await participants.add('Luka');
    await participants.add('Nina');
    await draw.setName('Office');
    await history.generate();
    const previous = history.currentList!.id;
    await groups.create('Big');
    for (const id of ['p0', 'p1', 'p2']) {
      await groups.addParticipant(groups.groups[0].id, id);
    }

    expect(await history.generate()).toBe(false);

    expect(history.error).toBe(
      'No valid draw is possible with these groups. Remove someone from a group and try again.'
    );
    expect(history.currentList!.id).toBe(previous);
    expect(draw.lastVersion).toBe(1);
  });

  it('ignores a second draw while one is running', async () => {
    await draw.setName('Office');

    const results = await Promise.all([history.generate(), history.generate()]);

    expect(results).toEqual([true, false]);
    expect(draw.lastVersion).toBe(1);
    expect(history.history).toHaveLength(1);
  });

  it('marks a match revealed only after the right name', async () => {
    await draw.setName('Office');
    await history.generate();
    const list = history.currentList!;
    const id = list.assignments[0].id;

    expect(await history.reveal(list.id, id, 'Ivan')).toBeNull();
    expect(history.revealed()).toHaveLength(0);

    expect(await history.reveal(list.id, id, 'Ana')).toBeTruthy();
    expect(history.revealed()).toHaveLength(1);
    expect(history.history[0].assignments[0].revealed).toBe(true);
  });

  it('removes a person from their groups on screen too', async () => {
    await groups.create('Pair');
    await groups.addParticipant(groups.groups[0].id, 'p0');

    await participants.remove('p0');

    expect(participants.count()).toBe(2);
    expect(groups.groups).toHaveLength(0);
  });

  it('remakes an old draw as the next version of the same name', async () => {
    await draw.setName('Office');
    await history.generate();
    const old = history.history[0];
    await participants.remove('p0');

    await history.remake(old);

    expect(participants.count()).toBe(3);
    expect(history.currentList).toBeNull();
    await history.generate();
    expect(history.currentList!.version).toBe(2);
  });

  it('deletes the oldest draws when the history limit is lowered', async () => {
    await draw.setName('Office');
    await history.generate();
    await history.generate();
    await history.trimHistory(1);

    expect(history.history.map((list) => list.version)).toEqual([2]);
    expect((await storage.load()).history).toHaveLength(1);
  });
});
