# Secret Santa Plan 1: Gmail test and free version

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove a free Worker can send through Gmail, and ship a free version with named, versioned draws, reliable saving, safe reveals and a draw method that always finds a valid result.

**Architecture:** Pure logic goes in small modules under `src/utils`. Alpine stores stop touching browser storage and call one async `DrawStorage` interface, implemented here for the browser and in Plan 3 for the API.

**Tech Stack:** TypeScript 5, Alpine.js 3, Vite 5, Vitest with happy-dom, i18next. Wrangler for Task 1 only.

**Spec:** `docs/superpowers/specs/2026-12-23-secret-santa-full-version-design.md`

## All plans

Each plan leaves working software. Later plans are written when the one before is finished, because the Gmail result and the storage interface shape them.

1. **This plan:** Gmail test and free version (design stages 1 and 2).
2. **Backend and access:** Worker, D1, `VITE_TARGET`, shared password, sign-in, CSRF, admin users, private address, rescue mode, start of `CLOUDFLARE_SETUP.md` (stage 3).
3. **Full version lists and draws:** API storage, named lists, unique emails, server draws and reveals (stage 4).
4. **Send emails:** log and live, providers, fallback, delivery states, match page, finished setup guide (stage 5).
5. **Redesign:** direction chosen by the owner, then built (stage 6).

## Global Constraints

- Paths below are relative to `apps/secret-santa` unless they start with `docs/`.
- The free version has no email field and makes no API calls. Its base path stays `/javascript-app-collection/secret-santa/`.
- Existing browser storage keys keep their names and old data must still load.
- Draw name: required, trimmed, 2 to 60 characters. First version is 1; each redraw of the same name adds 1.
- Reveal: no time limit for typing; 5-second auto-close starts only when the match is visible.
- All new screen text exists in `en`, `de` and `hr`.
- Never commit secrets, the sender address or real participants' data.
- Lint already fails with 184 errors. Do not reformat untouched files. Files created here must pass `npx eslint <file>`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push.

## Review Focus

- Old browser data with no draw name or version: everything still loads, and only a name is asked for (Task 5).
- `Ž` typed as one character or as `Z` plus an accent: treated as the same name when adding and revealing (Task 3).
- Browser storage full: an error is shown and the screen does not claim the change was saved (Task 6).
- A person removed after a draw: the existing draw still shows their name (Task 5).
- Groups that allow no valid draw: a clear error appears and the previous draw and version stay as they were (Task 6).

---

### Task 1: Gmail test on a deployed Worker (throwaway)

**Files:** Create in the session scratchpad only: `gmail-spike/wrangler.jsonc`, `gmail-spike/src/index.ts`. Nothing is committed.

**Interfaces:** Produces a written result: works or not, port, CPU time for 1 and 5 messages, any Gmail error text. Plan 4 uses it.

**Needs the owner:** a Gmail app password, and `npx wrangler login` in the browser for the personal Cloudflare account. Wrangler is Cloudflare's command-line tool and is downloaded by npm.

- [ ] **Step 1:** Confirm `npx wrangler whoami` shows the personal account before deploying.
- [ ] **Step 2:** Write a Worker with one route, `POST /send?count=1..5`. It returns 404 unless header `X-Spike-Token` equals secret `SPIKE_TOKEN`. It sends only to secret `GMAIL_USER`, using `connect({ hostname: 'smtp.gmail.com', port: 465 }, { secureTransport: 'on' })` from `cloudflare:sockets`, then `EHLO`, `AUTH PLAIN`, `MAIL FROM`, `RCPT TO`, `DATA`, `QUIT`. All messages in a request share one connection. It returns SMTP reply codes, never credentials.
- [ ] **Step 3:** The owner enters `GMAIL_USER` and `GMAIL_APP_PASSWORD` with `npx wrangler secret put`. A random `SPIKE_TOKEN` is generated and set the same way.
- [ ] **Step 4:** Deploy, start `npx wrangler tail --format json`, call with `count=1`, then `count=5` three times.
  Pass: every message gets reply `250`, all 16 arrive in the inbox, no request exceeds the CPU limit. Record `cpuTime`.
