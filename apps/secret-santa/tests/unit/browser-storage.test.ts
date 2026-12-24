import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBrowserStorage } from '@/storage/browser-storage';

const people = ['Ana', 'Ivan', 'Marta'].map((name, i) => ({
  id: `p${i}`,
  name,
  createdAt: 1,
}));
const oldDraw = {
  id: 'old',
  timestamp: 1,
  assignments: [
    { id: 'a0', giverId: 'p0', receiverId: 'p1', revealed: false },
    { id: 'a1', giverId: 'p1', receiverId: 'p2', revealed: false },
    { id: 'a2', giverId: 'p2', receiverId: 'p0', revealed: false },
  ],
  participants: people,
  groups: [],
};
const seed = (key: string, value: unknown) =>
  localStorage.setItem(`secret-santa-${key}`, JSON.stringify(value));

describe('browser storage', () => {
  let storage: ReturnType<typeof createBrowserStorage>;

  beforeEach(() => {
    localStorage.clear();
    seed('participants', people);
    storage = createBrowserStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('loads data saved before names and versions existed', async () => {
    seed('groups', [
      { id: 'g', name: 'Pair', participantIds: ['p0', 'p1'], createdAt: 1 },
    ]);
    seed('current-list', oldDraw);
    seed('history', [oldDraw]);

    const snapshot = await storage.load();

    expect(snapshot.participants).toHaveLength(3);
    expect(snapshot.groups).toHaveLength(1);
    expect(snapshot.currentList!.id).toBe('old');
    expect(snapshot.history).toHaveLength(1);
    expect(snapshot.meta).toEqual({ name: '', lastVersion: 0 });
  });

  it('numbers redraws and restarts for a new name', async () => {
    await storage.setDrawName('Office 2026');
    expect(await storage.createDraw()).toMatchObject({
      name: 'Office 2026',
      version: 1,
    });
    expect((await storage.createDraw()).version).toBe(2);

    await storage.setDrawName('Family 2026');
    expect((await storage.createDraw()).version).toBe(1);

    await storage.setDrawName('office 2026');
    expect((await storage.createDraw()).version).toBe(3);
  });

  it('keeps counting after history is cleared', async () => {
    await storage.setDrawName('Office');
    await storage.createDraw();
    await storage.createDraw();
    await storage.clearHistory();
    await storage.clearCurrentDraw();
    await storage.setDrawName('Office');
    expect((await storage.createDraw()).version).toBe(3);
  });

  it('puts the setup of an old draw back, or changes nothing', async () => {
    await storage.setDrawName('Office');
    const { id } = await storage.createDraw();
    await storage.removeParticipant('p0');
    await storage.setDrawName('Other');
    const before = await storage.load();

    const save = localStorage.setItem.bind(localStorage);
    const full = vi
      .spyOn(localStorage, 'setItem')
      .mockImplementation((key, value) => {
        if (key === 'secret-santa-draw-meta' && value.includes('Office')) {
          throw new DOMException('full', 'QuotaExceededError');
        }
        save(key, value);
      });
    await expect(storage.restoreSetup(id)).rejects.toThrow();
    expect(await storage.load()).toEqual(before);

    full.mockRestore();
    await storage.restoreSetup(id);
    expect(await storage.load()).toMatchObject({
      meta: { name: 'Office', lastVersion: 1 },
      participants: people,
      currentList: null,
    });
  });

  it('keeps names in a draw after a person is removed', async () => {
    await storage.setDrawName('Office');
    await storage.createDraw();
    await storage.removeParticipant('p0');

    const snapshot = await storage.load();

    expect(snapshot.participants.map((p) => p.name)).toEqual(['Ivan', 'Marta']);
    expect(snapshot.currentList!.participants.map((p) => p.name)).toContain(
      'Ana'
    );
  });

  it('removes a person from groups and drops groups left empty', async () => {
    const solo = await storage.createGroup('Solo');
    const pair = await storage.createGroup('Pair');
    await storage.addGroupMember(solo.id, 'p0');
    await storage.addGroupMember(pair.id, 'p0');
    await storage.addGroupMember(pair.id, 'p1');
    await storage.removeParticipant('p0');

    const { groups } = await storage.load();

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ name: 'Pair', participantIds: ['p1'] });
  });

  it('starts fresh but keeps people, groups and history', async () => {
    const pair = await storage.createGroup('Pair');
    await storage.addGroupMember(pair.id, 'p0');
    await storage.addGroupMember(pair.id, 'p1');
    await storage.removeGroup(pair.id);
    const kept = await storage.createGroup('Kept');
    await storage.addGroupMember(kept.id, 'p0');
    seed('history', [oldDraw]);
    seed('current-list', oldDraw);

    await storage.startFresh();
    const snapshot = await storage.load();

    expect(snapshot.currentList).toBeNull();
    expect(snapshot.meta.name).toBe('');
    expect(snapshot.participants).toHaveLength(3);
    expect(snapshot.groups).toHaveLength(1);
    expect(snapshot.history).toHaveLength(1);
  });

  it('reveals only for the right name and remembers it', async () => {
    await storage.setDrawName('Office');
    const draw = await storage.createDraw();
    const assignment = draw.assignments.find((a) => a.giverId === 'p0')!;
    const receiver = people.find((p) => p.id === assignment.receiverId)!;

    expect(await storage.reveal(draw.id, assignment.id, 'Wrong')).toBeNull();
    expect((await storage.load()).currentList!.assignments[0].revealed).toBe(
      false
    );

    expect(await storage.reveal(draw.id, assignment.id, ' ana ')).toBe(
      receiver.name
    );
    const snapshot = await storage.load();
    for (const list of [snapshot.currentList!, snapshot.history[0]]) {
      expect(
        list.assignments.find((a) => a.id === assignment.id)!.revealed
      ).toBe(true);
    }
  });

  it('refuses to draw without a name', async () => {
    await expect(storage.createDraw()).rejects.toThrow(
      'Name the draw first (2 to 60 characters).'
    );
  });

  it('undoes a draw that could only be partly saved', async () => {
    await storage.setDrawName('Office');
    await storage.createDraw();
    const before = await storage.load();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const save = localStorage.setItem.bind(localStorage);
    let failed = false;
    // happy-dom binds setItem on first use, so mock the object, not the prototype
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'secret-santa-history' && !failed) {
        failed = true;
        throw new Error('full');
      }
      save(key, value);
    });

    await expect(storage.createDraw()).rejects.toThrow();

    expect(failed).toBe(true);
    expect(await storage.load()).toEqual(before);
  });

  it('opens an earlier draw and continues its name', async () => {
    await storage.setDrawName('Office');
    const office = await storage.createDraw();
    await storage.setDrawName('Family');
    await storage.createDraw();

    await storage.selectDraw(office.id);
    const snapshot = await storage.load();

    expect(snapshot.currentList!.id).toBe(office.id);
    expect(snapshot.meta).toEqual({ name: 'Office', lastVersion: 1 });
  });
});
