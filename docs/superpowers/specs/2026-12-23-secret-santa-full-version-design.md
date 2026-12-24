# Secret Santa: free and full versions

Status: approved by the owner on 2026-12-23. "My call" marks choices made for the owner and accepted with the rest.

## Intent

Today people and groups live in one browser, and matches are only shown on screen. The owner wants to save people and groups properly, store email addresses, and email everyone their match once the host has checked the draw. A public version without email stays on GitHub Pages.

## Goals

- Free version on GitHub Pages: people, groups, draws and history in browser storage. No email.
- Full version on Cloudflare: saved lists, email addresses, emailed matches.
- Several people can run draws, but only verified users stored in the database can use the backend. Participants need no account.
- Email mode is `log` or `live`. Both work locally and deployed.
- Several email providers in priority order. When one is out of quota, the next is used.
- No paid plan, no payment card, no domain.

## Non-goals

- Public sign-up, shared list editing, wish lists, scheduled draws.
- Copying browser data into the full version.
- Resend, until there is a domain. Cloudflare Access, because it requires a card.

## Must not happen

- An email sent before the host presses Send emails.
- A live email sent when the user believed the app was in log mode.
- The same person emailed twice automatically, or two different matches sent for one draw. A resend the user explicitly confirms is allowed.
- One user reading another user's lists or matches.
- Secrets, the sender address or real participants' data committed to the repo.

## Approaches

- **A. One codebase, two builds (chosen).** A build setting selects browser storage or the API. Two URLs, but one set of fixes.
- **B. One public site that unlocks on sign-in.** One URL, but cross-site cookies are fragile and some browsers block them.
- **C. Two separate apps.** Quick to start, but every fix is made twice.

Sign-in was first planned with Cloudflare Access. It requires a card, so the app has its own emailed-code sign-in behind a shared password.

## Structure

- `apps/secret-santa` stays the front end. `VITE_TARGET=free|full`, defaulting to `free`. The free base path is unchanged; the full base path is `/`.
- The backend is a TypeScript Worker in `apps/secret-santa/worker`, with a D1 database and SQL migrations.
- One origin serves the full front end and `/api/*`. The front end is static files, which are free and unlimited, so the screens load even when the Worker's daily limit is used up. They hold no private data and their source is already public. Only `/api/*` runs the Worker.
- The match page is a separate, static-only deployment, so emails never contain the app's address.
- The Alpine stores use one async storage interface with two implementations: browser and API. Free builds contain no API code or email field.
- Draw logic and validation are shared by the front end and the Worker.

## Access

Every `/api/*` request passes these checks in order. A failure stops it.

1. **Shared password.** Asked for on the app's first screen and checked in constant time against a Worker secret. Success sets a signed `__Host-` cookie for 30 days. Changing the password ends all of them. Failure: 401. The only calls allowed without it are the status check and the password check itself.
2. **Session.** Required for everything except the status, password and two sign-in calls. Failure: 401.
3. **CSRF.** Every call that changes data needs a matching `Origin` and, once signed in, the session's token in `X-CSRF-Token`. Failure: 403.
4. **Ownership.** Lists are looked up by ID and owner together. Failure: 404.

Sign-in:

- Only people who create and run draws sign in. Participants only receive an email.
- The user enters an email. If it is a verified user, a 6-digit code is emailed. The response is the same either way.
- Codes are stored as keyed hashes, last 10 minutes, work once and allow 5 attempts.
- Limits: 3 codes per email per 15 minutes, 10 requests per IP per hour, 50 codes a day overall so sign-in cannot use up the email quota.
- The session is a random token in a `__Host-` cookie: HttpOnly, Secure, SameSite=Strict, 7 days. Only its hash is stored.
- On local plain-HTTP development the cookie drops the `__Host-` prefix and Secure flag.
- Removing a user ends their sessions immediately.

The first admin comes from the `ADMIN_EMAIL` secret. Admins add and remove verified users and change the email mode. They cannot open other users' lists.

## Lists, people and groups

- Full version: a user can have several named lists. Each has its own people, groups and draws.
- Free version: one unnamed list, as today, with the existing browser storage keys unchanged.
- Full version: email is required for each person and must be unique within a list, ignoring upper and lower case. The same address may appear in different lists. The database enforces this too.
- Email is trimmed, at most 254 characters, checked by a practical regex in the browser and again in the Worker. A regex cannot prove an address exists.
- Names accept any Unicode letters and combining marks, plus the characters allowed today. This fixes names such as Željko and Đurđa in both versions.
- At most 100 people per list.
- Free version: "Start fresh" clears the current draw and keeps people and groups. "Clear all" still removes people.

## Draws

The steps are: name the draw, add people, set groups, draw, check, send emails.

