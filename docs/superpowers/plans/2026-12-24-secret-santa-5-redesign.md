# Secret Santa 5: Redesign With Eight Themes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the free version, the full version and the match page one new layout with eight themes, a theme picker, and an address for every language and theme.

**Architecture:** One layout reads CSS custom properties. A theme is a folder with a stylesheet, fonts and SVG pictures, and only the chosen one is loaded. The build writes one real HTML page per language and theme, so each address works on GitHub Pages, on Cloudflare and for the match page.

**Tech Stack:** TypeScript 5, Alpine.js 3, Vite 5, Tailwind 3, Vitest 1.6 with happy-dom; Worker with D1, Vitest 5. Fonts from `@fontsource` packages (plain font files, open licences).

**Spec:** `docs/superpowers/specs/2026-12-23-secret-santa-full-version-design.md`, section "Look and feel".

**Pictures to follow:** `.superpowers/designs/*.dc.html` (git-ignored, approved by the owner on 2026-12-24). `gen.py` and `more.py` there draw the SVGs.

## Global Constraints

- Themes, in this order: `knitted-jumper` (default), `christmas-post`, `wrapping-paper`, `gingerbread`, `northern-lights`, `advent-calendar`, `glass-baubles`, `straw-stars`.
- Languages: `en`, `de`, `hr`. Address: `<base>/<language>/<theme>/`. Names in the address are the same in every language.
- A theme changes colours, lettering, pictures and the reveal. It never changes wording, features or the order of elements.
- Full version: each list has its theme, and its match emails link to that theme. Free version: one theme, saved in the browser.
- `wrapping-paper` and `advent-calendar` show people as tiles for up to 11 people, and as compact rows from 12.
- The picker is in the header from 768 px, and in the side menu below that. The language choice sits next to it in both places.
- No request to another host: fonts and pictures are the app's own files.
- Text contrast at least 4.5:1, or 3:1 from 24 px. Buttons at least 44 px high. Visible focus. No sideways scrolling at 360 px. No emoji as icons.
- Motion is CSS only and off under `prefers-reduced-motion`.
- All existing behaviour and tests stay: typed name before a match, 5 seconds only after the reveal, separate sending, mode always visible.
- No cookie or stored value outside `src/shared/cookies.ts`. Nothing for statistics or marketing runs before consent, and refusing it costs no feature.
- Nothing private in the repository. Commits stay on `secret-santa-full-version`. Deploying needs the owner's yes.

## Review Focus

- A long draw name (60 letters) or person's name (50 letters) in the pixel or display lettering: it wraps, and nothing is cut off. Tested in Task 4, looked at in Task 9.
- A match link opened with an unknown theme or language, or an old link without either: the match still opens, in the default look. Tested in Task 7.
- Switching theme while typing or while a match is shown: nothing typed is lost, and the match does not stay open longer. Tested in Task 2.
- Two people or tabs with different themes on the same list: the last saved theme wins, without an error. Tested in Task 6.
- A theme's stylesheet fails to load: the page stays readable with the previous look, and the choice is not saved. Tested in Task 2.

---

### Task 1: An address for every language and theme

**Files:**
- Create: `src/shared/themes.ts`, `src/shared/route.ts`, `route-pages.ts`; Test: `tests/unit/route.test.ts`, `tests/unit/route-pages.test.ts`
- Modify: `vite.config.ts`, `vite.match.config.ts`, `src/i18n/index.ts` (remove `detectLanguageFromPath`)

**Interfaces:**
- Produces: `THEMES: readonly ThemeId[]`, `DEFAULT_THEME`, `isTheme(value: unknown): value is ThemeId`; `readRoute(path: string, base: string): { language: Language | null; theme: ThemeId | null }`; `routePath(base: string, language: Language, theme: ThemeId): string`; `routePages(html: string, base: string): { fileName: string; html: string }[]`

- [ ] **Step 1:** Write failing tests:

