/**
 * The commands from CLOUDFLARE_SETUP.md: setup, deploy, secrets,
 * move-address and rescue
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkLocal,
  deployConfig,
  newName,
  parseBase,
  rescueConfig,
} from './config.mjs';

const folder = join(dirname(fileURLToPath(import.meta.url)), '..');
const inFolder = (name) => join(folder, name);
const LOCAL = inFolder('deploy.local.json');
const DEPLOY = 'wrangler.deploy.jsonc';
const RESCUE = 'wrangler.rescue.jsonc';
const DATABASE = 'secret-santa';
const TYPED_SECRETS = [
  ['SHARED_PASSWORD', 'the password everyone types on the first screen'],
  ['ADMIN_EMAIL', 'your own address, for signing in as admin'],
  ['GMAIL_USER', 'the Gmail address that sends the emails'],
  ['GMAIL_APP_PASSWORD', 'its 16-character app password'],
];

const readJson = (path) =>
  existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
const writePrivate = (path, data) =>
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
const base = () => parseBase(readFileSync(inFolder('wrangler.jsonc'), 'utf8'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: folder,
    stdio: 'inherit',
    ...options,
  });
  if (result.status !== 0 && !options.mayFail) {
    throw new Error(`Stopped: "${command} ${args.join(' ')}" did not finish.`);
  }
  return result;
}
const wrangler = (args, options) => run('npx', ['wrangler', ...args], options);

function databaseId() {
  const { status, stdout } = wrangler(['d1', 'info', DATABASE, '--json'], {
    stdio: ['inherit', 'pipe', 'pipe'],
    encoding: 'utf8',
    mayFail: true,
  });
  return status === 0 ? JSON.parse(stdout).uuid : null;
}

function writeDeployConfig() {
  const local = checkLocal(readJson(LOCAL));
  writePrivate(inFolder(DEPLOY), deployConfig(base(), local));
  return local;
}

function deploy() {
  writeDeployConfig();
  run('npm', ['--prefix', '..', 'run', 'build:full']);
  wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '-c', DEPLOY]);
  wrangler(['deploy', '-c', DEPLOY]);
}

function secrets() {
  writeDeployConfig();
  // Nobody needs to know this one. Changing it signs everyone's browser out.
  wrangler(['secret', 'put', 'APP_SECRET', '-c', DEPLOY], {
    input: randomBytes(32).toString('hex'),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  for (const [name, meaning] of TYPED_SECRETS) {
    console.log(`\n${name}: ${meaning}`);
    wrangler(['secret', 'put', name, '-c', DEPLOY]);
  }
}

const commands = {
  setup() {
    if (readJson(LOCAL)) {
      checkLocal(readJson(LOCAL));
      console.log('Already set up. Nothing was changed.');
      return;
    }
    if (!databaseId()) {
      wrangler(['d1', 'create', DATABASE, '--update-config=false']);
    }
    const local = checkLocal({ name: newName(), databaseId: databaseId() });
    writePrivate(LOCAL, local);
    console.log(
      '\nDone. The private name and database ID are in deploy.local.json.'
    );
  },

  deploy,
  secrets,

  'move-address'() {
    const old = checkLocal(readJson(LOCAL));
    writePrivate(LOCAL, { ...old, name: newName() });
    deploy();
    secrets();
    console.log(
      `\nThe app has moved. Check that the new address works, then delete the old one:\n  npx wrangler delete --name ${old.name}`
    );
  },

  rescue() {
    if (!existsSync(inFolder('.dev.vars'))) {
      throw new Error(
        'Rescue mode needs .dev.vars. See "Rescue mode" in CLOUDFLARE_SETUP.md.'
      );
    }
    writePrivate(
      inFolder(RESCUE),
      rescueConfig(base(), checkLocal(readJson(LOCAL)))
    );
    run('npm', ['--prefix', '..', 'run', 'build:full']);
    console.log('\nRescue mode uses the REAL data. Open http://127.0.0.1:8787');
    console.log('Sign-in codes appear below. Press Ctrl+C to stop.\n');
    wrangler(['dev', '-c', RESCUE, '--ip', '127.0.0.1', '--port', '8787'], {
      mayFail: true,
    });
  },
};

const [major, minor] = process.versions.node.split('.').map(Number);
const command = commands[process.argv[2]];
try {
  if (major < 22 || (major === 22 && minor < 19)) {
    throw new Error('This needs Node 22.19 or later. Run "nvm use" first.');
  }
  if (!command) {
    throw new Error(`Choose one of: ${Object.keys(commands).join(', ')}`);
  }
  command();
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