- The host names the draw first, for example "Office Christmas 2026". The name is required, 2 to 60 characters, and appears in the email subject. Both versions have it. Existing browser data without a name asks for one before the next draw. (Length and existing-data handling are my call)
- **Drawing sends nothing.** It creates an unsent draw.
- **Version.** Every redraw of the same draw name adds 1, starting at version 1. A new name starts again at 1. The version is shown beside the name everywhere, including history, and is part of the Send emails confirmation.
- **Check.** On the host's screen, a match stays hidden until the giver's name is typed in, as today. This applies to the host too.
- **Reveal timer.** There is no time limit for typing the name. The 5-second auto-close starts only once the match is visible. Closing the window by any route stops its timer, and confirming twice starts only one. This fixes leftover timers closing the next window, in both the draw and history views.
- **Who checks.** The host or each participant can reveal one match at a time. Participants never sign in. If something is wrong, the host redraws as often as needed.
- **Send emails.** A separate button, shown only in the full version. Its confirmation states the draw name, version, the number of people and whether emails will be logged or really sent.
- Only the newest draw of a list can be sent. Redrawing before sending replaces the unsent draw, so nobody has received anything out of date.
- In the full version the Worker makes and stores the draw, using a cryptographic random source.
- The draw keeps a copy of names, emails, groups and language. Later edits to the list do not change it. Only a delivery address can be corrected, as described under Sending.
- The current algorithm makes up to 1,000 random attempts, which could exceed the free plan's 10 ms CPU limit and can fail when a valid draw exists. Both versions move to a bounded matching algorithm that finds a valid draw whenever there is one. Test 100 people with tight groups on a deployed Worker.
- The draw response never contains matches. The existing type-your-name reveal calls the Worker, which returns that one match.
- Redrawing after any live email was sent needs a second, explicit warning that people will receive a different match.
- A redraw permanently cancels the old draw's unsent emails. The claim before each send checks this, so another tab cannot resume them. Emails already being sent must finish or become `unknown` before a redraw is allowed. (My call)

## Email

**Mode.** Stored in the database, `log` by default, changed only by an admin. Local and deployed databases are separate, so each has its own mode. The mode is fixed for a draw when Send emails is pressed, and later changes do not affect that send. After a logged send, the host can press Send emails again in live mode for the same draw. (My call) A visible label always shows the current mode.

- `log`: contacts no provider. The complete message is saved and shown to the list owner, and printed to the terminal in local development. Deployed Worker logs never contain matches or addresses.
- `live`: sends the message. Only delivery details are kept, not the body.
- Sign-in codes are outside this setting, or log mode would lock everyone out. Deployed, they are always emailed. Locally, they are printed to the terminal.

**Providers, in order**

| Order | Provider | Daily cap | Notes |
|---|---|---|---|
| 1 | Gmail over SMTP, port 465, app password | 400 (my call) | Google's limit is believed to be about 500. Unverified. Sending from a deployed Worker was tested on 2026-12-23: Gmail accepted 16 of 16 messages (one request with 1, three with 5) in 5 to 6 ms CPU and 1 to 6 seconds per request. |
| 2 | Mailjet HTTP API | 200 | Verifies one address. Click tracking is turned off for each message. Gmail senders may land in spam. |
| 3 | Brevo HTTP API | 300 | Its documentation (2026-12-23) shows no way to turn off click tracking, so it is used only after a real test message arrives with its link unchanged. Replaces the sender address when there is no domain. |

A provider without credentials is skipped. The sender address is a secret, not in the repo. Every provider sends as that address. Every match email has a sender name, and replies go to the host's sign-in address.

**Sending**

- Delivery rows are created when Send emails is pressed, one per person: `pending`, `sending`, `sent`, `logged`, `failed`, `unknown` or `cancelled`. `sent` means the provider accepted the message, not that it arrived, and the screen says so.
- The browser asks the Worker to send up to 5 at a time until none are pending. This stays within the free plan's 50 queries and 10 ms CPU per request and gives real progress. Closing the tab pauses it; a Resume button continues.
- A row is claimed atomically before sending, so two tabs cannot send it twice.
- Quota reached (own counter or provider response): mark the provider used up until the next UTC day and try the next one.
- Provider down, or credentials rejected: try the next one.
- Recipient rejected: mark `failed`, do not try another provider.
- Wrong address: before sending, the user can correct the address on the unsent draw. For `sent`, `failed` or `unknown` rows, they can correct it and, after confirming, resend the same match. This changes that draw's delivery address and offers to update the saved person too. Names and matches stay fixed. (My call)
- Connection lost after the message was handed over: mark `unknown`, never retry automatically. The user can choose to resend.
- A row left in `sending` for over 2 minutes becomes `unknown`.
- All providers used up: rows stay `pending`, and the user is told when to resume.

**Message.** Plain text and simple HTML, in the language the host was using at draw time (English, German or Croatian). It has the giver's name, the draw name and a "See your match" button. The match's name is never readable anywhere in the email, including the preview and plain-text part, because Gmail keeps a copy in the sender's Sent folder. The subject is `Secret Santa: <draw name>`, translated, and never contains the match. From version 2 it ends with `(version N)`. If live emails already went out for an earlier version, it ends with `(version N, replaces the earlier email)`. The message body always states the version. User text is HTML-escaped and line breaks are removed from headers.

**Match page.** The button opens a static page where the person presses Reveal. No login or shared password.

