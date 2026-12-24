# Secret Santa Plan 4: Emailing the matches

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After checking a draw, the host presses Send emails. Everyone gets a link to a page that shows their match, or in log mode the messages are only saved.

**Architecture:** The Worker stores one delivery row per person. The browser asks it to send up to 5 at a time until none are left, so closing the tab only pauses. A provider chain tries Gmail, then the next configured provider. The match page is a separate, static deployment that reads the match from the part of the link after `#`.

**Tech Stack:** As in Plan 3. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-secret-santa-full-version-design.md`

## Changes to the spec

- **Provider order is Gmail, Mailjet, Brevo** (was Gmail, Brevo, Mailjet). Mailjet can turn click tracking off for each message. Brevo's documentation, read on 2026-12-23, shows no way to do that for transactional email, so it might rewrite and record the private links. Brevo is only switched on if a real test message arrives with its link unchanged (Task 7).
- **Reply-to is the host's sign-in address** (my call), so questions reach the organiser and not the sending mailbox.
- **The sender address is `GMAIL_USER` for every provider** (my call). It must be verified at Mailjet and Brevo.

## Global Constraints

- Paths are relative to `apps/secret-santa` unless they start with `docs/`.
- Nothing is sent before the host confirms Send emails. The confirmation names the draw, version, number of people, and whether emails are logged or really sent.
- Nobody is emailed twice automatically. When it is unclear whether a message left, its status is `unknown` and only the host can resend it.
- The match never appears in readable form in any part of an email, a log, or an answer from the Worker other than the reveal call. Deployed logs contain no names, addresses or links.
- The app's own address never appears in an email. Neither the deployed names, the match page's address nor the sender address is committed.
- Free plan limits: 10 ms CPU, 50 D1 queries per request, 100 bound values per query. `src/d1-rest.ts` supports only `bind`, `first`, `all`, `run` and `batch`.
- Daily caps, counted per UTC day: Gmail 400, Mailjet 200, Brevo 300. Sign-in codes count too, but are still tried above Gmail's cap.
- The free build has no email feature and no API code. All texts exist in English, German and Croatian.
- No secrets, real addresses or real participants in the repo. Automated tests contact no provider.

## Review Focus

- The mode is switched from log to live in another tab just before the host confirms: nothing is sent, and the host sees the new mode and must confirm again (Tasks 3, 5).
- Two tabs send the same draw, or the connection drops halfway through: each person gets at most one email (Tasks 2, 3).
- The host redraws while emails are leaving, or after some have left: the redraw waits or asks for an extra confirmation, and no old email leaves afterwards (Task 4).
- Every provider is out of quota or its password is wrong: sending stops with a clear reason instead of repeating forever, and can be resumed (Tasks 2, 5).
- A link is cut off by a mail app, edited, or contains HTML: the page shows a friendly message or plain text and runs nothing (Task 1).

---

### Task 1: Match link and page

**Files:** Create `src/shared/match-link.ts`, `match/{index.html,main.ts,texts.ts,style.css}`, `match/public/_headers`, `vite.match.config.ts`, `tests/unit/match-page.test.ts`. Modify `package.json`.

**Interfaces:**
- `interface MatchLink { giver: string; receiver: string; draw: string; version: number; language: 'en' | 'de' | 'hr' }`
- `encodeMatch(match: MatchLink): string` (base64url of UTF-8 JSON) and `decodeMatch(text: string): MatchLink | null`. Null for anything damaged, over 2,000 characters, with a name over 50, a draw name over 60, or a version that is not a whole number from 1.
- `npm run build:match` writes `dist-match/`.
- `_headers`: `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`.

**What the participant sees**

```
┌────────────────────────────┐      ┌────────────────────────────┐
│ 🎅 Office 2026 · Version 2 │      │ 🎅 Office 2026 · Version 2 │
│                            │      │                            │
│ Hi Ana!                    │  →   │ You are buying a gift for  │
│ Make sure nobody is        │      │                            │
│ looking.                   │      │          Željko            │
│       [ Reveal ]           │      │                            │
└────────────────────────────┘      └────────────────────────────┘
```

- [ ] **Step 1:** Write failing tests: Željko and Đurđa survive encoding; the encoded text contains neither name; each kind of damage gives null; `<img onerror>` as a name appears as text; the receiver is not in the page before Reveal; a changed `#` part shows the new match, hidden again.
- [ ] **Step 2:** Implement with `textContent` only. Run the tests and `build:match`. Expected: pass, and the built page loads nothing from another address.
- [ ] **Step 3:** Commit `feat: add the page that shows a match`.

