# Secret Santa Plan 2: Backend and access

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A deployed, locked-down full version where verified users sign in with an emailed code and an admin manages users, and which the owner can reach even when the daily limit is used up.

**Architecture:** A Cloudflare Worker answers only `/api/*`, backed by D1. The front end is static files built from the same source with `VITE_TARGET=full`. The deployed name and database ID live in an ignored local file because the repo is public.

**Tech Stack:** TypeScript, Cloudflare Workers, D1, Wrangler 4, Vitest with `@cloudflare/vitest-plugin`. No router or SMTP library: there are only 9 routes, and the SMTP exchange is already proven.

**Spec:** `docs/superpowers/specs/2026-12-23-secret-santa-full-version-design.md`

## Global Constraints

- Paths are relative to `apps/secret-santa` unless they start with `docs/`.
- The Worker is its own npm package in `worker/`, on Node 22.19 or later (`worker/.nvmrc` = `22`). The front end stays on Node 20 and its tools are unchanged.
- The free build has no API code. Its base path stays `/javascript-app-collection/secret-santa/`.
- Never commit secrets, the sender address, the deployed Worker name, the database ID or real participants' data.
- The owner types secrets into Wrangler's prompt. They are never pasted in chat or passed as command arguments.
- Free plan limits: 10 ms CPU and 50 D1 queries per request.
- Codes: 6 digits, 10 minutes, single use, 5 attempts. Limits: 3 per email per 15 minutes, 10 requests per IP per hour, 50 sent per day.
- Session: 7 days. Password cookie: 30 days. Cookies are `__Host-`, HttpOnly, Secure, SameSite=Strict; on local plain HTTP they drop the prefix and Secure.
- Only hashes of codes and session tokens are stored. Logs never contain codes, addresses or tokens, except the code printed by local development.
- All new screen text exists in `en`, `de` and `hr`, formal in German and Croatian.
- Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Do not push. Ask the owner before the first deploy and before deleting anything in Cloudflare.

## Review Focus

- A secret is missing on the deployed Worker: every call is refused with a clear "not configured" answer, never let through (Task 2).
- Two browsers use the same code at the same moment: only one signs in (Task 4).
- A user is removed while signed in: their next call is refused (Task 5).
- The daily limit is reached: Cloudflare answers with its own page instead of JSON, and the screen still explains what happened (Task 6).
- The admin tries to remove themselves or the last admin: refused, so nobody is locked out (Task 5).

---

### Task 1: Worker package, database and test setup

**Files:** Create `worker/{package.json,.nvmrc,tsconfig.json,vitest.config.ts,wrangler.jsonc,.dev.vars.example}`, `worker/migrations/0001_access.sql`, `worker/src/{index,env,http}.ts`, `worker/test/{setup,status}.test.ts` as needed. Modify `.gitignore`.

**Interfaces:**
- `Env`: `DB: D1Database`, `PASSWORD_LIMITER: RateLimit`, `ENVIRONMENT: 'local' | 'deployed'`, and secrets `SHARED_PASSWORD`, `APP_SECRET`, `ADMIN_EMAIL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`.
- `json(data: unknown, status?: number, headers?: HeadersInit): Response`; `fail(status: number, code: string): Response` returning `{ "error": code }`. Every API answer has `Cache-Control: no-store`.
- Tables: `users(id, email UNIQUE COLLATE NOCASE, is_admin, created_at)`, `login_codes(id, user_id, code_hash, expires_at, attempts, used_at, created_at)`, `sessions(token_hash PRIMARY KEY, user_id, csrf_token, expires_at)`, `rate_limits(key, window_start, count, PRIMARY KEY(key, window_start))`, `settings(key PRIMARY KEY, value)`. Children of `users` use `ON DELETE CASCADE`. `settings` starts with `email_mode = log`.

- [ ] **Step 1:** Create the package with `wrangler`, `vitest`, `@cloudflare/vitest-plugin`, `typescript` as dev dependencies. Committed `wrangler.jsonc` is for local use and tests: name `secret-santa-local`, `assets.directory` `../dist-full`, `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*"]`, `preview_urls: false`, observability off, `PASSWORD_LIMITER` 10 per 60 seconds, `ENVIRONMENT: "local"`.
- [ ] **Step 2:** Ignore `dist-full`, `worker/.dev.vars`, `worker/deploy.local.json`, `worker/wrangler.deploy.jsonc`, `worker/.wrangler`, `*.export.sql`.
- [ ] **Step 3:** Write failing tests: migrations apply to an empty database; `GET /api/unknown` is 401 without the password cookie; answers carry `Cache-Control: no-store`.
- [ ] **Step 4:** Implement, run `npm --prefix worker test -- --run` and `npx tsc --noEmit -p worker`. Expected: pass.
- [ ] **Step 5:** Commit `feat: add worker package with database and tests`.

### Task 2: Shared password

**Files:** Create `worker/src/{crypto,cookies,gate}.ts`, `worker/test/gate.test.ts`. Modify `worker/src/index.ts`.

