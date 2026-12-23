# Secret Santa Plan 3: Saved lists and draws

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the full version, a signed-in user keeps several named lists with people, email addresses and groups, draws matches on the server, and checks them by typing a name. No match emails yet.

**Architecture:** The existing pages and stores stay. They already save through the `DrawStorage` interface, so the full version swaps in a second implementation that calls new `/api/lists/*` routes. Rules for names, emails and groups move to `src/shared`, which both the browser and the Worker import.

**Tech Stack:** As in Plan 2. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-secret-santa-full-version-design.md`

## Global Constraints

- Paths are relative to `apps/secret-santa` unless they start with `docs/`.
- The free build has no API code and no email field. Its storage keys, base path and saved data stay valid.
- Free plan limits: 10 ms CPU and 50 D1 queries per request, 100 bound values per query. Many rows are written with `json_each(?)`.
- Every list query includes the list ID and the owner's ID. Someone else's list answers 404, the same as one that does not exist. Admins are no exception.
- No answer contains a match except the reveal call, which returns exactly one name. No log contains names, addresses or matches.
- `src/d1-rest.ts` hides database messages, so code never reads a constraint error's text. Use `ON CONFLICT DO NOTHING RETURNING` and then look up which rule was hit.
- Limits: 50 lists per user (my call), 100 people per list, 50 groups per list (my call), draw name 2 to 60 characters, list name 2 to 60 (my call), person 2 to 50, group 2 to 30, email 254.
- Drawing sends nothing. The email mode label is always visible while a list is open.
- All new screen text exists in `en`, `de` and `hr`, formal in German and Croatian.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push. Never commit the deployed name, IDs or real people's data.

## Review Focus

- A user opens another user's list, person, group or draw by its ID: 404, and nothing changes (Tasks 2 to 4).
- Two tabs add the same address, or draw at the same moment: one address is saved, and the draws get different versions (Tasks 3, 4).
- Someone is renamed, removed or regrouped after a draw: the old draw and its reveals stay as they were (Task 4).
- The session ends or the daily limit is reached while editing: the right screen appears, and signing in again returns to the same list (Task 6).
- The answer to a slow request arrives after another list was opened: it must not show or save anything in the wrong list (Task 6).

---

### Task 1: Shared rules, dates in the chosen language

**Files:** Create `src/shared/{rules,email}.ts`, `tests/unit/{email,dates}.test.ts`. Modify `src/utils/validation.ts`, `worker/src/users.ts`, `src/components/{AssignmentViewer,HistoryModal,Navigation}.ts`, `tests/unit/validation.test.ts`.

**Interfaces:**
- `src/shared/rules.ts` receives, unchanged, `normalizeName`, `sameName`, `MAX_PARTICIPANTS` and all `validate*` functions for names, limits, minimum people and group setup. It uses relative imports and no browser features. `src/utils/validation.ts` re-exports them, so existing imports keep working.
- `nameKey(name: string): string`: `normalizeName(name).toLowerCase()`, used by `sameName` and stored by the database.
- `validateListName(name: string): ValidationResult`, key `lists.nameRequired`.
- `src/shared/email.ts`: `cleanEmail(value: unknown): string | null`, moved from `worker/src/users.ts`.
- `formatRelativeTime(timestamp: number, language: string): string` and `formatTimestamp(timestamp: number, language: string): string`, using `Intl`.

- [ ] **Step 1:** Write failing tests: `formatRelativeTime` 2 hours ago gives `2 hours ago`, `vor 2 Stunden` and `prije 2 sata`; under a minute gives `now`, `jetzt`, `sada`; `cleanEmail(' Ana@Example.COM ')` is `ana@example.com`, and `a@b`, `a b@c.de` and 255 characters give null.
- [ ] **Step 2:** Move the code and pass the store's `currentLanguage` to every date. `Navigation.switchLanguage` no longer reloads the page, because the texts now update by themselves.
- [ ] **Step 3:** Run both test suites, both `tsc` checks and both builds. Expected: pass. In the browser, switch the free version through all three languages on every page. Expected: no text stays behind.
- [ ] **Step 4:** Commit `refactor: share the rules with the backend and show dates in the chosen language`.

### Task 2: Database tables and lists

**Files:** Create `worker/migrations/0002_lists.sql`, `worker/src/lists.ts`, `worker/test/{lists.test,signed-in}.ts`. Modify `worker/src/{index,http}.ts`, `worker/tsconfig.json`.

**Tables** (children use `ON DELETE CASCADE`):
- `lists(id PK, user_id → users, name, name_key, draw_name DEFAULT '', current_draw_id, history_limit DEFAULT 5, created_at, updated_at, UNIQUE(user_id, name_key))`
- `people(id PK, list_id → lists, name, name_key, email COLLATE NOCASE, created_at, UNIQUE(list_id, name_key), UNIQUE(list_id, email))`
- `groups(id PK, list_id → lists, name, name_key, created_at, UNIQUE(list_id, name_key))`
- `group_members(group_id → groups, person_id → people, PRIMARY KEY(group_id, person_id))`
- `draws(id PK, list_id → lists, name, version, language, groups_json, created_at)`
- `assignments(id PK, draw_id → draws, position, person_id, name, email, receiver_person_id, revealed_at)`: a copy, so `person_id` has no foreign key.
- `draw_versions(list_id → lists, name_key, last_version, PRIMARY KEY(list_id, name_key))`

**Interfaces:**
- `requireList(env: Env, userId: string, listId: string): Promise<ListRow | null>`
- `invalid(result: ValidationResult): Response`: 422 `{ error: 'invalid', key, params }`, where `key` is the existing translation key.
- `handleLists(request: Request, env: Env, session: Session): Promise<Response | null>`, called in `index.ts` before `handleAdmin`.
- `GET /api/lists` → `{ lists: { id, name, peopleCount, updatedAt }[] }`, newest change first. `POST /api/lists { name }` → 201 `{ id }`, also setting the draw name to the list name (my call, so the host types it once). `PUT /api/lists/:id { name }` → 204. `DELETE /api/lists/:id` → 204. A name already used gives 422 `lists.nameTaken`; the 51st list gives 422 `lists.tooMany`.
- Test helper `signInAs(email: string): Promise<{ get, post, put, del }>`, which sends the cookies and token.

- [ ] **Step 1:** Write failing tests: create, list, rename and delete; `Čaj` and `čaj` clash; two users can use the same name; another user and an admin get 404 for all calls on the list; without a session 401, without the token 403; removing a user removes their lists; deleting a list leaves no row in any child table.
- [ ] **Step 2:** Implement and run the worker tests. Expected: pass.
- [ ] **Step 3:** Commit `feat: save several lists per user`.

### Task 3: People and groups

**Files:** Create `worker/src/setup.ts`, `worker/test/setup-routes.test.ts`. Modify `worker/src/lists.ts`.

**Interfaces** (all under `/api/lists/:id`):
- `POST /people { name, email }` → 201 `{ person: { id, name, email, createdAt } }`; `PUT /people/:personId { name, email }` → 200 with the same shape; `DELETE /people/:personId` and `DELETE /people` → 204. Groups left empty are removed.
- `POST /groups { name }` → 201 `{ group: { id, name, participantIds: [], createdAt } }`; `PUT /groups/:groupId { participantIds }` → 204; `DELETE /groups/:groupId` → 204.
- `PUT /draw-name { name }` → `{ name, lastVersion }`. `PUT /history-limit { count }` (1 to 50) → 204.
- `GET /` → `{ meta: { name, lastVersion }, participants, groups, currentDrawId, historyLimit, draws: [] }`. Task 4 fills `draws`.
- New keys: `errors.emailInvalid`, `errors.emailTaken`, `errors.tooManyGroups`.

- [ ] **Step 1:** Write failing tests: the same address in different case is `errors.emailTaken`, in another list it is accepted; same name is `errors.nameTaken`; two simultaneous adds of one address save one person; the 101st person is `errors.tooManyPeople`, also when two arrive together at 99; changing an address keeps the person's groups; saving a person unchanged works; group members from another list give 400 and change nothing; a person or group ID from another list gives 404; 100 members can be saved in one call; removing the last member removes the group.
- [ ] **Step 2:** Implement. The people limit is part of the `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < 100` statement, so simultaneous calls cannot pass it. Run the worker tests. Expected: pass.
- [ ] **Step 3:** Commit `feat: save people with email addresses and groups`.

### Task 4: Draws and reveals

**Files:** Create `worker/src/draws.ts`, `worker/test/draws.test.ts`. Modify `worker/src/{lists,setup}.ts`, `src/utils/matching.ts`, `src/utils/assignment-logic.ts`, `tests/unit/matching.test.ts`.

**Interfaces:**
- `drawMatches(ids: readonly string[], groups: readonly { participantIds: string[] }[], pick?: RandomInt): Map<string, string> | null` in `matching.ts`, used by both versions. It looks up blocked pairs in a prepared `Map<string, Set<string>>` instead of searching all groups for each pair.
- `POST /draws { language: 'en' | 'de' | 'hr' }` → 201 `{ id }`. Checks the draw name, at least 2 people and the groups with the shared rules. No possible draw gives 422 `errors.noValidDraw`.
- `POST /draws/:drawId/select` → 204; `POST /draws/:drawId/restore` → 204, which puts that draw's people, addresses, groups and name back and leaves no current draw, in one batch; `POST /draws/:drawId/reveal { assignmentId, name }` → `{ receiver: string | null }`, null for a wrong name.
- `DELETE /current-draw`, `DELETE /draws`, `POST /start-fresh` → 204. `DELETE /draws` keeps the current draw. `start-fresh` clears the current draw and the draw name.
- Each entry in `draws`: `{ id, name, version, timestamp, participants: { id, name }[], groups, assignments: { id, giverId, revealed, revealedAt }[] }`, newest first.

- [ ] **Step 1:** Write failing tests: everyone gives and receives once and no pair shares a group; the text of the draw and list answers contains no `receiver`; versions run 1, 2, 3 and start again at 1 for a new name; two simultaneous draws get versions 1 and 2; versions keep counting after old draws are deleted; the limit removes the oldest draws but never the current one; a failed draw changes nothing.
- [ ] **Step 2:** Write failing tests for reveals: the typed name ignores case, spaces and accent encoding; a wrong name reveals nothing and marks nothing; an assignment from another draw gives 404; renaming or removing the person later changes neither the old draw nor its reveal; restoring brings back addresses; every call on another user's draw gives 404.
- [ ] **Step 3:** Implement. The version is raised and read inside the same batch as the draw. Assignments of each draw are put together as JSON text by the database, so 50 draws of 100 people cost the Worker little. Run both test suites. Expected: pass.
- [ ] **Step 4:** Add a test with 100 people in groups of 48, 48 and 4 that draws 200 times. Record the slowest time locally. Expected: every draw is valid, under 5 ms each.
- [ ] **Step 5:** Commit `feat: draw on the server and reveal one match at a time`.

### Task 5: Storage that can be swapped

**Files:** Create `src/full/api-storage.ts`, `tests/unit/api-storage.test.ts`. Modify `src/storage/{index,types,browser-storage}.ts`, `src/stores/{history,participants,draw,config,attempt}.ts`, `src/types/index.ts`, `src/full/client.ts`, existing storage tests.

**Interfaces:**
- `useStorage(next: DrawStorage): void` in `src/storage/index.ts`; `storage` stays the imported name. The browser version is the default.
- `Participant.email?: string`; `Assignment.receiverId?: string`, absent in the full version.
- `DrawStorage` changes: `addParticipant(input: { name: string; email?: string })`; optional `updateParticipant?(id: string, input: { name: string; email: string }): Promise<Participant>`; `replaceSetup` is replaced by `restoreSetup(drawId: string): Promise<void>`, so "use the same people again" is one change that works or fails as a whole; `setHistoryLimit(count: number): Promise<void>` replaces `trimHistory`. `AppSnapshot.historyLimit?: number`.
- `createApiStorage(listId: string, call: typeof api): DrawStorage`.
- `ApiError` gains `key?: string` and `params?: Record<string, string | number>`. The API storage turns `invalid` into a `SecretSantaError` with that key, and other codes into the matching `access.errors.*` text, so nobody is told their browser storage is full.

- [ ] **Step 1:** Write failing tests: each method makes exactly the expected call; `invalid` shows the translated text with its values; `offline` shows the offline text; a snapshot without `receiverId` shows and reveals correctly in the draw and history views; the history limit comes from the list, and "Reset to defaults" saves it too.
- [ ] **Step 2:** Write a failing browser-storage test: `restoreSetup` with a full storage leaves people, groups, name and current draw as they were.
- [ ] **Step 3:** Implement and run all front-end tests and the free build. Expected: pass, and `grep -c "/api/" dist/assets/*.js` finds 0 in every file.
- [ ] **Step 4:** Commit `feat: let the full version save through the backend`.

### Task 6: Screens

**Files:** Create `src/full/lists-store.ts`, `src/full/parts/{list-bar,person-email,person-edit}.html`, `tests/unit/lists-store.test.ts`. Modify `src/full/{index,access-store}.ts`, `src/full/access.html`, `vite.config.ts`, `index.html`, `src/components/{NameInput,ParticipantList}.ts`, `src/i18n/{en,de,hr}.ts`.

**Interfaces:**
- `index.html` has markers such as `<!-- full:person-email -->`. The full build puts the matching file there; the free build removes the marker. A marker without a file stops the build.
- `lists` store: `lists`, `open: { id, name } | null`, `load()`, `create(name)`, `openList(id)`, `closeList()`, `rename(name)`, `remove(id)`.

**What the user sees**

```
After signing in                      Inside a list
┌──────────────────────────────┐     ┌──────────────────────────────┐
│ 🎅 Secret Santa      🇬🇧 🇭🇷 🇩🇪 │     │ ← All lists                  │
│ you@…    Emails only logged  │     │ Office 2026  Emails only log │
│                              │     ├──────────────────────────────┤
│ Your lists                   │     │ Name       Email     [Add]   │
│  Office 2026     12 people › │     │ Ana        ana@…     ✎  ✕    │
│  Family           6 people › │     │ Ivan       ivan@…    ✎  ✕    │
│ [Name of new list] [Create]  │     │                              │
│                              │     │          [Next: groups →]    │
│ ▸ Access and emails (admin)  │     └──────────────────────────────┘
│ [Sign out]                   │
└──────────────────────────────┘
```

- Opening a list goes to its people. The rest is the known flow: people, groups, draw, type a name to reveal.
- Name and email are both required. ✎ edits them in place, with Save and Cancel.
- Deleting a list asks first and names the list and its number of people.
- The admin part is folded away by default.
- The open list's ID, and nothing else, is kept in `sessionStorage`, so a reload returns to it. Signing out clears it.
- In the full version, `errors.saveFailed` and how-to tip 3 no longer mention browser storage.

- [ ] **Step 1:** Write failing tests: opening list B while list A is still loading shows only B, and a late answer from A changes nothing; losing the session hides the list, and signing in again as the same user returns to it, as another user shows that user's lists; the daily limit shows the existing screen; a list deleted in another tab returns to "Your lists" with a message; signing out empties people, groups and draws from memory.
- [ ] **Step 2:** Write failing tests for both builds' page: the free page has no marker, `type="email"` or `$store.lists`; the full page has all parts once.
- [ ] **Step 3:** Implement. Run all tests, `tsc` and both builds in parallel. Expected: pass.
- [ ] **Step 4:** Check in the browser with a local database: two lists, 4 people, 2 groups, draw, wrong name, right name, countdown, redraw to version 2, history, use the same people again, edit an address, delete a list, reload, sign out. Repeat at 375 px and in all three languages. Then run the free version once with data saved before this plan. Expected: no console errors, no sideways scrolling, no untranslated text.
- [ ] **Step 5:** Commit `feat: add lists, people and draws to the full version`.

### Task 7: Review and go live

**Files:** Modify `CLOUDFLARE_SETUP.md`, `README.md` if anything changed for the user.

- [ ] **Step 1:** Independent review of the whole range by a fresh reviewer, with the Review Focus above. Fix Critical and Important findings with a failing test first.
- [ ] **Step 2:** Back up the online database to an ignored `.sql` file, then `npm run deploy`, which also adds the new tables. Expected: the owner is still signed in and the live app shows "Your lists".
- [ ] **Step 3:** The owner makes a list with 3 made-up people and draws, while `wrangler tail` records CPU time only. Expected: every route under 10 ms.
- [ ] **Step 4:** Measure the 100-person draw in a temporary Worker with made-up names, no database and no secrets, then delete that Worker. Expected: under 10 ms CPU. If not, lower the people limit or simplify the search before anyone relies on it, and tell the owner.
- [ ] **Step 5:** Check that the repo contains neither the deployed name nor the database ID. Commit any guide changes.

## Not in this plan

Sending emails, correcting the address on an existing draw, warnings about already emailed matches, the match page and more providers (Plan 4). The redesign (Plan 5).