### Task 2: Messages and providers

**Files:** Create `worker/migrations/0003_emails.sql`, `worker/src/mail/{match-mail,mailjet,brevo,usage}.ts`, `worker/test/{match-mail,providers}.test.ts`. Modify `worker/src/mail/{deliver,gmail,message}.ts`, `worker/src/{env,login}.ts`, `worker/.dev.vars.example`, the spec.

**Tables:**
- `provider_usage(provider, day, count, used_up DEFAULT 0, PRIMARY KEY(provider, day))`
- `sends(draw_id PK → draws CASCADE, mode, started_at)`
- `deliveries(assignment_id PK → assignments CASCADE, draw_id → draws CASCADE, status, claim, claimed_at, provider, reason, message_json)`, with an index on `(draw_id, status)`
- `emailed_versions(list_id → lists CASCADE, name_key, version, PRIMARY KEY(list_id, name_key, version))`, kept after old draws are deleted

**Interfaces:**
- `Mail` gains `replyTo?: string`. `MailResult` moves to `message.ts` and gains `provider?: string`.
- `matchMail(input: { to: string; replyTo: string; link: MatchLink; pageUrl: string; replacesEarlier: boolean }): Mail`. Subject `Secret Santa: <draw>`; from version 2 it ends with `(version N)`, or `(version N, replaces the earlier email)`.
- `sendWithMailjet(env: Env, mails: Mail[]): Promise<MailResult[]>`: `POST https://api.mailjet.com/v3.1/send`, Basic auth, `TrackClicks` and `TrackOpens` `disabled`.
- `sendWithBrevo(env: Env, mails: Mail[]): Promise<MailResult[]>`: `POST https://api.brevo.com/v3/smtp/email`, one request per message, header `api-key`, `htmlContent` only, because it accepts one body type.
- `deliver(env: Env, mails: Mail[], options?: { ignoreCap?: boolean }): Promise<MailResult[]>`: same order as `mails`, never throws.
- New optional `Env` values: `MAILJET_KEY`, `MAILJET_SECRET`, `BREVO_KEY`. New variable: `MATCH_PAGE_URL`.

**How answers are read**

| Answer | Result | Next provider? |
|---|---|---|
| Own cap reached, Gmail `5.4.5`, Brevo 402 or `not_enough_credits` | `quota`, used up until the next UTC day | yes |
| 401, 403, 429, sender refused, no connection to Gmail | `unavailable` | yes |
| 400 naming the recipient | `rejected` | no |
| Timeout (10 s), lost connection or 5xx after an HTTP request was sent | `unknown` | no |

- [ ] **Step 1:** Write failing tests for messages: in three languages, neither the subject, text, HTML nor the decoded parts of the built message contain the receiver's name; HTML in a draw name is escaped; line breaks in names do not add headers; the reply-to is set.
- [ ] **Step 2:** Write failing tests for the chain with faked providers: each table row; only the mails still unsent go to the next provider; one without credentials is skipped; two simultaneous batches cannot pass a cap; a used-up provider is tried again the next UTC day; a sign-in code uses the next provider when Gmail is down.
- [ ] **Step 3:** Implement, change the provider table in the spec, and run the worker tests. Expected: pass.
- [ ] **Step 4:** Commit `feat: write match emails and fall back to other providers`.