**Interfaces:**
- `safeEqual(a: string, b: string): Promise<boolean>` (compares SHA-256 digests in constant time), `hmac(secret: string, text: string): Promise<string>`, `randomToken(): string` (32 random bytes, base64url).
- `requireGate(request: Request, env: Env): Promise<Response | null>`: null means allowed.
- `GET /api/status` → `{ gate: boolean, user: null | { email, isAdmin }, csrf: string | null, emailMode: 'log' | 'live' | null }`. Without the gate everything except `gate` is null.
- `POST /api/gate` `{ password }` → 204 with cookie, 401 `wrong_password`, 429 `too_many_attempts`.
- Cookie value: `<expiry>.<hmac(APP_SECRET, "gate:" + expiry + ":" + SHARED_PASSWORD)>`, so changing the password ends every cookie.

- [ ] **Step 1:** Write failing tests: right and wrong password; changed, expired and tampered cookies refused; the limiter refusing returns 429 before the password is compared; an empty or missing `SHARED_PASSWORD` or `APP_SECRET` gives 500 `not_configured` on every route; a wrong password makes no D1 query; cookie flags for `https` and local `http`; a POST with a missing or foreign `Origin` is 403 `bad_origin`; a non-JSON or over 10 KB body is 400.
- [ ] **Step 2:** Implement. The `Origin` check runs for every call that is not GET, before everything else.
- [ ] **Step 3:** Tests pass. Commit `feat: protect the api with a shared password`.

### Task 3: Sending one email through Gmail

**Files:** Create `worker/src/mail/{message,gmail}.ts`, `worker/test/mail.test.ts`.

**Interfaces:**
- `interface Mail { to: string; subject: string; text: string; html: string }`
- `buildMessage(mail: Mail, from: { name: string; address: string }, id: string, now: Date): string`
- `sendWithGmail(env: Env, mails: Mail[]): Promise<MailResult[]>`, `type MailResult = { status: 'sent' } | { status: 'rejected' | 'quota' | 'unavailable' | 'unknown'; reason: string }`. `unknown` means the connection was lost after the message was handed over.
- The SMTP exchange follows the tested one: port 465, `EHLO`, `AUTH PLAIN`, one connection for all mails, multi-line replies, 25-second limit.

- [ ] **Step 1:** Write failing tests with a scripted fake socket: one and two mails; line breaks in `to` and `subject` cannot add headers; `Željko` survives in subject and both bodies; a multi-line `250-` reply split across packets; `535` is `unavailable`; `550` on `RCPT` is `rejected` and the next mail still goes out; Gmail's daily limit reply `550 5.4.5` is `quota`; closing after the final dot is `unknown`; no reason text contains the password or an address.
- [ ] **Step 2:** Implement. Both bodies are base64, wrapped at 76 characters, in `multipart/alternative`.
- [ ] **Step 3:** Tests pass. Commit `feat: send email through gmail`.

### Task 4: Sign-in with an emailed code

**Files:** Create `worker/src/{limits,login,sessions}.ts`, `worker/src/mail/login-code.ts`, `worker/test/login.test.ts`. Modify `worker/src/index.ts`.

**Interfaces:**
- `takeLimit(db: D1Database, key: string, max: number, windowSeconds: number, now: number): Promise<boolean>`: one atomic upsert, true if allowed.
- `POST /api/login/code` `{ email, language }` → always 204 after the password and IP checks, for known and unknown addresses. The mail is sent with `ctx.waitUntil`, so timing does not reveal who is a user.
- `POST /api/login` `{ email, code }` → 200 `{ user, csrf }` with cookie, or 401 `wrong_code` for every failure.
- `POST /api/logout` → 204, deletes the session.
- `requireUser(request, env): Promise<{ user: User; csrf: string } | Response>`: 401 `signed_out`; for calls that change data, also 403 `bad_csrf` unless `X-CSRF-Token` matches.

- [ ] **Step 1:** Write failing tests for each code and limit value in Global Constraints, plus: codes compare by HMAC; a new code cancels the older one; two simultaneous uses give one session; the sixth attempt fails even with the right code; the daily count rises only when a mail is really sent; the `ADMIN_EMAIL` user is created as admin on first request; email ignores case and outer spaces; expired session refused; locally the code is printed and no provider is contacted; deployed it is never printed.
- [ ] **Step 2:** Implement. Attempts and single use are enforced by conditional `UPDATE ... RETURNING`, not by reading first. Old codes, sessions and limit rows are removed during sign-in.
- [ ] **Step 3:** Tests pass. Commit `feat: sign in with an emailed code`.

### Task 5: Users and email mode

**Files:** Create `worker/src/admin.ts`, `worker/test/admin.test.ts`. Modify `worker/src/index.ts`.

**Interfaces:** `GET /api/users` → `{ users: { id, email, isAdmin }[] }`; `POST /api/users` `{ email }` → 201, or 409 `already_added`; `DELETE /api/users/:id` → 204, or 409 `cannot_remove`; `PUT /api/settings/email-mode` `{ mode: 'log' | 'live' }` → 204. All need an admin, otherwise 403 `admin_only`.

