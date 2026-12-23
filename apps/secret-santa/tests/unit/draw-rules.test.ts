import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import AssignmentGenerator from '@/components/AssignmentGenerator';
import HistoryModal from '@/components/HistoryModal';
import { changeLanguage, initI18n } from '@/i18n';
import configStore from '@/stores/config';
import drawStore, { loadAll } from '@/stores/draw';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import i18nStore from '@/stores/i18n';
import participantsStore from '@/stores/participants';
import { navigateTo } from '@/utils/router';

const store = (name: string) => Alpine.store(name);
const draw = () => store('history').generate();
const person = (index: number) => store('participants').participants[index].id;

describe('drawing', () => {
  beforeEach(async () => {
    localStorage.clear();
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
    window.Alpine = Alpine;
    await initI18n('en');
    await changeLanguage('en');
    Alpine.store('i18n', i18nStore());
    Alpine.store('config', configStore());
    Alpine.store('draw', drawStore());
    Alpine.store('participants', participantsStore());
    Alpine.store('groups', groupsStore());
    Alpine.store('history', historyStore());
    await loadAll();
    for (const name of ['Ana', 'Ivan', 'Marta']) {
      await store('participants').add(name);
    }
    await store('draw').setName('Office');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('is blocked while the name field is empty', async () => {
    const page = AssignmentGenerator() as any;
    expect(page.canDraw).toBe(true);
    store('draw').draft = '';
    expect(page.canDraw).toBe(false);
    await page.generate();
    expect(store('history').history).toHaveLength(0);
  });

  it('continues the versions of a name whose draws left history', async () => {
    store('config').maxHistoryCount = 2;
    await store('config').setMaxHistoryCount(1);
    await draw();
    await draw();
    await store('history').startFresh();
    await store('draw').setName('Family');
    await draw();
    expect(store('history').currentList.version).toBe(1);
    await store('draw').setName('office');
    expect(store('draw').lastVersion).toBe(2);
    await draw();
    expect(store('history').currentList.version).toBe(3);
  });

  it('shows new reveals in an open history entry after another draw', async () => {
    await draw();
    const page = HistoryModal() as any;
    page.selectList(store('history').history[0]);
    await draw();
    const { id, assignments } = page.selectedList;
    const giver = store('participants').getById(assignments[0].giverId).name;
    await store('history').reveal(id, assignments[0].id, giver);
    expect(page.getRevealedCount(page.selectedList)).toBe(1);
  });

  it('closes a history entry that no longer exists', async () => {
    await draw();
    const page = HistoryModal() as any;
    page.selectList(store('history').history[0]);
    await store('history').clearHistory();
    expect(page.selectedList).toBeNull();
  });

  it('drops an old error when the page changes', async () => {
    const page = AssignmentGenerator() as any;
    page.init();
    await store('groups').create('Pair');
    await store('groups').addParticipant(
      store('groups').groups[0].id,
      person(0)
    );
    await draw();
    expect(page.error).toContain('only one member');
    navigateTo('groups');
    expect(page.error).toBeNull();
  });

  it('allows 100 people and refuses the next one', async () => {
    for (let i = 4; i <= 100; i++) {
      expect(await store('participants').add(`Person ${i}`)).toBe(true);
    }
    expect(await store('participants').add('One more')).toBe(false);
    expect(store('participants').count()).toBe(100);
    expect(store('participants').error).toBe(
      'A draw can have at most 100 people.'
    );
  });

  it.each([
    ['de', 'Diese Person ist bereits in der Liste.'],
    ['hr', 'Osoba s tim imenom već je na popisu.'],
  ] as const)('explains a repeated name (%s)', async (lang, text) => {
    await changeLanguage(lang);
    await store('participants').add('ana');
    expect(store('participants').error).toBe(text);
  });

  it('names the group that is too small in the chosen language', async () => {
    await changeLanguage('hr');
    await store('groups').create("Pero & 'Ko");
    await store('groups').addParticipant(
      store('groups').groups[0].id,
      person(0)
    );
    await draw();
    expect(store('history').error).toBe(
      'Grupa "Pero & \'Ko" ima samo jednog člana. Dodajte još nekoga ili uklonite grupu.'
    );
  });

  it('explains a repeated group name in the chosen language', async () => {
    await changeLanguage('hr');
    await store('groups').create('Par');
    await store('groups').create('par');
    expect(store('groups').error).toBe('Grupa s tim nazivom već postoji.');
  });
});