```ts
const BASE = '/javascript-app-collection/secret-santa/';
expect(readRoute(`${BASE}hr/christmas-post/`, BASE)).toEqual({ language: 'hr', theme: 'christmas-post' });
expect(readRoute('/de', '/')).toEqual({ language: 'de', theme: null });
expect(readRoute('/fr/disco/', '/')).toEqual({ language: null, theme: null });
expect(routePath(BASE, 'en', 'straw-stars')).toBe(`${BASE}en/straw-stars/`);
const pages = routePages('<html lang="en"><head><title>x</title></head></html>', '/');
expect(pages).toHaveLength(24);
const page = pages.find((p) => p.fileName === 'hr/gingerbread/index.html')!;
expect(page.html).toContain('<html lang="hr" data-theme="gingerbread"');
```

- [ ] **Step 2:** Run `npx vitest run tests/unit/route` and expect FAIL (modules missing).
- [ ] **Step 3:** Implement. `routePages` runs in `generateBundle` after Vite has written `index.html`, translates `<title>`, and links the theme's stylesheet in `<head>` so the first paint has the right look. The plain `index.html` stays as the start page.
- [ ] **Step 4:** Add `/assets/*` with `Cache-Control: public, max-age=31536000, immutable` to both `_headers` files. Their names contain a hash. HTML pages keep being checked for changes.
- [ ] **Step 5:** Run the tests and all three builds. Expect PASS, and 24 page folders in `dist`, `dist-full` and `dist-match`.
- [ ] **Step 6:** Commit `feat: build a page for every language and theme`.

### Task 2: Choosing and loading a theme