- [ ] **Step 1:** Write failing tests: an ordinary user gets 403 on all four; an invalid address is 400; removing a user ends their session at once; the admin cannot remove themselves or the `ADMIN_EMAIL` user; any other mode value is 400; every changing call without the CSRF token is 403.
- [ ] **Step 2:** Implement, tests pass, commit `feat: let the admin manage users and email mode`.

### Task 6: Full build with sign-in and admin screens

**Files:** Create `src/api/client.ts`, `src/full/{access-store,AccessScreens,AdminPage}.ts`, `src/full/access.html`, `tests/unit/api-client.test.ts`, `tests/unit/access-store.test.ts`. Modify `vite.config.ts`, `package.json`, `src/main.ts`, `src/i18n/{en,de,hr}.ts`, `index.html`.

**Interfaces:**
- `VITE_TARGET=free|full`, default `free`. Full: base `/`, output `dist-full`. Scripts `build:full` and `dev:full` (proxies `/api` to `http://127.0.0.1:8787`).
- `api<T>(method: string, path: string, body?: unknown): Promise<T>` throws `ApiError { code: string; status: number }`. An answer that is not JSON, or status 429 without a code, becomes `daily_limit`; no connection becomes `offline`.
- Store `access`: `step: 'loading' | 'password' | 'email' | 'code' | 'ready' | 'unavailable'`, `submitPassword()`, `requestCode()`, `submitCode()`, `signOut()`.
- Until Plan 3, the full version shows only these screens and the admin page once signed in, with a note that lists come next.

- [ ] **Step 1:** Write failing tests: each step change; a signed-out answer returns to the email step; Cloudflare's HTML error page gives the unavailable screen with the next midnight UTC in the viewer's own time; the CSRF token is sent on changing calls and never saved in browser storage.
- [ ] **Step 2:** Implement. The code field uses `autocomplete="one-time-code"` and `inputmode="numeric"`. The email mode label is visible on every signed-in screen.
- [ ] **Step 3:** Run both builds. Expected: `grep -r "/api/" dist --include='*.js'` finds nothing, and all existing tests pass.
- [ ] **Step 4:** Browser check at 375 px and desktop, in three languages, against local Wrangler: password, code from the terminal, add and remove a user, change the mode, sign out. No console errors.
- [ ] **Step 5:** Commit `feat: add sign-in and admin screens for the full version`.

### Task 7: Private deployment and setup guide

**Files:** Create `worker/scripts/config.mjs`, `worker/test/config.test.ts`, `CLOUDFLARE_SETUP.md`. Modify `worker/package.json`, `README.md`.

**Interfaces:**
- `worker/deploy.local.json` (ignored): `{ "name": "secret-santa-<10 random characters>", "databaseId": "..." }`.
- `config.mjs` merges it with `wrangler.jsonc` into ignored `wrangler.deploy.jsonc` with `ENVIRONMENT: "deployed"`. Scripts: `setup`, `deploy` (full build, remote migrations, deploy), `move-address`.
- `move-address` picks a new name, deploys, asks for the secrets again, and prints the command that deletes the old address without running it.

- [ ] **Step 1:** Failing test for `config.mjs`: merged values are right, and it stops with a clear message if the local file is missing. Implement.
- [ ] **Step 2:** Write the guide: account, sign-in to Wrangler, database, app password, each secret, first deploy, first sign-in, adding users, local setup, new address, leaked secret, rescue mode.
- [ ] **Step 3:** Confirm `wrangler whoami` shows the personal account, then ask the owner before the first deploy. The owner enters the secrets by following the guide.
- [ ] **Step 4:** Check the deployed app: screens load without the password; `/api/users` is 401; 15 quick wrong passwords reach 429; the owner signs in with an emailed code; CPU stays under 10 ms on every route; `git grep` finds neither the name nor the database ID.
- [ ] **Step 5:** Commit `feat: deploy the full version to a private address`.

### Task 8: Rescue mode

**Files:** Create `worker/scripts/rescue.mjs`. Modify `worker/package.json`, `CLOUDFLARE_SETUP.md`; if needed create `worker/src/d1-rest.ts` and `worker/test/d1-rest.test.ts`.

**Interfaces:** `npm run rescue` serves the full app on `http://127.0.0.1:8787` against the deployed database, listening on this computer only, with a visible "Rescue mode: real data" label. Sign-in codes are printed in the terminal.

- [ ] **Step 1:** Build it with the D1 binding set to `remote: true`.
- [ ] **Step 2:** Measure: read the account's Worker request count in Cloudflare, make 200 rescue calls that use the database, wait for the figures to update, and read it again.
  - Count does not rise: keep it.
  - Count rises, or the result is unclear: the binding would fail when it is needed. Replace it with `d1-rest.ts`, which implements the used parts of `D1Database` (`prepare`, `bind`, `first`, `all`, `run`, `batch`) over Cloudflare's D1 REST API, tested first with a fake `fetch`.
- [ ] **Step 3:** Check that a user added in rescue mode appears in the deployed app, and that the port is not reachable from another device.
- [ ] **Step 4:** Add the steps and the measured result to the guide. Commit `feat: add rescue mode for when the daily limit is reached`.
