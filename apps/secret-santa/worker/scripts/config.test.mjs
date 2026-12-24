import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accountFrom,
  checkLocal,
  databaseFrom,
  deployConfig,
  matchConfig,
  matchUrlFrom,
  newName,
  parseBase,
  rescueConfig,
  startMove,
} from './config.mjs';

const base = parseBase(`{
  // a comment
  "name": "secret-santa-local",
  "assets": { "run_worker_first": ["/api/*"] },
  "d1_databases": [{ "binding": "DB", "database_name": "secret-santa", "database_id": "local" }],
  "compatibility_date": "2026-12-01",
  "vars": { "ENVIRONMENT": "local", "MATCH_PAGE_URL": "http://127.0.0.1:8788/" },
}`);
const local = {
  name: 'secret-santa-abcdefghij',
  databaseId: '00000000-0000-4000-8000-000000000000',
  accountId: '0123456789abcdef0123456789abcdef',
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
  const config = rescueConfig(base, local, 'http://127.0.0.1:1/key');
  assert.equal(config.vars.ENVIRONMENT, 'local');
  assert.equal(config.vars.DB_PROXY_URL, 'http://127.0.0.1:1/key');
  assert.equal(config.vars.RESCUE, 'yes');
  assert.deepEqual(config.d1_databases, []);
});

test('the match page is only static files', () => {
  const config = matchConfig(base, local);
  assert.deepEqual(config, {
    name: 'secret-santa-match',
    account_id: local.accountId,
    compatibility_date: '2026-12-01',
    workers_dev: true,
    preview_urls: false,
    // Links with an unknown theme still open
    assets: {
      directory: '../dist-match',
      not_found_handling: 'single-page-application',
    },
  });
});

test('emails link to the deployed match page, also in rescue mode', () => {
  const matchUrl = matchUrlFrom('someone');
  assert.equal(matchUrl, 'https://secret-santa-match.someone.workers.dev/');
  const known = checkLocal({ ...local, matchUrl });
  assert.equal(deployConfig(base, known).vars.MATCH_PAGE_URL, matchUrl);
  assert.equal(
    rescueConfig(base, known, 'http://x').vars.MATCH_PAGE_URL,
    matchUrl
  );
  // Never the address on the own computer, which nobody else can open
  assert.equal(deployConfig(base, local).vars.MATCH_PAGE_URL, '');
  assert.equal(rescueConfig(base, local, 'x').vars.MATCH_PAGE_URL, '');
  assert.throws(() => matchUrlFrom(undefined), /workers\.dev/);
  assert.throws(
    () => checkLocal({ ...local, matchUrl: 'http://127.0.0.1:8788/' }),
    /npm run setup/
  );
  assert.equal(startMove(known).matchUrl, matchUrl);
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

test('always uses the account it was set up with', () => {
  assert.equal(deployConfig(base, local).account_id, local.accountId);
  assert.equal(rescueConfig(base, local).account_id, local.accountId);
  assert.throws(
    () => checkLocal({ ...local, accountId: undefined }),
    /npm run setup/
  );
});

test('finds the database by its exact name', () => {
  const list = [
    { name: 'secret-santa-old', uuid: 'wrong' },
    { name: 'secret-santa', uuid: local.databaseId },
  ];
  assert.equal(databaseFrom(list, 'secret-santa'), local.databaseId);
  assert.equal(databaseFrom([list[0]], 'secret-santa'), null);
  assert.equal(databaseFrom([], 'secret-santa'), null);
});

test('chooses the account only when there is no doubt', () => {
  const one = { id: local.accountId, name: 'Personal' };
  const two = { id: 'f'.repeat(32), name: 'Work' };
  assert.equal(accountFrom([one]), one.id);
  assert.throws(() => accountFrom([one, two]), /CLOUDFLARE_ACCOUNT_ID/);
  assert.equal(accountFrom([one, two], two.id), two.id);
  assert.throws(() => accountFrom([one], two.id), /not signed in/);
  assert.throws(() => accountFrom([]), /wrangler login/);
});

test('remembers the old address before moving, and continues a stopped move', () => {
  const moving = startMove(local);
  assert.notEqual(moving.name, local.name);
  assert.deepEqual(moving.oldNames, [local.name]);
  assert.equal(moving.moving, true);
  assert.deepEqual(startMove(moving), moving);

  const again = startMove({ ...moving, moving: false });
  assert.deepEqual(again.oldNames, [local.name, moving.name]);
  assert.deepEqual(checkLocal(again), again);
});
