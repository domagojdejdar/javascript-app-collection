import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AssignmentViewer from '@/components/AssignmentViewer';
import HistoryModal from '@/components/HistoryModal';
import type { Assignment, GeneratedList } from '@/types';
import { navigateTo } from '@/utils/router';
import { sameName } from '@/utils/validation';

const first: Assignment = {
  id: 'a1',
  giverId: 'ana',
  receiverId: 'ivan',
  revealed: false,
};
const second: Assignment = {
  id: 'a2',
  giverId: 'ivan',
  receiverId: 'ana',
  revealed: false,
};
const list: GeneratedList = {
  id: 'draw',
  timestamp: 1,
  assignments: [first, second],
  participants: [
    { id: 'ana', name: 'Ana', createdAt: 1 },
    { id: 'ivan', name: 'Ivan', createdAt: 1 },
  ],
  groups: [],
};
const names: Record<string, string> = { ana: 'Ana', ivan: 'Ivan' };

describe.each([
  ['draw page', AssignmentViewer],
  ['history page', HistoryModal],
])('match window on the %s', (_label, factory) => {
  let component: any;
  let firstGiver = 'Ana';
  const modal = () => component.verificationModal;
  const open = (assignment: Assignment) =>
    component.openVerificationModal(assignment);
  const reveal = () => {
    modal().inputName = names[modal().assignment.giverId];
    return component.verifyAndReveal();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    firstGiver = 'Ana';
    const stores: Record<string, unknown> = {
      history: {
        currentList: list,
        history: [list],
        reveal: async (_list: string, id: string, typed: string) =>
          sameName(typed, id === 'a1' ? firstGiver : 'Ivan') ? 'Match' : null,
      },
      config: { allowHistoryAssignmentView: true },
      i18n: { t: (key: string) => key },
    };
    (window as any).Alpine = { store: (name: string) => stores[name] };
    component = factory();
    component.$nextTick = (callback: () => void) => callback();
    component.init?.();
    component.selectList?.(list);
  });

  afterEach(() => {
    component.closeVerificationModal();
    vi.useRealTimers();
    delete (window as any).Alpine;
  });

  it('stays open while the name is being typed', () => {
    open(first);
    vi.advanceTimersByTime(60000);
    expect(modal().isOpen).toBe(true);
    expect(modal().isRevealing).toBe(false);
  });

  it('gives a second match its full 5 seconds after the first was closed early', async () => {
    open(first);
    await reveal();
    vi.advanceTimersByTime(2000);
    component.closeVerificationModal();

    open(second);
    vi.advanceTimersByTime(10000);
    expect(modal().isOpen).toBe(true);

    await reveal();
    vi.advanceTimersByTime(4999);
    expect(modal().isRevealing).toBe(true);
    vi.advanceTimersByTime(1);
    expect(modal().isOpen).toBe(false);
  });

  it('runs one countdown when confirmed twice', async () => {
    open(first);
    await Promise.all([reveal(), reveal()]);
    vi.advanceTimersByTime(1000);
    expect(modal().revealCountdown).toBe(4);
  });

  it('accepts an accented name typed as separate characters', async () => {
    firstGiver = 'Željko';
    open(first);
    modal().inputName = 'z\u030Celjko';
    await component.verifyAndReveal();
    expect(modal().isRevealing).toBe(true);
    expect(component.receiverName).toBe('Match');
  });

  it('shows nothing and no countdown for a wrong name', async () => {
    open(first);
    modal().inputName = 'Ivan';
    await component.verifyAndReveal();
    vi.advanceTimersByTime(10000);
    expect(modal().isOpen).toBe(true);
    expect(modal().error).toBe('viewer.nameError');
    expect(component.receiverName).toBe('');
  });

  it('does not reveal into a window closed while checking the name', async () => {
    open(first);
    const pending = reveal();
    component.closeVerificationModal();
    open(second);
    await pending;
    expect(modal().isRevealing).toBe(false);
    expect(component.receiverName).toBe('');
  });

  it('hides the match when the page changes', async () => {
    open(first);
    await reveal();
    navigateTo('home');
    expect(modal().isOpen).toBe(false);
  });
});
