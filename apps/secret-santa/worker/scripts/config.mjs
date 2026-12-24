/**
 * Builds the Wrangler settings that must stay out of the public repo
 */
import { randomInt } from 'node:crypto';
import ts from 'typescript';

/** Reads JSON with comments */
export function parseBase(text) {
  const { config, error } = ts.parseConfigFileTextToJson(
    'wrangler.jsonc',
    text
  );
  if (error) throw new Error('wrangler.jsonc cannot be read');
  return config;
}

export function newName() {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const suffix = Array.from(
    { length: 10 },
    () => letters[randomInt(letters.length)]
  ).join('');
  return `secret-santa-${suffix}`;
}

const MATCH_NAME = 'secret-santa-match';

/** Every account has one workers.dev address for all its apps */
export function matchUrlFrom(subdomain) {
  if (!/^[a-z0-9-]+$/.test(subdomain ?? '')) {
    throw new Error(
      'Your workers.dev address was not found. Open Workers & Pages on Cloudflare once to choose it.'
    );
  }
  return `https://${MATCH_NAME}.${subdomain}.workers.dev/`;
}

const isName = (value) => /^secret-santa-[a-z0-9]{10}$/.test(value ?? '');

export function checkLocal(local) {
  const isComplete =
    isName(local?.name) &&
    /^[0-9a-f-]{36}$/.test(local?.databaseId ?? '') &&
    /^[0-9a-f]{32}$/.test(local?.accountId ?? '') &&
    (local.oldNames ?? []).every(isName) &&
    (local.matchUrl === undefined ||
      /^https:\/\/[a-z0-9.-]+\/$/.test(local.matchUrl));
  if (!isComplete) {
    throw new Error(
      'deploy.local.json is missing or incomplete. Run "npm run setup" first.'
    );
  }
  return local;
}

/** The database's ID, or null if this account does not have it yet */
export const databaseFrom = (list, name) =>
  list.find((database) => database.name === name)?.uuid ?? null;

export function accountFrom(accounts, wanted) {
  if (accounts.length === 0) {
    throw new Error('You are not signed in. Run "npx wrangler login" first.');
  }
  if (wanted) {
    if (accounts.some(({ id }) => id === wanted)) return wanted;
    throw new Error(`You are not signed in to the account ${wanted}.`);
  }
  if (accounts.length > 1) {
    const choices = accounts.map(({ id, name }) => `  ${id}  ${name}`);
    throw new Error(
      `You have several accounts. Choose one and run setup again like this:\n  CLOUDFLARE_ACCOUNT_ID=<id> npm run setup\n${choices.join('\n')}`
    );
  }
  return accounts[0].id;
}

/** Keeps the old name until it is deleted. A stopped move is continued. */
export function startMove(local) {
  if (local.moving) return local;
  return {
    ...local,
    name: newName(),
    oldNames: [...(local.oldNames ?? []), local.name],
    moving: true,
  };
}

export const deployConfig = (
  base,
  { name, databaseId, accountId, matchUrl = '' }
) => ({
  ...base,
  name,
  account_id: accountId,
  vars: { ...base.vars, ENVIRONMENT: 'deployed', MATCH_PAGE_URL: matchUrl },
  d1_databases: base.d1_databases.map((database) => ({
    ...database,
    database_id: databaseId,
  })),
});

/** The page behind "See your match": static files, so visits cost nothing */
export const matchConfig = (base, { accountId }) => ({
  name: MATCH_NAME,
  account_id: accountId,
  compatibility_date: base.compatibility_date,
  workers_dev: true,
  preview_urls: false,
  // An address with an unknown theme gets the start page, which can show it
  assets: {
    directory: '../dist-match',
    not_found_handling: 'single-page-application',
  },
});

/** The database is reached through databaseUrl, see database-proxy.mjs */
export const rescueConfig = (
  base,
  { accountId, matchUrl = '' },
  databaseUrl
) => ({
  ...base,
  name: 'secret-santa-rescue',
  account_id: accountId,
  vars: {
    ...base.vars,
    ENVIRONMENT: 'local',
    RESCUE: 'yes',
    MATCH_PAGE_URL: matchUrl,
    DB_PROXY_URL: databaseUrl,
  },
  d1_databases: [],
});
