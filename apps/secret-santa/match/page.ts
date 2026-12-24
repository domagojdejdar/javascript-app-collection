import de from '../src/i18n/privacy/de';
import en from '../src/i18n/privacy/en';
import hr from '../src/i18n/privacy/hr';
import { decodeMatch, MATCH_PARAMETER } from '../src/shared/match-link';
import { PRIVACY_CHANGED } from '../src/shared/privacy';
import type { Language } from '../src/shared/route';
import { fitWords } from './fit';
import { texts } from './texts';

const notices = { en, de, hr };
const isNotice = () => location.hash === '#privacy';

/** In the order of the app */
const LANGUAGES: [Language, name: string][] = [
  ['en', 'English'],
  ['hr', 'Hrvatski'],
  ['de', 'Deutsch'],
];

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
  /** From the address. The one in the link is for links without it. */
  pageLanguage: Language | null = null,
  onLanguage: (language: Language) => void = () => {}
): void {
  const match = decodeMatch(
    new URLSearchParams(query).get(MATCH_PARAMETER) ?? ''
  );
  const browser = browserLanguage.slice(0, 2);
  let language: Language =
    pageLanguage ??
    match?.language ??
    (browser === 'de' || browser === 'hr' ? browser : 'en');
  let isOpen = false;

  const line = (tag: string, content: string, className = '') => {
    const element = document.createElement(tag);
    element.textContent = content;
    if (className) element.className = className;
    return element;
  };
  const main = document.querySelector('main')!;

  const picker = line('div', '', 'languages');
  picker.setAttribute('role', 'group');
  const choices = LANGUAGES.map(([code, name]) => {
    const choice = line('button', code.toUpperCase(), 'language');
    choice.setAttribute('type', 'button');
    choice.setAttribute('aria-label', name);
    choice.lang = code;
    choice.addEventListener('click', () => {
      language = code;
      onLanguage(code);
      write();
    });
    return choice;
  });
  picker.append(...choices);
  document.querySelector('.languages')?.remove();
  main.before(picker);

  const footer = line('footer', '');
  const link = line('a', '') as HTMLAnchorElement;
  link.href = '#privacy';
  footer.append(link);
  document.querySelector('footer')?.remove();
  main.after(footer);

  const fitNames = () =>
    main.querySelectorAll<HTMLElement>('h1, .receiver').forEach(fitWords);

  function writeNotice(): void {
    const { title, full } = notices[language];
    const date = new Date(`${PRIVACY_CHANGED}T12:00`);
    const parts = [
      line('h1', title),
      line(
        'p',
        texts[language].changed(
          date.toLocaleDateString(language, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        )
      ),
      ...Object.values(full).map((part) => {
        const section = line('section', '');
        section.append(line('h2', part.title), line('p', part.text));
        return section;
      }),
    ];
    if (match) {
      const back = line('button', texts[language].back, 'return');
      back.setAttribute('type', 'button');
      back.addEventListener('click', () => {
        history.replaceState(null, '', location.pathname + location.search);
        turnPage();
      });
      parts.push(back);
    }
    main.replaceChildren(...parts);
    fitNames();
  }

  /** From the match to the notice or back */
  function turnPage(): void {
    write();
    const heading = main.querySelector('h1')!;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  /** Everything in the chosen language. A shown match stays shown. */
  function write(): void {
    const text = texts[language];
    document.documentElement.lang = language;
    picker.setAttribute('aria-label', text.language);
    choices.forEach((choice) =>
      choice.setAttribute('aria-pressed', String(choice.lang === language))
    );
    link.textContent = notices[language].title;
    footer.replaceChildren(...(isNotice() ? [] : [link]));
    main.classList.toggle('is-notice', isNotice());
    if (isNotice()) {
      writeNotice();
      return;
    }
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
    const note = line('p', '', 'note');
    const button = line('button', '');
    button.setAttribute('type', 'button');

    const showOrHide = () => {
      reveal.classList.toggle('is-open', isOpen);
      if (isOpen) {
        card.append(
          line('p', text.result),
          line('strong', match.receiver, `receiver${sizeOf(match.receiver)}`)
        );
      } else {
        card.replaceChildren();
      }
      note.textContent = isOpen ? text.secret : text.careful;
      button.textContent = isOpen ? text.hide : text.reveal;
    };
    button.addEventListener('click', () => {
      isOpen = !isOpen;
      showOrHide();
      fitNames();
    });
    showOrHide();
    main.replaceChildren(
      line('p', `${match.draw}, ${text.version} ${match.version}`, 'draw'),
      line('h1', text.hello(match.giver), sizeOf(match.giver).trim()),
      reveal,
      note,
      button
    );
    fitNames();
  }

  write();
  window.addEventListener('hashchange', turnPage);
  document.defaultView?.addEventListener('resize', fitNames);
  // Letters have another width once their font is there
  document.fonts?.addEventListener('loadingdone', fitNames);
}
