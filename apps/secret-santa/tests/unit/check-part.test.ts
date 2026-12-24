import AlpineJs from 'alpinejs';
import { readFileSync } from 'fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** The form in a person's row, as both lists of people use it */
const part = readFileSync('src/parts/check.html', 'utf8');
const tick = () => new Promise((done) => setTimeout(done, 20));
let row: any;
// Its types leave out what is used here
const Alpine = AlpineJs as any;

beforeEach(async () => {
  Alpine.magic('t', () => (key: string) => key);
  row = Alpine.reactive({
    open: true,
    assignment: {},
    checkInputId: 'check',
    giverName: 'Ana',
    receiverName: 'Marko',
    verificationModal: {
      inputName: '',
      error: null,
      isChecking: false,
      isRevealing: false,
      revealCountdown: 5,
    },
    isChecking: () => row.open,
    toggleCheck: vi.fn(() => {
      row.open = !row.open;
    }),
  });
  Alpine.data('row', () => row);
  document.body.innerHTML = `<ul><li class="person" x-data="row"><button class="person-check">x</button>${part}</li></ul>`;
  Alpine.initTree(document.body);
  await tick();
});
afterEach(() => Alpine.destroyTree(document.body));

const escape = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

it('keeps the keyboard in the row when the match is shown', async () => {
  document.querySelector<HTMLInputElement>('#check')!.focus();
  row.verificationModal.isRevealing = true;
  await tick();
  expect(document.activeElement?.className).toBe('person-check');
});

it('closes a shown match with Escape', async () => {
  escape();
  expect(row.open).toBe(true);
  row.verificationModal.isRevealing = true;
  await tick();
  escape();
  expect(row.open).toBe(false);
});