**Files:**
- Create: `src/themes/index.ts`, `src/stores/theme.ts`; Test: `tests/unit/theme-store.test.ts`
- Modify: `src/main.ts`, `src/stores/i18n.ts`, `src/i18n/{en,de,hr}.ts` (`theme.label`, `theme.names.<id>`, `theme.loadFailed`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `Alpine.store('theme')` with `current: ThemeId`, `options: ThemeId[]`, `choose(id: ThemeId): Promise<void>`, `show(id: ThemeId): Promise<boolean>` (loads and applies, does not save), `error: string | null`, `onChoose: ((id: ThemeId) => Promise<boolean>) | null`; storage key `secret-santa-theme`

- [ ] **Step 1:** Write failing tests: the start order is address, then saved value, then `knitted-jumper`; `choose('straw-stars')` sets `document.documentElement.dataset.theme`, saves it and replaces the address without a reload or a new history entry; changing the language keeps the theme, `?` part and `#` part of the address; a failed stylesheet keeps the old theme, saves nothing and sets `error`; two quick choices end on the last one; an open typed-name field keeps its text and the reveal countdown keeps running.
- [ ] **Step 2:** Run and expect FAIL.
- [ ] **Step 3:** Implement. The new stylesheet is added, awaited with `load`, and only then is the old one removed.
- [ ] **Step 4:** Run and expect PASS. Commit `feat: choose and load a theme`.

### Task 3: Cookies and consent

**Files:**
- Create: `src/shared/cookies.ts`, `src/stores/consent.ts`, `src/parts/cookies.html`, `CLAUDE.md` (in `apps/secret-santa`); Test: `tests/unit/{consent-store,cookie-list}.test.ts`
- Modify: `index.html`, `src/main.ts`, `src/i18n/{index,en,de,hr}.ts`, `src/full/{access-store.ts,parts/access.html}`, `src/components/Navigation.ts`

**Interfaces:**
- Produces: `COOKIES: StoredItem[]` with `{ name, kind: 'cookie' | 'local' | 'session', category: 'necessary' | 'statistics' | 'marketing', versions, purpose, duration }`; `POLICY_CHANGED: string` (date); `Alpine.store('consent')` with `isOpen`, `isDecided`, `allows(category): boolean`, `accept(categories): void`, `open(): void`, `whenAllowed(category, start: () => void): void`; the policy at `#cookies`

- [ ] **Step 1:** Write failing tests for the store: nothing decided opens the banner; accepting closes and remembers it; a changed list or a choice older than 12 months asks again; `statistics` and `marketing` are refused until chosen; `whenAllowed` starts code only after consent and at most once; withdrawing removes that category's cookies and stored values and reloads the page; categories without entries are not offered; "only necessary" is as easy to reach as "accept all".
- [ ] **Step 2:** Write a failing test for the list: every cookie name in `worker/src` and every storage key in `src` is in `COOKIES`, and the other way round; `document.cookie` appears only in the consent store; the list's fingerprint and `POLICY_CHANGED` are fixed in the test, so a change without updating the policy fails.
- [ ] **Step 3:** Write failing tests for the full version: `submitPassword`, `requestCode` and `submitCode` do nothing before a choice; the forms are disabled and say why. Signing in never depends on statistics or marketing.
- [ ] **Step 4:** Implement. The banner is also in the free version, where it says that no cookies are used and what the browser stores. A language is saved only when it is chosen. The policy opens without signing in, from the banner and from the menu, and has a button to change the choice.
- [ ] **Step 5:** Put the rule into `CLAUDE.md`: every change to cookies or browser storage updates `src/shared/cookies.ts`, the policy texts in three languages and its date.
- [ ] **Step 6:** Run everything, commit `feat: ask before using cookies`.

### Task 4: The new layout in Knitted jumper

**Files:**
- Create: `src/styles/layout.css`, `src/themes/knitted-jumper/{theme.css,header.svg,panel.svg}`; Test: `tests/unit/themes.test.ts`, `tests/unit/layout.test.ts`
- Modify: `index.html`, `src/full/parts/*.html`, `src/styles/main.css`, `tailwind.config.js`, `src/components/{Navigation,AssignmentViewer}.ts`, `src/stores/config.ts`, `package.json`

**Interfaces:**
- Consumes: `Alpine.store('theme')`.
- Produces: the tokens every theme sets: `--ground --ink --muted --surface --surface-ink --line --header --header-ink --panel --panel-ink --action --action-ink --quiet --quiet-ink --match --danger --focus --radius --font-title --font-body --title-weight --header-art --header-height`; classes `.page-header .person .person-mark .panel .btn .btn-quiet .field .match`; `Navigation.isCompact(count: number): boolean`

- [ ] **Step 1:** Write failing tests in `themes.test.ts`, run for every folder in `src/themes`: all tokens are set; each pair ground/ink, ground/muted, surface/surface-ink, header/header-ink, panel/panel-ink, action/action-ink, quiet/quiet-ink, surface/match and surface/danger reaches 4.5:1; every file named in `url()` exists; no `http` address in the CSS or the SVGs except the SVG namespace.
- [ ] **Step 2:** Write failing tests in `layout.test.ts`: `isCompact(11)` is false and `isCompact(12)` is true; the header holds the picker and language choice, and the side menu holds them too; `index.html` and the parts contain no emoji and no `christmas-` or `gray-` class; titles and names have `overflow-wrap: anywhere`.
- [ ] **Step 3:** Run and expect FAIL.
- [ ] **Step 4:** Add the fonts (`@fontsource/pixelify-sans`, `@fontsource/nunito-sans`; subsets latin and latin-ext only). Build the layout for all screens: start page, people, groups, draw, history, settings, help, list bar, access, sign-in screens, dialogs, cookie banner and cookie policy. From 768 px the header shows People, Groups, Draw and History. Everything else sits in the side menu, which slides in from the right, traps focus and closes with Escape.
- [ ] **Step 5:** Move checking a match from the dialog into the person's row, as drawn. Keep the rules in `reveal.ts` and its tests. Only one row can be open.
- [ ] **Step 6:** Run all front-end tests, `tsc` and the builds. Expect PASS. Look at every screen in a browser at 360, 768 and 1280 px, in both versions, with a 60-letter draw name and 100 people.
- [ ] **Step 7:** Commit `feat: rebuild the layout with the knitted jumper theme`. Show the owner screenshots before Task 5.

### Task 5: The other seven themes

**Files:**
- Create: `src/themes/<id>/{theme.css,header.svg,…}` for the seven other themes
- Modify: `package.json` (fonts: Barlow, Barlow Condensed, Baloo 2, Grandstander, Nunito, Lexend, Fredoka, Josefin Sans, Albert Sans)

**Interfaces:**
- Consumes: the tokens and classes of Task 4, unchanged. A theme that needs a new one is a ruling, and all themes get it.

- [ ] **Step 1:** Extend `themes.test.ts`: every id in `THEMES` has a folder, and every folder is in `THEMES`; `.is-tiles` styles exist only in `wrapping-paper` and `advent-calendar`. Run and expect FAIL.
- [ ] **Step 2:** Add the themes one at a time, in the order of the Global Constraints. SVG pictures cannot use web fonts, so postmarks and door numbers become outlines. Run `themes.test.ts` after each.
- [ ] **Step 3:** Look at the draw screen of each theme at 360 and 1280 px, tiles with 11 and 12 people, and compare it with its picture.
- [ ] **Step 4:** Run all front-end tests and builds. Check in `dist` that a page links only its own theme. Commit `feat: add seven more themes`.

### Task 6: A theme for each list

**Files:**
- Create: `worker/migrations/0004_theme.sql`; Test: `worker/test/lists.test.ts`, `tests/unit/lists-store.test.ts`
- Modify: `worker/src/lists.ts`, `src/full/{lists-store,api-storage,index}.ts`

**Interfaces:**
- Consumes: `isTheme`, `Alpine.store('theme')`.
- Produces: `PUT /api/lists/:id/theme { theme }` → 204, or 400 `invalid`; `meta.theme` in `GET /api/lists/:id`

- [ ] **Step 1:** Write failing Worker tests: a new list has `knitted-jumper`; a saved theme comes back; `disco` gives 400; another user's list gives 404; two saves in a row keep the second. Existing lists get the default from the migration: `ALTER TABLE lists ADD COLUMN theme TEXT NOT NULL DEFAULT 'knitted-jumper'`.
- [ ] **Step 2:** Write failing front-end tests: opening a list shows its theme and changes the address; choosing a theme with a list open saves it to the list, and without one only in the browser; if saving fails, the old theme returns with an error; a late answer for a closed list changes nothing.
- [ ] **Step 3:** Run both and expect FAIL. Implement. Run and expect PASS, also `d1-rest.test.ts`.
- [ ] **Step 4:** Commit `feat: give each list its own theme`.

### Task 7: The match page in every theme

**Files:**
- Modify: `match/{index.html,main.ts,page.ts,style.css}`, `match/public/_headers`, `src/shared/match-link.ts`, `worker/src/{emails,mail/match-mail}.ts`
- Create: `src/themes/<id>/reveal.css` and its SVGs; Test: `tests/unit/match-page.test.ts`, `worker/test/{emails,match-mail}.test.ts`

**Interfaces:**
- Produces: `matchUrl(pageUrl: string, match: MatchLink, theme: ThemeId): string` → `<pageUrl><language>/<theme>/?myDrawResult=…`

- [ ] **Step 1:** Write failing tests: `matchUrl('https://m.test/', match, 'gingerbread')` starts with `https://m.test/en/gingerbread/?myDrawResult=`; an email uses its list's theme; a link without language and theme, or with unknown ones, still shows the match in the default look; the match is not in the page before Reveal in any theme; the encoded value does not contain the theme.
- [ ] **Step 2:** Run and expect FAIL.
- [ ] **Step 3:** Implement. The page has the same elements in every theme: `.reveal > .back + .card + .front`. `reveal.css` places and moves them. Add `font-src 'self'` and `'self'` for images to the page's policy.
- [ ] **Step 4:** Run and expect PASS. Look at all eight at 360 px, before and after Reveal, with a 50-letter name and with reduced motion. Commit `feat: show matches in the theme of the list`.

### Task 8: Guide and visitor statistics rule

**Files:** Modify `CLOUDFLARE_SETUP.md`, `README.md`, the spec's "Look and feel"

- [ ] **Step 1:** Explain themes, addresses and how to add a theme. State that statistics may count the path, never the `myDrawResult` value.
- [ ] **Step 2:** Commit `docs: explain themes and addresses`.

### Task 9: Review and release

- [ ] **Step 1:** Run every test, both type checks and all three builds. In a browser, go through the whole flow in both versions, all eight themes in German at 360 px, and check the console.
- [ ] **Step 2:** One fresh reviewer (opus, read-only) checks the whole range with the Review Focus. Fix Critical and Important findings test-first.
- [ ] **Step 3:** Ask the owner before deploying. Back up the online database, run `npm run deploy` in log mode, and open one address of each theme on both sites. The free version is published by the owner's GitHub workflow after the merge.
