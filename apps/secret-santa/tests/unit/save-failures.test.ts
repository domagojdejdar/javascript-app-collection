import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Alpine from 'alpinejs';
import AssignmentViewer from '@/components/AssignmentViewer';
import ConfigPage from '@/components/ConfigPage';
import GlobalModal from '@/components/GlobalModal';
import HistoryModal from '@/components/HistoryModal';
import HomePage from '@/components/HomePage';
import Navigation from '@/components/Navigation';
import { changeLanguage, initI18n } from '@/i18n';
import { storage } from '@/storage';
import configStore from '@/stores/config';
import drawStore, { loadAll } from '@/stores/draw';
import groupsStore from '@/stores/groups';
import historyStore from '@/stores/history';
import i18nStore from '@/stores/i18n';
import participantsStore from '@/stores/participants';
import { getCurrentPage, navigateTo } from '@/utils/router';

const SAVE_FAILED = 'Failed to save. Your browser storage might be full.';
const store = (name: string) => Alpine.store(name);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('messages after saving', () => {
  const breakSaving = () => {
    const fail = () => {
      throw new Error('full');
    };
    vi.spyOn(localStorage, 'setItem').mockImplementation(fail);
    vi.spyOn(localStorage, 'removeItem').mockImplementation(fail);
  };

  beforeEach(async () => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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
    await loadAll();
    for (const name of ['Ana', 'Ivan', 'Marta']) {
      await store('participants').add(name);
    }
    await store('draw').setName('Office');
    for (let i = 0; i < 3; i++) await store('history').generate();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each([
    ['en', 'Oldest draws removed from history: 2'],
    ['de', 'Älteste Auslosungen aus dem Verlauf entfernt: 2'],
    ['hr', 'Najstarija izvlačenja uklonjena iz povijesti: 2'],
  ] as const)(
    'says how many draws a lower limit removed (%s)',
    async (lang, text) => {
      await changeLanguage(lang);
      const page = ConfigPage() as any;
      page.tempMaxHistoryCount = 1;
      await page.saveMaxHistoryCount();
      expect(store('globalModal').message).toBe(text);
      expect(store('history').history).toHaveLength(1);
    }
  );

  it('does not claim draws were removed when saving fails', async () => {
    const page = ConfigPage() as any;
    page.tempMaxHistoryCount = 1;
    breakSaving();
    await page.saveMaxHistoryCount();
    expect(store('globalModal').message).toBe(SAVE_FAILED);
    expect(store('history').history).toHaveLength(3);
  });

  it('reports a failed remake', async () => {
    breakSaving();
    const page = HistoryModal() as any;
    await page.executeRemake(store('history').history[0]);
    expect(store('globalModal').message).toBe(SAVE_FAILED);
  });

  it('reports a failed history clear', async () => {
    vi.spyOn(storage, 'clearHistory').mockRejectedValue(new Error('offline'));
    const page = HistoryModal() as any;
    page.clearHistory();
    store('globalModal').handleConfirm();
    await flush();
    expect(store('globalModal').isOpen).toBe(true);
    expect(store('globalModal').message).toBe(SAVE_FAILED);
  });

  it('reports a failed new draw from the home page', async () => {
    navigateTo('home');
    breakSaving();
    await (HomePage() as any).startFresh();
    expect(store('globalModal').message).toBe(SAVE_FAILED);
    expect(getCurrentPage()).toBe('home');
  });

  it('reports a failed reset from the menu and stays on the page', async () => {
    navigateTo('groups');
    breakSaving();
    await (Navigation() as any).executeReset();
    expect(store('globalModal').message).toBe(SAVE_FAILED);
    expect(getCurrentPage()).toBe('groups');
  });

  it('reports a failed reset from the settings page', async () => {
    breakSaving();
    (ConfigPage() as any).resetCurrentSession();
    store('globalModal').handleConfirm();
    await flush();
    expect(store('globalModal').message).toBe(SAVE_FAILED);
  });

  it('explains an impossible draw in the chosen language', async () => {
    await changeLanguage('hr');
    await store('groups').create('Par');
    const { id } = store('groups').groups[0];
    await store('groups').addParticipant(
      id,
      store('participants').participants[0].id
    );
    await store('groups').addParticipant(
      id,
      store('participants').participants[1].id
    );
    expect(await store('history').generate()).toBe(false);
    expect(store('history').error).toBe(
      'S ovim grupama izvlačenje nije moguće. Uklonite nekoga iz grupe i pokušajte ponovno.'
    );
  });

  it('labels the matches with their own draw, not the one being set up', async () => {
    await store('draw').setName('Family');
    const viewer = AssignmentViewer() as any;
    expect(viewer.drawLabel).toBe('Office');
    delete store('history').currentList.name;
    expect(viewer.drawLabel).toBe(
      viewer.formatDate(store('history').currentList.timestamp)
    );
  });
});
