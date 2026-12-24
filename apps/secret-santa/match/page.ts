import { decodeMatch, MATCH_PARAMETER } from '../src/shared/match-link';
import type { Language } from '../src/shared/route';
import { fitWords } from './fit';
import { texts } from './texts';

/** Names can have 50 letters */
const sizeOf = ({ length }: string) =>
  length > 20 ? ' is-longest' : length > 9 ? ' is-long' : '';

/**
 * Shows the match from the link. Names are only ever set as text, and the
 * match is not on the page until the button is pressed.
 */
export function showPage(
  document: Document,
  query: string,
  browserLanguage: string,
  /** From the address, for links that are damaged */
  pageLanguage: Language | null = null
): void {
  const match = decodeMatch(
    new URLSearchParams(query).get(MATCH_PARAMETER) ?? ''
  );
  const browser = browserLanguage.slice(0, 2);
  const language =
    match?.language ??
    pageLanguage ??
    (browser === 'de' || browser === 'hr' ? browser : 'en');
  const text = texts[language];
  document.documentElement.lang = language;

  const line = (tag: string, content: string, className = '') => {
    const element = document.createElement(tag);
    element.textContent = content;
    if (className) element.className = className;
    return element;
  };
  const main = document.querySelector('main')!;

  if (!match) {
    main.replaceChildren(line('h1', text.damaged), line('p', text.help));
    return;
  }

  // The button moves the front away and puts the match on the card
  const part = (className: string) => line('div', '', className);
  const card = part('card');
  card.setAttribute('aria-live', 'polite');
  const [back, front] = [part('back'), part('front')];
  front.append(line('span', match.giver, 'front-name'));
  back.setAttribute('aria-hidden', 'true');
  front.setAttribute('aria-hidden', 'true');
  const reveal = part('reveal');
  reveal.append(back, card, front);

  const fitNames = () =>
    main.querySelectorAll<HTMLElement>('h1, .receiver').forEach(fitWords);
  const note = line('p', text.careful, 'note');
  const button = line('button', text.reveal) as HTMLButtonElement;
  button.type = 'button';
  button.addEventListener('click', () => {
    const isOpen = reveal.classList.toggle('is-open');
    if (isOpen) {
      card.append(
        line('p', text.result),
        line('strong', match.receiver, `receiver${sizeOf(match.receiver)}`)
      );
    } else {
      card.replaceChildren();
    }
    fitNames();
    note.textContent = isOpen ? text.secret : text.careful;
    button.textContent = isOpen ? text.hide : text.reveal;
  });
  main.replaceChildren(
    line('p', `${match.draw}, ${text.version} ${match.version}`, 'draw'),
    line('h1', text.hello(match.giver), sizeOf(match.giver).trim()),
    reveal,
    note,
    button
  );
  fitNames();
  document.defaultView?.addEventListener('resize', fitNames);
  // Letters have another width once their font is there
  document.fonts?.addEventListener('loadingdone', fitNames);
}