### Task 3: Sending in steps

**Files:** Create `worker/src/emails.ts`, `worker/test/emails.test.ts`. Modify `worker/src/draws.ts`, `worker/src/lists.ts`.

**Interfaces** (under `/api/lists/:id/draws/:drawId`):
- `POST /send { mode: 'log' | 'live' }` → 204 and creates the rows. 409 `mode_changed` if the saved mode differs from the one the host confirmed; 409 `not_newest`; 409 `already_sent` if this draw was already started in live mode. A logged send can be started again, in either mode.
- `POST /send/next` → `{ counts: Record<Status, number>, stopped: null | 'quota' | 'unavailable' }`. Claims up to 5 rows with one `UPDATE … RETURNING`, which also checks that the draw is still the newest.
- `GET /deliveries` → `{ mode, started, replacesEarlier, people: { assignmentId, name, email, status, reason }[] }`.
- `GET /deliveries/:assignmentId/message` → `{ subject, text }`, only for logged ones.
- `Status`: `pending`, `sending`, `sent`, `logged`, `failed`, `unknown`, `cancelled`.

- [ ] **Step 1:** Write failing tests: drawing creates no delivery; log mode contacts no provider and saves every message; 12 people take 3 steps; two simultaneous steps never claim the same person; a mode change after the start does not affect that send; `quota` and `unavailable` put rows back to `pending`; a row in `sending` for over 2 minutes becomes `unknown` and is not retried; live rows keep no message; another user gets 404 on every route.
- [ ] **Step 2:** Write failing tests: deployed log output has no name, address or link; no answer contains the receiver in readable form; the history limit and "clear history" keep the newest draw and any draw with unfinished emails.
- [ ] **Step 3:** Implement. Results are written in one batch per step. Run the worker tests, also through `restDatabase`. Expected: pass, with under 50 queries per step.
- [ ] **Step 4:** Commit `feat: send a draw's emails in small steps`.

### Task 4: Redrawing, corrections and resending

**Files:** Modify `worker/src/{emails,draws}.ts`, `worker/test/{emails,draws}.test.ts`.

**Interfaces:**
- `POST /draws { language, confirmed?: true }`: 409 `emails_running` while a row is in `sending`; 409 `already_emailed` without `confirmed` if a version of this draw name was already emailed live. A new draw cancels all `pending` rows of older draws in the same batch.
- `PUT /draws/:drawId/addresses/:assignmentId { email, updatePerson: boolean }` → `{ personUpdated: boolean }`. 422 `errors.emailInvalid` or `errors.emailTaken`; 409 `emails_running` while that row is in `sending`.
- `POST /draws/:drawId/resend { assignmentId }` → 204, only for `sent`, `failed` or `unknown` rows of the newest draw. It sets the row to `pending`.

- [ ] **Step 1:** Write failing tests: a claim and a redraw at the same moment never let an old email leave after the redraw; the next version's subject says it replaces the earlier email, also after the old draw was deleted; an unsent or only logged draw needs no confirmation; correcting an address keeps the match and the name; an address used by someone else in the draw is refused; resending reaches only that person.
- [ ] **Step 2:** Implement and run the worker tests. Expected: pass.
- [ ] **Step 3:** Commit `feat: correct addresses and guard redraws after sending`.

### Task 5: Screens

**Files:** Create `src/full/emails-store.ts`, `src/full/parts/send-emails.html`, `tests/unit/emails-store.test.ts`. Modify `index.html`, `src/full/{index,api-storage,access-store}.ts`, `src/stores/history.ts`, `src/components/AssignmentGenerator.ts`, `src/i18n/{en,de,hr}.ts`, `tests/unit/page-parts.test.ts`.

**What the host sees, below the matches**

