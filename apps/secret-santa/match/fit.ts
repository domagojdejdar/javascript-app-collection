/** Below this, breaking a very long word is better */
const SMALLEST = 18;

/** Makes the text smaller if its longest word does not fit on a line */
export function fitWords(element: HTMLElement): void {
  const { style } = element;
  const width = () => element.getBoundingClientRect().width;
  style.fontSize = '';
  const room = width();
  // As narrow as possible without breaking a word
  style.overflowWrap = 'normal';
  style.width = 'min-content';
  const longestWord = width();
  style.overflowWrap = '';
  style.width = '';
  if (longestWord <= room) return;
  const size = parseFloat(getComputedStyle(element).fontSize);
  const fitting = Math.floor((size * room) / longestWord);
  style.fontSize = `${Math.max(SMALLEST, fitting)}px`;
}
