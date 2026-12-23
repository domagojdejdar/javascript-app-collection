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

const isName = (value) => /^secret-santa-[a-z0-9]{10}$/.test(value ?? '');

export function checkLocal(local) {
  const isComplete =
    isName(local?.name) &&
    /^[0-9a-f-]{36}$/.test(local?.databaseId ?? '') &&
    /^[0-9a-f]{32}$/.test(local?.accountId ?? '') &&
    (local.oldNames ?? []).every(isName);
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

const withDatabase = (base, databaseId, extra = {}) =>
  base.d1_databases.map((database) => ({
    ...database,
    database_id: databaseId,
    ...extra,
  }));

export const deployConfig = (base, { name, databaseId, accountId }) => ({
  ...base,
  name,
  account_id: accountId,
  vars: { ...base.vars, ENVIRONMENT: 'deployed' },
  d1_databases: withDatabase(base, databaseId),
});

export const rescueConfig = (base, { databaseId, accountId }) => ({
  ...base,
  name: 'secret-santa-rescue',
  account_id: accountId,
  vars: { ...base.vars, ENVIRONMENT: 'local', RESCUE: 'yes' },
  d1_databases: withDatabase(base, databaseId, { remote: true }),
});