```
Before                                After
┌────────────────────────────────┐   ┌────────────────────────────────┐
│ ✉ Emails        Really sent    │   │ ✉ Emails        Really sent    │
│ Checked everything? Each       │   │ 11 of 12 accepted, 1 failed    │
│ person gets a link to their    │   │ "Accepted" does not prove that │
│ match.                         │   │ an email arrived.              │
│ [Send emails to 12 people]     │   │ Ivan  ivan@exmaple.com  Failed │
└────────────────────────────────┘   │       [Correct] [Send again]   │
                                     └────────────────────────────────┘
```

- While sending: a progress count and "Keep this page open". After an interruption: "Paused at 7 of 12" and a Resume button.
- Out of quota: when to resume, in local time. Providers unavailable: "Nothing was lost, try again later".
- In log mode each person has "Show message", and the section offers to send for real once the mode is live.
- An older draw opened from history shows its results but no Send button, with a short reason.
- Redrawing after live emails asks: "12 people already received a match. They will get a different one. Draw again?"

- [ ] **Step 1:** Write failing tests: cancelling the confirmation makes no call; the confirmation text has all four facts; `mode_changed` updates the label and asks again; sending stops when `stopped` is set and does not loop; opening another list stops the loop and shows nothing in the wrong list; a double click starts one send; losing the session pauses, and signing in again offers Resume; the redraw warning appears only for `already_emailed`.
- [ ] **Step 2:** Implement. Run all tests, `tsc` and all builds in parallel. Expected: pass, and the free build has no trace of the new part.
- [ ] **Step 3:** Check in the browser with a local database, in log mode: send, show a message, open its link, reveal, redraw, correct an address, reload halfway. Repeat at 375 px and in three languages. Expected: no console errors, no sideways scrolling, no untranslated text.
- [ ] **Step 4:** Commit `feat: add the Send emails section`.

### Task 6: Deployment and guide

**Files:** Modify `worker/scripts/{config,run}.mjs`, `worker/scripts/config.test.mjs`, `worker/package.json`, `CLOUDFLARE_SETUP.md`, `README.md`, `.gitignore`.

**Interfaces:**
- `npm run deploy` first publishes `dist-match` as the static-only Worker `secret-santa-match`, saves its address as `matchUrl` in `deploy.local.json`, and passes it to the app as `MATCH_PAGE_URL`. An existing `deploy.local.json` without `matchUrl` still works. `move-address` leaves the match page where it is, so links already sent keep working.
- `npm run provider mailjet` and `npm run provider brevo` ask for that provider's keys.
- `npm run dev` serves the match page on `http://127.0.0.1:8788`.

- [ ] **Step 1:** Write failing tests: the match page's settings have no database, secret or script; the app's settings carry `MATCH_PAGE_URL`; rescue mode uses the deployed match page.
- [ ] **Step 2:** Implement. In the guide, add Mailjet and Brevo (account, keys, verifying the sender), log and live mode, sending from rescue mode, what each status means, and what to do about a wrong address. Expected: a dry-run deploy succeeds and every command in the guide exists.
- [ ] **Step 3:** Commit `feat: deploy the match page and document sending`.

### Task 7: Review and go live

- [ ] **Step 1:** Independent review of the whole range by a fresh reviewer, with the Review Focus above. Fix Critical and Important findings with a failing test first.
- [ ] **Step 2:** Back up the online database to an ignored file and deploy, with the mode still on log. Check that the match page opens and that neither its address, the app's name, nor the database ID is in the repo.
- [ ] **Step 3:** The owner sends a draw in log mode and opens one link.
- [ ] **Step 4:** The owner switches to live and sends a draw with 3 made-up people whose addresses all reach the owner, such as `name+ana@gmail.com`. Record CPU time only. Expected: 3 emails arrive, the Sent folder shows no match, and every request uses under 10 ms.
- [ ] **Step 5:** If the owner sets up Mailjet or Brevo, send one real message through each. Expected: the link is unchanged and opens the page. A provider that changes the link stays off, and the guide says so.

## Not in this plan

The redesign (Plan 5). Delivery receipts, reminders and scheduled sending.
