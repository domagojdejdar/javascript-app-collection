import { describe, expect, it } from 'vitest';
import { fitWords } from '../../match/fit';

/** A box in which the longest word needs `letters` times half the font size */
function box(letters: number, width: number, start: number): HTMLElement {
  const element = document.createElement('strong');
  document.body.append(element);
  element.className = 'receiver';
  const size = () => parseFloat(element.style.fontSize || `${start}`);
  const style = document.createElement('style');
  style.textContent = `.receiver { font-size: ${start}px }`;
  document.head.append(style);
  element.getBoundingClientRect = () => {
    // As wide as the longest word, unless words may be broken
    const isWord =
      element.style.width === 'min-content' &&
      element.style.overflowWrap === 'normal';
    return { width: isWord ? (letters * size()) / 2 : width } as DOMRect;
  };
  return element;
}

describe('names on the match page', () => {
  it('get smaller until no word is broken', () => {
    const element = box(9, 200, 56);
    fitWords(element);
    expect(element.style.fontSize).toBe('44px');
    expect(element.style.overflowWrap).toBe('');
    expect(element.style.width).toBe('');
  });

  it('get smaller if a word is too wide by less than a pixel', () => {
    const element = box(9, 251.8, 56);
    fitWords(element);
    expect(element.style.fontSize).toBe('55px');
  });

  it('keep their size if they fit', () => {
    const element = box(3, 200, 56);
    fitWords(element);
    expect(element.style.fontSize).toBe('');
  });

  it('stay readable, so one very long word may be broken', () => {
    const element = box(50, 200, 24);
    fitWords(element);
    expect(element.style.fontSize).toBe('18px');
    expect(element.style.overflowWrap).toBe('');
  });

  it('get bigger again when there is more room', () => {
    const element = box(9, 200, 56);
    element.style.fontSize = '20px';
    fitWords(element);
    expect(element.style.fontSize).toBe('44px');
  });
});
