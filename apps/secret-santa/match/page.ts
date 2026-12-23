import { decodeMatch, MATCH_PARAMETER } from '../src/shared/match-link';
import { texts } from './texts';

/**
 * Shows the match from the link. Names are only ever set as text, and the
 * match is not on the page until the button is pressed.
 */
export function showPage(
  document: Document,
  query: string,
  browserLanguage: string
): void {
  const match = decodeMatch(
    new URLSearchParams(query).get(MATCH_PARAMETER) ?? ''
  );
  const browser = browserLanguage.slice(0, 2);
  const language =
    match?.language ?? (browser === 'de' || browser === 'hr' ? browser : 'en');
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

  const button = line('button', text.reveal) as HTMLButtonElement;
  button.type = 'button';
  const content = document.createElement('div');
  content.setAttribute('aria-live', 'polite');
  content.append(
    line('h1', text.hello(match.giver)),
    line('p', text.careful),
    button
  );
  button.addEventListener('click', () => {
    content.replaceChildren(
      line('p', text.result),
      line('strong', match.receiver, 'receiver'),
      line('p', text.secret)
    );
  });
  main.replaceChildren(
    line('p', `${match.draw} · ${text.version} ${match.version}`, 'draw'),
    content
  );
}
