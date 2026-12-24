/**
 * Alpine.js store for the cookie banner and the cookie policy.
 * Code for statistics or marketing must start through whenAllowed().
 */
import {
  COOKIES,
  POLICY_CHANGED,
  type Category,
  type OptionalCategory,
  type StoredItem,
} from '@/shared/cookies';
import { PRIVACY_CHANGED, PRIVACY_SECTIONS } from '@/shared/privacy';

export const CONSENT_KEY = 'secret-santa-consent';
type Page = 'cookies' | 'privacy';
const PAGES: Page[] = ['cookies', 'privacy'];
const pageInAddress = (): Page | null =>
  PAGES.find((page) => location.hash === `#${page}`) ?? null;
const ASK_AGAIN_AFTER = 365 * 24 * 60 * 60 * 1000;
const OPTIONAL: OptionalCategory[] = ['statistics', 'marketing'];

interface Consent {
  /** The policy that was agreed to */
  changed: string;
  decidedAt: number;
  allowed: OptionalCategory[];
}

function readConsent(changed: string): Consent | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CONSENT_KEY) ?? 'null');
    const age = Date.now() - saved.decidedAt;
    if (saved.changed !== changed || !(age < ASK_AGAIN_AFTER)) return null;
    return {
      changed,
      decidedAt: saved.decidedAt,
      allowed: OPTIONAL.filter((category) => saved.allowed.includes(category)),
    };
  } catch {
    return null;
  }
}

/** A cookie can only be removed with the domain it was set for */
function removeCookie(name: string): void {
  const labels = location.hostname.split('.');
  const domains = labels.map((_, i) => `; domain=${labels.slice(i).join('.')}`);
  for (const domain of ['', ...domains]) {
    document.cookie = `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
  }
}

function removeStored({ name, kind }: StoredItem): void {
  const isMatch = (other: string) =>
    name.endsWith('*') ? other.startsWith(name.slice(0, -1)) : other === name;
  if (kind === 'cookie') {
    document.cookie
      .split('; ')
      .map((cookie) => cookie.split('=')[0])
      .filter(isMatch)
      .forEach(removeCookie);
    return;
  }
  const storage = kind === 'local' ? localStorage : sessionStorage;
  Object.keys(storage)
    .filter(isMatch)
    .forEach((key) => storage.removeItem(key));
}

export default ({
  items = COOKIES,
  changed = POLICY_CHANGED,
  reload = () => location.reload(),
} = {}) => {
  let waiting: { category: OptionalCategory; start: () => void }[] = [];
  let focusedBefore: HTMLElement | null = null;
  let askedFrom: Element | null = null;

  /** Back to the button that opened the banner, or to the page's heading */
  const leaveBanner = () => {
    const places = [askedFrom, ...document.querySelectorAll('h1')];
    askedFrom = null;
    // After the banner is gone and the page has changed
    setTimeout(() => {
      for (const place of places as (HTMLElement | null)[]) {
        if (place?.tagName === 'H1') place.tabIndex = -1;
        place?.focus();
        // Hidden ones do not take the focus
        if (place && document.activeElement === place) return;
      }
    }, 20);
  };

  return {
    version: import.meta.env.VITE_TARGET === 'full' ? 'full' : 'free',
    changed,
    consent: null as Consent | null,
    isOpen: false,
    /** The page that is open: the cookie policy or the privacy notice */
    page: null as Page | null,
    /** What is ticked in the banner */
    draft: { statistics: false, marketing: false },
    /** Removes the cookies only the backend can. False if that failed. */
    onWithdraw: null as (() => Promise<boolean>) | null,

    init(): void {
      this.use(readConsent(changed));
      this.isOpen = !this.isDecided;
      this.page = pageInAddress();
      window.addEventListener('hashchange', () => {
        this.page = pageInAddress();
      });
      // Answered in another tab
      window.addEventListener('storage', ({ key }) => {
        if (key !== CONSENT_KEY) return;
        this.use(readConsent(changed));
        this.isOpen = !this.isDecided;
      });
    },

    get showsPolicy(): boolean {
      return this.page !== null;
    },

    get privacy(): { changed: string; sections: string[] } {
      return {
        changed: PRIVACY_CHANGED,
        sections: PRIVACY_SECTIONS[this.version as 'free' | 'full'],
      };
    },

    get isDecided(): boolean {
      return this.consent !== null;
    },

    /** Everything this version keeps, for the policy */
    get items(): StoredItem[] {
      return items.filter(({ versions }) =>
        versions.includes(this.version as 'free' | 'full')
      );
    },

    /** The same, with one entry for all that serve the same purpose */
    get groups(): (StoredItem & { names: string[] })[] {
      const first = this.items.filter(
        ({ text }, i, all) => all.findIndex((x) => x.text === text) === i
      );
      return first.map((item) => ({
        ...item,
        names: this.items
          .filter(({ text }) => text === item.text)
          .map(({ name }) => name),
      }));
    },

    /** The optional ones that exist */
    get categories(): OptionalCategory[] {
      return OPTIONAL.filter((category) =>
        this.items.some((item) => item.category === category)
      );
    },

    allows(category: Category): boolean {
      if (!this.consent) return false;
      return (
        category === 'necessary' || this.consent.allowed.includes(category)
      );
    },

    /** Changes the answer, starting and stopping what depends on it */
    use(consent: Consent | null): void {
      const stopped = OPTIONAL.filter(
        (category) =>
          this.allows(category) && !consent?.allowed.includes(category)
      );
      this.consent = consent;
      for (const category of OPTIONAL) {
        this.draft[category] = this.allows(category);
      }
      if (stopped.length > 0) {
        items
          .filter(({ category }) => (stopped as Category[]).includes(category))
          .forEach(removeStored);
        reload();
        return;
      }
      const ready = waiting.filter(({ category }) => this.allows(category));
      waiting = waiting.filter(({ category }) => !this.allows(category));
      ready.forEach(({ start }) => start());
    },

    /** Necessary ones are always part of it */
    accept(allowed: OptionalCategory[] = []): void {
      const consent = { changed, decidedAt: Date.now(), allowed: [...allowed] };
      try {
        localStorage.setItem(CONSENT_KEY, JSON.stringify(consent));
      } catch {
        // It still counts for this visit
      }
      this.isOpen = false;
      leaveBanner();
      this.use(consent);
    },

    acceptDraft(): void {
      this.accept(this.categories.filter((category) => this.draft[category]));
    },

    whenAllowed(category: OptionalCategory, start: () => void): void {
      if (this.allows(category)) start();
      else waiting.push({ category, start });
    },

    open(): void {
      askedFrom = document.activeElement;
      this.isOpen = true;
    },

    later(): void {
      this.isOpen = false;
      leaveBanner();
    },

    async withdraw(): Promise<void> {
      if (this.onWithdraw && !(await this.onWithdraw())) return;
      try {
        localStorage.removeItem(CONSENT_KEY);
      } catch {
        // Nothing was saved
      }
      this.use(null);
      this.open();
    },

    openPolicy(page: Page = 'cookies'): void {
      // From one to the other, the way back stays the same
      if (!this.page) {
        focusedBefore = document.activeElement as HTMLElement | null;
      }
      location.hash = page;
      this.page = page;
    },

    closePolicy(): void {
      history.replaceState(
        history.state,
        '',
        location.pathname + location.search
      );
      this.page = null;
      // After the page behind it can be used again
      setTimeout(() => focusedBefore?.focus());
    },
  };
};