- It is its own static-only deployment. Cloudflare serves static files free and without a request limit, so visits use no Worker, database or email quota, and it still opens when the Worker's daily limit is used up.
- The link carries the giver's name, match, draw name, version and language, encoded in the query parameter `myDrawResult`, so the website can get other pages later. Cloudflare receives it when the page is opened. It is encoded so nobody reads it by accident, not encrypted: whoever has the link can see the match.
- The page shows the values as plain text only, limits their length, and shows a friendly message when the link is missing or damaged. It is marked `noindex`.
- An already sent link cannot be withdrawn. After a redraw the old link still shows the old match with its version, as an ordinary email would.

**Abuse and staying reachable**

- The free plan stops instead of charging. The Worker limit is 100,000 requests a day for the whole account, reset at midnight UTC.
- The shared password is checked before any database or email work. Repeated wrong passwords are slowed with Cloudflare's rate limiting binding, which is approximate and does not reduce the request count.
- **Private address.** The deployed app has a random suffix in its name. The name is kept out of the public repo and out of emails, so strangers have nothing to flood. If it leaks, one command moves the app to a new address with the same data, and the old address is deleted so it stops using the quota.
- **Clear message.** When the limit is reached, the screens still load and say when the app will be back.
- **Rescue mode.** One command runs the app on the owner's computer against the same cloud database, so draws can be seen and emails sent while the deployed app is blocked. It must not depend on the Worker quota, which is measured before it is relied on.
- Remaining risk: other users wait until midnight UTC. Blocking a flood before it reaches the Worker needs a domain.

## Data

`users`, `login_codes`, `sessions`, `rate_limits`, `settings`, `lists`, `people`, `groups`, `group_members`, `draws`, `assignments`, `deliveries`, `provider_usage`. Deleting a list deletes everything under it. The history limit from settings also applies to stored draws, but the newest draw and any draw with unfinished emails are never trimmed. (My call)

## Configuration

- Local secrets are in an ignored `.dev.vars`, with a committed `.dev.vars.example` holding names only. Deployed secrets are entered by the owner through Wrangler's prompt.
- `apps/secret-santa/CLOUDFLARE_SETUP.md` is one step-by-step guide covering: the Cloudflare account, database, secrets, first admin, first deploy and later deploys; the Gmail app password; Brevo and Mailjet accounts, keys and sender verification; local setup; switching between log and live; and replacing a leaked secret. It is written alongside each stage and checked by following it.
- GitHub Pages workflows keep building the free version. The full version is deployed by hand with Wrangler.

## Look and feel

A visual redesign of both versions is the last stage, using the vendored `frontend-design` and `animate` skills. Motion is CSS only and respects reduced-motion settings. The owner approves a visual direction before it is built.

Decided on 2026-12-24: one layout with eight themes. Knitted jumper is the default. The others are Christmas post, Wrapping paper, Gingerbread, Northern lights, Advent calendar, Glass baubles and Straw stars. A theme changes colours, lettering, pictures and the reveal, never wording or features. In the full version each list has a theme, and its match emails use it. In the free version the theme is saved in the browser. The picker is in the header, and in the side menu on phones. Themes with tiles switch to compact rows from 12 people.

Every language and theme has its own address, `/<language>/<theme>/`, in the app and on the match page. Each is a real page made by the build, because GitHub Pages cannot rewrite addresses. This gives the right look from the first paint, links that keep the look, and visitor counts by language and theme without reading the match. Statistics may count the path, never the value of `myDrawResult`. Links with an unknown theme open in the default look.

## Cookies

Decided on 2026-12-24. Both versions show a cookie banner in the look of the theme and have a cookie policy page. The full version uses two necessary cookies, for the shared password and the session. Signing in is off until they are accepted. The free version uses no cookies, and its banner says so. One list in the code names every cookie and stored value, feeds the policy page and is checked by a test. Statistics and marketing are prepared as optional categories, are off until chosen, and are never needed to sign in.

## Privacy notice

Added on 2026-12-24. A short page at `#privacy`, next to the cookie policy and readable without signing in. It says what is stored about people, who receives it, how emails are sent, how long data is kept and that the organiser of a draw can correct or delete it. It names no contact address. A test asks for it to be checked whenever the database changes.

## Testing

- Existing tests keep passing. New unit tests cover validation, provider fallback and delivery states.
- Worker tests run against a local D1 and cover every access check, that no part of an email contains the match in readable form, cross-user access, sign-in limits, double sending and the log mode contacting no provider.
- Providers are faked in tests. One real message per provider is sent by hand to the owner.

## Order of work

1. Prove a deployed Worker on the free plan can send through Gmail, and measure CPU for a batch of 5. Lower the batch size if needed. If it cannot, Brevo becomes first and the owner is told.
2. Shared fixes and the storage interface; free version still works.
3. Worker, database and access checks.
4. Lists, people, groups and draws in the full version.
5. Send emails, log mode first and then live. The setup guide is complete by the end of this stage.
6. Redesign.

## Left to the builder

Router and SMTP library choice, exact API paths, table columns and screen wording.
