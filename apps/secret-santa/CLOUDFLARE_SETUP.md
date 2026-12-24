# Setting up the full version on Cloudflare

The full version saves lists online, has sign-in and emails everyone their match. It runs on Cloudflare's free plan, without a payment card or your own domain. The free version on GitHub Pages does not need any of this.

Run every command in `apps/secret-santa/worker` unless it says otherwise.

## What you need

- Node 22.19 or later. With nvm: `nvm install 22`, then `nvm use`.
- A free Cloudflare account with a workers.dev address. Cloudflare offers you one the first time you open **Workers & Pages**.
- A Gmail account that will send the emails. A second account is better than your main one, because its password is stored on Cloudflare.

## 1. Gmail app password

1. Open `myaccount.google.com/signinoptions/two-step-verification` and turn on 2-Step Verification. Without it, the next page says the setting is not available.
2. Open `myaccount.google.com/apppasswords`, enter the name `Secret Santa` and create the password.
3. Save the 16 characters in your password manager. Google shows them only once.

Every email also stays in that account's **Sent** folder.

## 2. First deployment

```bash
npm install
npm --prefix .. install
npx wrangler login     # opens the browser
npx wrangler whoami    # check that this is your personal account
npm run setup          # creates the database and a private app name
npm run deploy         # puts the app and the match page online
npm run secrets        # asks for the four secrets below
```

`npm run deploy` prints two addresses. The one ending in random characters is the app. `secret-santa-match` is the page that participants open from their email. It is separate, so emails never contain the app's address, and visits to it cost nothing.

Until the secrets are in, the app refuses everything and says it is not set up.

| Secret | What to enter |
|---|---|
| `SHARED_PASSWORD` | A long password for the first screen. Give it to the people who will run draws. |
| `ADMIN_EMAIL` | Your own address. You sign in with it as the admin. |
| `GMAIL_USER` | The full address of the sending Gmail account. |
| `GMAIL_APP_PASSWORD` | The 16 characters from step 1. |

Type each value only when Wrangler asks for it. The command itself contains the secret's name, never its value.

## 3. Sign in and give others access

1. Open the address, enter the shared password, then your admin address.
2. Enter the 6-digit code from the email. Look in spam the first time.
3. Under **Who has access**, add the people who will run draws. Then send them the address and the shared password. People who only take part in a draw need no access.

**No code arrived?** Run this, ask for a new code, and look for a line starting with `Sign-in code not sent`:

```bash
npx wrangler tail -c wrangler.deploy.jsonc
```

| You see | What to do |
|---|---|
| `AUTH 535` | The Gmail address or app password is wrong. Enter both again as shown under "If a secret leaks". |
| `daily limit reached` | 50 codes were sent today. Wait until midnight UTC, or use rescue mode. |
| Nothing | The address has no access, or asked for 3 codes in the last 15 minutes. |

## 4. Send the emails

Open **Access and emails** below your lists to choose the mode:

| Mode | What Send emails does |
|---|---|
| **Only log** (at the start) | Nothing is sent. You can read each message in the app and open its link. |
| **Really send** | Everyone gets their email. |

The mode counts for all users. It is always shown while a list is open, and again before anything is sent.

1. Draw, then check a match by typing a name. If you change people after drawing, the app shows where the draw still has the old address.
2. Press the button under **Emails** and confirm. Keep the page open until it is done. If it stops, open the draw again and press **Continue**. Nobody gets the email twice.
3. Look at the result:

| Status | Meaning |
|---|---|
| Accepted | The email service took it. It can still bounce, so look in the sending mailbox for error messages. |
| Failed | The address was refused. Press **Correct address**, then **Send again**. |
| Unclear | The connection was lost while sending. Ask the person before you send it again. |

Replies go to the person who made the draw, so participants see that address.

**Drawing again after sending** gives people a different match. The app warns you, and the new email says that it replaces the earlier one. The old link keeps showing the old match with its version number.

The link contains the match in encoded form. Anyone who has the link can see it. It is part of the address, so Cloudflare receives it when the page is opened. If you ever add visitor statistics, let them count only the path, such as `/de/gingerbread/`. It says which languages and themes are used. Never let them record the `myDrawResult` parameter, or they would contain the matches.

**Themes:** a new list starts with the theme you see when you create it. After that, each list has its own theme, chosen at the top of the page while the list is open. The page behind **See your match** uses it too. Emails keep the theme the list had when they were sent.

## 5. More email providers (optional)

The app stops at 400 emails a day with Gmail. If you need more, or a fallback for when Gmail does not work, add another provider. The app tries them in this order: Gmail, Mailjet, Brevo. All of them send with the address in `GMAIL_USER`.

**Mailjet** (up to 200 a day in this app):

1. Create a free account at mailjet.com.
2. Add the `GMAIL_USER` address as a sender and confirm the email you get.
3. Create an API key and a secret key.
4. Run `npm run provider mailjet` and enter both.