- [ ] **Step 5:** If port 465 fails, repeat on 587 with `secureTransport: 'starttls'`. If both fail, record it: Brevo becomes first in Plan 4, and the owner is told.
- [ ] **Step 6:** Add the result to the design under "Providers, in order", then commit only that file: `docs: record Gmail sending test`.
- [ ] **Step 7:** Ask the owner before deleting the test Worker with `npx wrangler delete`.

### Task 2: Reveal timer

**Files:** Create `src/utils/reveal-timer.ts`, `tests/unit/reveal-timer.test.ts`, `tests/unit/reveal-modals.test.ts`. Modify `src/components/AssignmentViewer.ts`, `src/components/HistoryModal.ts`.

**Interfaces:** Produces
```ts
export const REVEAL_SECONDS = 5;
export interface RevealTimer { start(): void; stop(): void }
export function createRevealTimer(onTick: (secondsLeft: number) => void, onDone: () => void): RevealTimer;
```

- [ ] **Step 1: Write failing timer tests** with `vi.useFakeTimers()`:
```ts
it('ticks 4,3,2,1 then finishes once after 5 seconds', () => {
  timer.start(); vi.advanceTimersByTime(4999); expect(done).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1); expect(done).toHaveBeenCalledTimes(1);
  expect(tick.mock.calls.flat()).toEqual([4, 3, 2, 1]);
});
it('starts only one countdown when started twice', () => {
  timer.start(); timer.start(); vi.advanceTimersByTime(1000);
  expect(tick).toHaveBeenCalledTimes(1);
});
it('does nothing after stop', () => {
  timer.start(); timer.stop(); vi.advanceTimersByTime(10000);
  expect(tick).not.toHaveBeenCalled(); expect(done).not.toHaveBeenCalled();
});
```
- [ ] **Step 2: Write failing tests for both modals** (`describe.each` over the two components, with a fake `window.Alpine.store` and `$nextTick`):
```ts
it('stays open while the name is being typed', () => {
  open(first); vi.advanceTimersByTime(60000); expect(modal().isOpen).toBe(true);
});
it('gives a second match its full 5 seconds after the first was closed early', () => {
  open(first); reveal(); vi.advanceTimersByTime(2000); component.closeVerificationModal();
  open(second); vi.advanceTimersByTime(10000); expect(modal().isOpen).toBe(true);
  reveal(); vi.advanceTimersByTime(4999); expect(modal().isRevealing).toBe(true);
  vi.advanceTimersByTime(1); expect(modal().isOpen).toBe(false);
});
it('runs one countdown when confirmed twice', () => {
  open(first); reveal(); reveal(); vi.advanceTimersByTime(1000);
  expect(modal().revealCountdown).toBe(4);
});
```
- [ ] **Step 3:** Run `npx vitest run tests/unit/reveal-timer.test.ts tests/unit/reveal-modals.test.ts`. Expected: FAIL.
- [ ] **Step 4:** Implement the timer. In both components, create it in `init()`, return early from `verifyAndReveal()` when `isRevealing`, and stop it in `closeVerificationModal()`. `HistoryModal.close()`, `selectList()` and `deselectList()` and a page change (`onPageChange`) also call `closeVerificationModal()`. Remove both direct `setInterval` calls.
- [ ] **Step 5:** Run the same command, then `npx vitest run`. Expected: PASS.
- [ ] **Step 6:** Commit `fix: stop leftover reveal timers closing the next match`.

### Task 3: Names and draw names

**Files:** Modify `src/utils/validation.ts`, `tests/unit/validation.test.ts`.

**Interfaces:** Produces
```ts
export function normalizeName(value: string): string; // trim + NFC
export function sameName(a: string, b: string): boolean; // normalizeName + toLowerCase
export function validateDrawName(name: string): ValidationResult;
```

