# Setting up the full version on Cloudflare

The full version saves lists online, has sign-in and will send emails. It runs on Cloudflare's free plan, without a payment card or your own domain. The free version on GitHub Pages does not need any of this.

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
npm run deploy         # builds the app and puts it online
npm run secrets        # asks for the four secrets below
```

`npm run deploy` prints the app's address. Until the secrets are in, the app refuses everything and says it is not set up.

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

Emails start as **Only log**, so nothing is sent to participants until you switch to **Really send**.

## Later updates

```bash
npm run deploy
```

Secrets and data stay as they are.

## Keep the address private

The app's name ends in random characters, so strangers cannot find it and use up the free daily limit. This repository is public, so:

- never commit `deploy.local.json`, `.dev.vars` or an exported database. Git already ignores them.
- do not post the address publicly.
- keep a copy of `deploy.local.json` in your password manager. Without it, `npm run setup` finds the same database but makes a new address.

**If the address leaks,** run `npm run move-address`. It moves the app to a new address with the same data and asks for the secrets again. Everyone has to sign in again. Then delete the old address with the command it prints, so visits to it stop using your limit. If the move stops partway, run the same command again and it continues. Old names stay listed in `deploy.local.json`.

## When the daily limit is reached

The free plan allows 100,000 requests a day for your whole account. After that the app shows when it will be back, at midnight UTC. Nothing is lost and nothing is charged.

### Rescue mode

Rescue mode runs the app on your computer with the real online data, so you can still use it. It reaches the database through Cloudflare's own API, which does not count towards the daily request limit of the app.

Prepare this once:

1. Copy `.dev.vars.example` to `.dev.vars`.
2. Fill in all five values. `ADMIN_EMAIL` must be your real admin address. The shared password and `APP_SECRET` only apply on your computer and can differ from the online ones, but choose a real password: it protects the real data.

When you need it:

```bash
npm run rescue
```

Open `http://127.0.0.1:8787`. Sign-in codes appear in the terminal. Everything you change is changed for real.

## Trying things out on your computer

This uses a separate, empty local database. Emails are never sent to anyone.

```bash
cp .dev.vars.example .dev.vars   # then fill in the first three values
npm --prefix .. run build:full
npm run dev
```

Open `http://127.0.0.1:8787`. Sign-in codes appear in the terminal.

## If a secret leaks

| Secret | What to do |
|---|---|
| Gmail app password | Delete it at `myaccount.google.com/apppasswords`, create a new one, then run `npx wrangler secret put GMAIL_APP_PASSWORD -c wrangler.deploy.jsonc` |
| Shared password | `npx wrangler secret put SHARED_PASSWORD -c wrangler.deploy.jsonc`. Everyone must enter the new one. |
| Gmail address | `npx wrangler secret put GMAIL_USER -c wrangler.deploy.jsonc` |
| `APP_SECRET` | Make a new one with `openssl rand -hex 32` and enter it with `npx wrangler secret put APP_SECRET -c wrangler.deploy.jsonc`. Then sign everyone out: `npx wrangler d1 execute DB --remote -c wrangler.deploy.jsonc --command "DELETE FROM sessions"` |
| Someone's email account | Remove their access in the app. They are signed out at once. |

If a value was ever entered as a secret's **name**, treat it as leaked, because names are visible in Cloudflare.

## Removing everything

This deletes all lists and cannot be undone. `<name>` is in `deploy.local.json`.

```bash
npx wrangler delete --name <name> -c wrangler.deploy.jsonc
npx wrangler d1 delete secret-santa -c wrangler.deploy.jsonc
```
