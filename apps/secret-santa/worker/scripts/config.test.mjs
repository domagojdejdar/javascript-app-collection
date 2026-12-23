import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkLocal,
  deployConfig,
  newName,
  parseBase,
  rescueConfig,
} from './config.mjs';

const base = parseBase(`{
  // a comment
  "name": "secret-santa-local",
  "assets": { "run_worker_first": ["/api/*"] },
  "d1_databases": [{ "binding": "DB", "database_name": "secret-santa", "database_id": "local" }],
  "vars": { "ENVIRONMENT": "local" },
}`);
const local = {
  name: 'secret-santa-abcdefghij',
  databaseId: '00000000-0000-4000-8000-000000000000',
};

test('deploys under the private name, in deployed mode', () => {
  const config = deployConfig(base, local);
  assert.equal(config.name, local.name);
  assert.equal(config.vars.ENVIRONMENT, 'deployed');
  assert.equal(config.d1_databases[0].database_id, local.databaseId);
  assert.equal(config.d1_databases[0].remote, undefined);
  assert.deepEqual(config.assets, { run_worker_first: ['/api/*'] });
});

test('rescue mode runs locally on the deployed database', () => {
  const config = rescueConfig(base, local);
  assert.equal(config.vars.ENVIRONMENT, 'local');
  assert.equal(config.vars.RESCUE, 'yes');
  assert.equal(config.d1_databases[0].database_id, local.databaseId);
  assert.equal(config.d1_databases[0].remote, true);
});

test('does not change what it was given', () => {
  deployConfig(base, local);
  rescueConfig(base, local);
  assert.equal(base.name, 'secret-santa-local');
  assert.equal(base.d1_databases[0].database_id, 'local');
});

test('makes names nobody can guess', () => {
  const names = new Set(Array.from({ length: 200 }, newName));
  assert.equal(names.size, 200);
  for (const name of names) assert.match(name, /^secret-santa-[a-z0-9]{10}$/);
});

test('explains missing or broken details', () => {
  assert.throws(() => checkLocal(null), /npm run setup/);
  assert.throws(() => checkLocal({ name: 'x' }), /npm run setup/);
  assert.throws(
    () => checkLocal({ ...local, name: 'secret-santa' }),
    /npm run setup/
  );
  assert.deepEqual(checkLocal(local), local);
});
