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

export function checkLocal(local) {
  const isComplete =
    /^secret-santa-[a-z0-9]{10}$/.test(local?.name ?? '') &&
    /^[0-9a-f-]{36}$/.test(local?.databaseId ?? '');
  if (!isComplete) {
    throw new Error(
      'deploy.local.json is missing or incomplete. Run "npm run setup" first.'
    );
  }
  return local;
}

const withDatabase = (base, databaseId, extra = {}) =>
  base.d1_databases.map((database) => ({
    ...database,
    database_id: databaseId,
    ...extra,
  }));

export const deployConfig = (base, { name, databaseId }) => ({
  ...base,
  name,
  vars: { ...base.vars, ENVIRONMENT: 'deployed' },
  d1_databases: withDatabase(base, databaseId),
});

export const rescueConfig = (base, { databaseId }) => ({
  ...base,
  name: 'secret-santa-rescue',
  vars: { ...base.vars, ENVIRONMENT: 'local', RESCUE: 'yes' },
  d1_databases: withDatabase(base, databaseId, { remote: true }),
});
