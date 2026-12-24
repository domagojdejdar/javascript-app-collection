import { readdirSync, readFileSync } from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GlobalModal from '@/components/GlobalModal';
import AssignmentViewer from '@/components/AssignmentViewer';
import de from '@/i18n/de';
import en from '@/i18n/en';
import hr from '@/i18n/hr';
import { initialOf, isCompact } from '@/utils/people-view';
import { buildPage } from '../../page-parts';

const source = readFileSync('index.html', 'utf8');
const pages = [buildPage(source, false), buildPage(source, true)];
const css = readdirSync('src/styles')
  .filter((file) => file !== 'swatches.css')
  .map((file) => readFileSync(`src/styles/${file}`, 'utf8'))
  .join('\n');
const EMOJI = /[\u2190-\u21ff\u2600-\u27bf\u2b00-\u2bff\u{1f000}-\u{1ffff}]/u;

describe('people', () => {
  it('become compact rows from 12', () => {
    expect(isCompact(0)).toBe(false);
    expect(isCompact(11)).toBe(false);
    expect(isCompact(12)).toBe(true);
  });

  it('are marked with their whole first letter', () => {
    expect(initialOf('đurđa')).toBe('Đ');
    expect(initialOf(' ana')).toBe('A');
    expect(initialOf('😀x')).toBe('😀');
    expect(initialOf('')).toBe('');
  });
});

describe('checking a match in the row', () => {
  const [ana, ivan] = ['a1', 'a2'].map((id) => ({
    id,
    giverId: id,
    receiverId: 'x',
    revealed: false,
  }));
  let viewer: any;
  beforeEach(() => {
    vi.stubGlobal('Alpine', { store: () => undefined });
    viewer = AssignmentViewer();
    viewer.$nextTick = () => undefined;
    return () => vi.unstubAllGlobals();
  });

  it('has one row open at most', () => {
    expect(viewer.isChecking(ana)).toBe(false);
    viewer.toggleCheck(ana);
    expect(viewer.isChecking(ana)).toBe(true);
    viewer.verificationModal.inputName = 'An';
    viewer.toggleCheck(ivan);
    expect(viewer.isChecking(ana)).toBe(false);
    expect(viewer.isChecking(ivan)).toBe(true);
    expect(viewer.verificationModal.inputName).toBe('');
    viewer.toggleCheck(ivan);
    expect(viewer.isChecking(ivan)).toBe(false);
  });
});

describe('the page', () => {
  it.each([0, 1])('has the theme and language choice in both places', (i) => {
    const [, menu] = pages[i].split('<dialog');
    const header = pages[i].split('<header')[i + 1].split('<dialog')[0];
    for (const place of [header, menu.split('</dialog>')[0]]) {
      expect(place).toContain('$store.theme.choose(');
      expect(place).toContain('$store.i18n.setLanguage(');
    }
  });

  it('has no emoji', () => {
    for (const page of pages) expect(page.match(EMOJI)).toBeNull();
    for (const texts of [en, de, hr]) {
      expect(JSON.stringify(texts).match(EMOJI)).toBeNull();
    }
  });

  it('leaves every colour to the theme', () => {
    for (const page of pages) {
      expect(page).not.toMatch(
        /(christmas|gray|white|black|red|green|yellow|blue)-\d|christmas-|(bg|text)-(white|black)|style="/
      );
    }
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it('wraps long names', () => {
    for (const name of ['.page-title', '.person-name', '.match-name']) {
      const rule = css.match(new RegExp(`\\${name}[^{}]*\\{([^}]*)\\}`))?.[1];
      expect(rule, name).toContain('overflow-wrap: anywhere');
    }
  });

  it('stops all motion for people who do not want it', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});

describe('leaving a question without an answer', () => {
  it('starts on the text, not on a button', () => {
    for (const page of pages) {
      expect(page).toMatch(/<p id="global-modal-message"[^>]* autofocus/);
    }
  });

  it('never confirms it', () => {
    const modal = GlobalModal();
    const [confirmed, cancelled] = [vi.fn(), vi.fn()];
    modal.confirm('Really?', confirmed, cancelled);
    modal.dismiss();
    expect(modal.isOpen).toBe(false);
    expect(confirmed).not.toHaveBeenCalled();
    expect(cancelled).toHaveBeenCalledTimes(1);
    modal.alert('Done');
    modal.dismiss();
    expect(modal.isOpen).toBe(false);
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});

it('darkens the page behind windows and the menu', () => {
  const css = readFileSync('src/styles/layout.css', 'utf8');
  expect(css).toMatch(
    /\.dialog::backdrop,\s*\.side-menu::backdrop \{\s*background:/
  );
});