**Brevo** (up to 300 a day in this app). Its documentation shows no way to turn off click tracking, so it might change and record the private links. Test it first, and only use it if the link arrives unchanged:

1. Create a free account at brevo.com, add the `GMAIL_USER` address as a sender and create an API key. Do not block unknown IP addresses for the key, because Cloudflare's addresses change.
2. Test it as described below.
3. Run `npm run provider brevo` and enter the key.

**Testing one provider:** use the local version under "Trying things out on your computer". In `.dev.vars`, fill in `GMAIL_USER` and only that provider's keys, and leave `GMAIL_APP_PASSWORD` empty. Choose **Really send** and send a draw in which every address is your own. The button in the email must lead directly to `http://127.0.0.1:8788/<language>/<theme>/?myDrawResult=…`.

**Before you use one for real,** add it to the privacy notice, which only names Gmail. The steps are in `CLAUDE.md` under "Privacy notice".

To stop using a provider: `npx wrangler secret delete BREVO_KEY -c wrangler.deploy.jsonc`, or `MAILJET_KEY`.

## Later updates

```bash
npm run deploy
```

This also updates the database when a new version needs it. Secrets and data stay as they are.

To be safe, save a copy of the data first. The file contains names, addresses and matches, so keep it private and delete it when you no longer need it. Git ignores files with this ending:

```bash
npx wrangler d1 export DB --remote -c wrangler.deploy.jsonc --output backup-$(date +%Y%m%d).export.sql
```

## Keep the address private

The app's name ends in random characters, so strangers cannot find it and use up the free daily limit. This repository is public, so:

- never commit `deploy.local.json`, `.dev.vars` or an exported database. Git already ignores them.
- do not post the address publicly.
- keep a copy of `deploy.local.json` in your password manager. Without it, `npm run setup` finds the same database but makes a new address.

**If the app's address leaks,** run `npm run move-address`. It moves the app to a new address with the same data and asks for the secrets again. If you use Mailjet or Brevo, also run `npm run provider …` again. Everyone has to sign in again. Then delete the old address with the command it prints, so visits to it stop using your limit. If the move stops partway, run the same command again and it continues. Old names stay listed in `deploy.local.json`. The match page stays where it is, so links already sent keep working.

## When the daily limit is reached

The free plan allows 100,000 requests a day for your whole account. After that the app shows when it will be back, at midnight UTC. Nothing is lost and nothing is charged.

### Rescue mode

Rescue mode runs the app on your computer with the real online data, so you can still use it. It reaches the database through Cloudflare's own API, which does not count towards the daily request limit of the app.

Prepare this once:

1. Copy `.dev.vars.example` to `.dev.vars`.
2. Fill in the first five values. `ADMIN_EMAIL` must be your real admin address. The shared password and `APP_SECRET` only apply on your computer and can differ from the online ones, but choose a real password: it protects the real data.

When you need it:

```bash
npm run rescue
```

Open `http://127.0.0.1:8787`. Sign-in codes appear in the terminal. Everything you change is changed for real, and in **Really send** mode emails are really sent. In **Only log** mode, the messages also appear in the terminal.

## Trying things out on your computer

This uses a separate, empty local database with its own mode, so it starts with **Only log**. Emails are only sent if you choose **Really send** and have filled in a provider.

```bash
cp .dev.vars.example .dev.vars   # then fill in the first three values
npm run dev
```

Open `http://127.0.0.1:8787`. Sign-in codes appear in the terminal.

## If a secret leaks

| Secret | What to do |
|---|---|
| Gmail app password | Delete it at `myaccount.google.com/apppasswords`, create a new one, then run `npx wrangler secret put GMAIL_APP_PASSWORD -c wrangler.deploy.jsonc` |
| Shared password | `npx wrangler secret put SHARED_PASSWORD -c wrangler.deploy.jsonc`. Everyone must enter the new one. |
| Gmail address | `npx wrangler secret put GMAIL_USER -c wrangler.deploy.jsonc` |
| Mailjet or Brevo key | Delete it in that account, create a new one, then run `npm run provider mailjet` or `npm run provider brevo` |
| `APP_SECRET` | Make a new one with `openssl rand -hex 32` and enter it with `npx wrangler secret put APP_SECRET -c wrangler.deploy.jsonc`. Then sign everyone out: `npx wrangler d1 execute DB --remote -c wrangler.deploy.jsonc --command "DELETE FROM sessions"` |
| Someone's email account | Remove their access in the app. They are signed out at once. |

If a value was ever entered as a secret's **name**, treat it as leaked, because names are visible in Cloudflare.

## Removing everything

This deletes all lists and cannot be undone. Links in emails stop working too. `<name>` is in `deploy.local.json`.

```bash
npx wrangler delete --name <name> -c wrangler.deploy.jsonc
npx wrangler delete --name secret-santa-match -c wrangler.match.jsonc
npx wrangler d1 delete secret-santa -c wrangler.deploy.jsonc
```