- [ ] **Step 1: Write failing tests:**
```ts
it.each(['Željko', 'Đurđa', 'Jürgen', 'Zoë', 'Z\u030Celjko', "O'Brien", 'Ana-Marija 2'])('accepts %s', (n) =>
  expect(validateParticipantName(n, []).isValid).toBe(true));
it.each(['<b>Ana</b>', 'ana@x.hr', 'Ana\nBcc'])('rejects %s', (n) =>
  expect(validateParticipantName(n, []).isValid).toBe(false));
it('treats composed and decomposed letters as the same', () =>
  expect(sameName('Željko', 'z\u030Celjko ')).toBe(true));
it.each([['A', false], [' ', false], ['AB', true], ['x'.repeat(60), true], ['x'.repeat(61), false], ['Ana\nBcc', false]])(
  'draw name %j -> %s', (n, ok) => expect(validateDrawName(n).isValid).toBe(ok));
```
- [ ] **Step 2:** Run `npx vitest run tests/unit/validation.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Participant pattern: `/^[\p{L}\p{M}0-9 \-']+$/u`. Draw names allow any character except control characters (`/\p{Cc}/u`). `createParticipant` stores `normalizeName(name)`. Duplicate checks, `validateVerificationName`, `participants.exists()` and both `verifyAndReveal()` methods use `sameName`.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: accept accented names and validate draw names`.

### Task 4: Draw method

**Files:** Create `src/utils/random.ts`, `src/utils/matching.ts`, `tests/unit/matching.test.ts`. Modify `src/utils/assignment-logic.ts`, `src/types/index.ts`, `tests/unit/assignment-logic.test.ts`.

**Interfaces:** Produces
```ts
export type RandomInt = (maxExclusive: number) => number;
export const randomInt: RandomInt; // crypto.getRandomValues, rejection sampling
export function shuffle<T>(items: readonly T[], pick?: RandomInt): T[];
export function findMatching(ids: readonly string[], isAllowed: (giverId: string, receiverId: string) => boolean, pick?: RandomInt): Map<string, string> | null;
```
`generateAssignments(participants, groups)` keeps its result type. `maxAttempts` and the third parameter are removed. No DOM use, so the Worker can import these files.

- [ ] **Step 1: Write failing tests:**
```ts
it('finds the only valid draw every time', () => {
  // a->b, b->c, c->d, d->a are the only allowed pairs
  for (let i = 0; i < 200; i++) expect([...findMatching(ids, onlyCycle)!.entries()].sort()).toEqual([['a','b'],['b','c'],['c','d'],['d','a']]);
});
it('returns null when no valid draw exists', () => {
  // 5 people, 3 in one group: only 2 receivers are left for those 3
  expect(findMatching(five, notInSameGroup)).toBeNull();
});
it('handles two groups of 50, where everyone must draw from the other group', () => {
  const result = findMatching(hundred, otherHalf)!;
  expect(new Set(result.values()).size).toBe(100);
  for (const [g, r] of result) expect(otherHalf(g, r)).toBe(true);
});
it('gives different results across draws', () => { /* 50 draws of 6 people give more than 5 distinct results */ });
```
In `assignment-logic.test.ts`: 5 people with a group of 3 returns `success: false` and error `No valid draw is possible with these groups. Remove someone from a group and try again.`
- [ ] **Step 2:** Run `npx vitest run tests/unit/matching.test.ts tests/unit/assignment-logic.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `findMatching` with augmenting paths: shuffle the givers and each giver's allowed receivers; for each giver, search depth-first with a visited set, moving an already matched giver when needed; return null if any giver cannot be placed. `generateAssignments` calls it, then `validateAssignments`.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit `fix: always find a valid draw when one exists`.

### Task 5: Storage interface and browser storage

**Files:** Create `src/storage/types.ts`, `src/storage/browser-storage.ts`, `src/storage/index.ts`, `tests/unit/browser-storage.test.ts`. Modify `src/types/index.ts` (`GeneratedList` gains `name?: string; version?: number`; `StorageKeys` gains `DRAW_META = 'secret-santa-draw-meta'`).

**Interfaces:** Consumes `generateAssignments`, `sameName`. Produces
```ts
export interface DrawMeta { name: string; lastVersion: number }
export interface AppSnapshot { meta: DrawMeta; participants: Participant[]; groups: Group[]; currentList: GeneratedList | null; history: GeneratedList[] }
export interface DrawStorage {
  load(): Promise<AppSnapshot>;
  setDrawName(name: string): Promise<DrawMeta>;
  addParticipant(input: { name: string }): Promise<Participant>;
  removeParticipant(id: string): Promise<void>; // also leaves groups; empty groups are removed
  clearParticipants(): Promise<void>;           // also clears groups
  createGroup(name: string): Promise<Group>;
  setGroupMembers(id: string, participantIds: string[]): Promise<void>;
  removeGroup(id: string): Promise<void>;
  replaceSetup(participants: Participant[], groups: Group[]): Promise<void>;
  createDraw(): Promise<GeneratedList>;         // throws SecretSantaError, changing nothing
  selectDraw(id: string): Promise<GeneratedList>;
  reveal(drawId: string, assignmentId: string, typedName: string): Promise<string | null>; // receiver name, or null if the name is wrong
  clearCurrentDraw(): Promise<void>;
  clearHistory(): Promise<void>;
  startFresh(): Promise<void>;                  // clears current draw and name; keeps people, groups, history
}
export function createBrowserStorage(): DrawStorage;
export const storage: DrawStorage; // src/storage/index.ts
```
`setDrawName`: `lastVersion` is the highest version with the same name in the current draw, history and saved meta, otherwise 0.

- [ ] **Step 1: Write failing tests:**
```ts
it('loads data saved before names and versions existed', async () => {
  // seed the five old keys with 3 people, 1 group, a current list and history
  const s = await storage.load();
  expect(s.participants).toHaveLength(3); expect(s.currentList!.id).toBe('old');
  expect(s.meta).toEqual({ name: '', lastVersion: 0 });
});
it('numbers redraws and restarts for a new name', async () => {
  await storage.setDrawName('Office 2026');
  expect((await storage.createDraw()).version).toBe(1);
  expect((await storage.createDraw()).version).toBe(2);
  await storage.setDrawName('Family 2026'); expect((await storage.createDraw()).version).toBe(1);
  await storage.setDrawName('office 2026'); expect((await storage.createDraw()).version).toBe(3);
});
it('keeps names in a draw after a person is removed', async () => { /* removed person is still in currentList.participants after load() */ });
it('start fresh keeps people, groups and history', async () => { /* currentList null, meta.name '', others unchanged */ });
it('reveals only for the right name', async () => {
  expect(await storage.reveal(draw.id, a.id, 'Wrong')).toBeNull();
  expect(await storage.reveal(draw.id, a.id, ' ana ')).toBe(receiverOfAna);
});
it('refuses to draw without a name', async () => { await expect(storage.createDraw()).rejects.toThrow(); });
```
- [ ] **Step 2:** Run `npx vitest run tests/unit/browser-storage.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement on top of the existing functions in `src/utils/local-storage.ts`. A correct reveal marks the assignment revealed in the current draw and history.
- [ ] **Step 4:** Run `npx vitest run`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: add draw storage interface with names and versions`.

### Task 6: Stores use the interface, and Start fresh keeps people

**Files:** Create `src/stores/draw.ts`, `tests/unit/stores.test.ts`. Modify `src/stores/participants.ts`, `src/stores/groups.ts`, `src/stores/history.ts`, `src/main.ts`, `src/components/HomePage.ts`, `NameInput.ts`, `ParticipantList.ts`, `GroupManager.ts`, `AssignmentGenerator.ts`, `AssignmentViewer.ts`, `HistoryModal.ts`.

**Interfaces:** Consumes `storage`, `DrawMeta`. Produces store `draw`: `{ name: string; lastVersion: number; error: string | null; apply(meta: DrawMeta): void; setName(name: string): Promise<boolean> }`, and `loadAll(): Promise<void>` in `src/stores/draw.ts`, which fills every store from one `storage.load()`. Store methods that change data keep their names and return promises. `history.generate(): Promise<boolean>`, `history.reveal(listId, assignmentId, typedName): Promise<string | null>`, `history.startFresh(): Promise<void>`.

Cause being fixed: Start fresh deletes saved people and groups. (Correction: an earlier version of this plan said saved people were not loaded at startup. Alpine runs each store's `init()` on registration, so they are.)

- [ ] **Step 1: Write failing tests:**
```ts
it('adding a person after a finished draw keeps the saved people', async () => {
  // seed 3 people and a current list, then loadAll()
  await participants.add('Marta');
  expect((await storage.load()).participants).toHaveLength(4);
});
it('shows an error and does not add the person when saving fails', async () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  expect(await participants.add('Marta')).toBe(false);
  expect(participants.error).toBeTruthy(); expect(participants.count()).toBe(3);
});
it('keeps the previous draw and version when no valid draw exists', async () => {
  // draw once, then group 3 of 5 people
  expect(await history.generate()).toBe(false);
  expect(history.error).toBe('No valid draw is possible with these groups. Remove someone from a group and try again.');
  expect(history.currentList!.version).toBe(1); expect(draw.lastVersion).toBe(1);
});
it('ignores a second generate while one is running', async () => { /* two calls without await create one draw */ });
```
- [ ] **Step 2:** Run `npx vitest run tests/unit/stores.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Stores change in-memory data only after storage succeeds. `main.ts` awaits `loadAll()` before `Alpine.start()`. The home page shows Continue and Start fresh whenever saved people, groups or a draw exist. Components await store calls and get the receiver's name from `history.reveal`, not from the draw.
- [ ] **Step 4:** Run `npx vitest run && npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5:** Commit `feat: keep people and groups when starting a new draw`.

### Task 7: Draw name and version on screen

**Files:** Create `src/components/DrawNameInput.ts`, `tests/unit/i18n-keys.test.ts`. Modify `index.html`, `src/main.ts`, `src/i18n/en.ts`, `de.ts`, `hr.ts`, `README.md`.

**Interfaces:** Consumes store `draw`, `validateDrawName`.

| Key | en | de | hr |
|---|---|---|---|
| `draw.nameLabel` | Name this draw | Name der Auslosung | Naziv izvlačenja |
| `draw.namePlaceholder` | Office Christmas 2026 | Büro-Weihnachten 2026 | Božić u uredu 2026. |
| `draw.nameRequired` | Name the draw first (2 to 60 characters). | Gib der Auslosung zuerst einen Namen (2 bis 60 Zeichen). | Najprije upiši naziv izvlačenja (2 do 60 znakova). |
| `draw.version` | Version {version} | Version {version} | Verzija {version} |
| `home.restore.title` | Your people and groups are saved | Personen und Gruppen sind gespeichert | Sudionici i grupe su spremljeni |
| `home.restore.description` | Continue where you left off, or start a new draw with the same people and groups. | Mach weiter oder starte eine neue Auslosung mit denselben Personen und Gruppen. | Nastavi gdje si stao/la ili započni novo izvlačenje s istim sudionicima i grupama. |
| `home.restore.restoreButton` | Continue | Weiter | Nastavi |
| `home.restore.startFreshButton` | Start a new draw | Neue Auslosung | Novo izvlačenje |

- [ ] **Step 1: Write a failing test** that flattens the three language files, expects identical key sets, and expects every key in the table to exist. If key sets already differ, add the missing translations in this task.
- [ ] **Step 2:** Run `npx vitest run tests/unit/i18n-keys.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. The name field sits above the people form on the participants page, has a visible label, and saves on Enter, on leaving the field and on Next. Next and Draw stay disabled without a valid name and show `draw.nameRequired`. Name and version appear on the draw page heading and every history entry; old entries without a name show their date only. Update the README's feature list.
- [ ] **Step 4:** Run `npx vitest run & npx tsc --noEmit & npx vite build & wait`. Expected: all pass.
- [ ] **Step 5: Check in a real browser** with `npm run dev`:
  1. Name a draw, add Ana, Željko, Marta and Ivan, group two of them, draw, redraw. The page shows version 2.
  2. Open a match, wait 10 seconds, type the name. The match shows for 5 seconds, then closes.
  3. Reveal, close early, open another. It stays open until its own 5 seconds end. Repeat in history.
  4. Reload. Continue keeps everything; Start a new draw keeps people and groups.
  5. Repeat step 1 in German and Croatian at 375 px width. No text is cut off and the console has no errors.
- [ ] **Step 6:** Commit `feat: name draws and show their version`.
