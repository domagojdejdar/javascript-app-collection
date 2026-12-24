/**
 * The commands from CLOUDFLARE_SETUP.md: setup, deploy, secrets, provider,
 * move-address, rescue and dev
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDatabaseProxy } from './database-proxy.mjs';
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

const folder = join(dirname(fileURLToPath(import.meta.url)), '..');
const inFolder = (name) => join(folder, name);
const LOCAL = inFolder('deploy.local.json');
const DEPLOY = 'wrangler.deploy.jsonc';
const RESCUE = 'wrangler.rescue.jsonc';
const MATCH = 'wrangler.match.jsonc';
const DATABASE = 'secret-santa';
const TYPED_SECRETS = [
  ['SHARED_PASSWORD', 'the password everyone types on the first screen'],
  ['ADMIN_EMAIL', 'your own address, for signing in as admin'],
  ['GMAIL_USER', 'the Gmail address that sends the emails'],
  ['GMAIL_APP_PASSWORD', 'its 16-character app password'],
];

const PROVIDERS = {
  mailjet: [
    ['MAILJET_KEY', 'the API key of your Mailjet account'],
    ['MAILJET_SECRET', 'its secret key'],
  ],
  brevo: [['BREVO_KEY', 'the API key of your Brevo account']],
};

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

/** Reads an answer from Wrangler. Its own error is shown if it fails. */
function ask(args, env = process.env) {
  const { stdout } = wrangler([...args, '--json'], {
    stdio: ['inherit', 'pipe', 'inherit'],
    encoding: 'utf8',
    env,
  });
  return JSON.parse(stdout);
}

/** Wrangler renews the token, which lasts about an hour */
function signInToken() {
  const KEEP_MS = 10 * 60 * 1000;
  let token = ask(['auth', 'token']).token;
  let readAt = Date.now();
  return () => {
    if (Date.now() - readAt > KEEP_MS) {
      token = ask(['auth', 'token']).token;
      readAt = Date.now();
    }
    return token;
  };
}

function writeDeployConfig() {
  const local = checkLocal(readJson(LOCAL));
  writePrivate(inFolder(DEPLOY), deployConfig(base(), local));
  return local;
}

/** Publishes the match page and remembers its address for the emails */
async function deployMatchPage() {
  const local = checkLocal(readJson(LOCAL));
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${local.accountId}/workers/subdomain`,
    { headers: { Authorization: `Bearer ${signInToken()()}` } }
  );
  const { result } = await response.json().catch(() => ({}));
  const matchUrl = matchUrlFrom(result?.subdomain);

  writePrivate(inFolder(MATCH), matchConfig(base(), local));
  run('npm', ['--prefix', '..', 'run', 'build:match']);
  wrangler(['deploy', '-c', MATCH]);
  writePrivate(LOCAL, { ...local, matchUrl });
}

async function deploy() {
  await deployMatchPage();
  writeDeployConfig();
  run('npm', ['--prefix', '..', 'run', 'build:full']);
  wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '-c', DEPLOY]);
  wrangler(['deploy', '-c', DEPLOY]);
}

function askForSecrets(list) {
  for (const [name, meaning] of list) {
    console.log(`\n${name}: ${meaning}`);
    wrangler(['secret', 'put', name, '-c', DEPLOY]);
  }
}

function secrets() {
  writeDeployConfig();
  // Nobody needs to know this one. Changing it asks everyone for the shared
  // password again and cancels codes that were not used yet.
  wrangler(['secret', 'put', 'APP_SECRET', '-c', DEPLOY], {
    input: randomBytes(32).toString('hex'),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  askForSecrets(TYPED_SECRETS);
}

const commands = {
  setup() {
    if (readJson(LOCAL)) {
      checkLocal(readJson(LOCAL));
      console.log('Already set up. Nothing was changed.');
      return;
    }
    const accountId = accountFrom(
      ask(['whoami']).accounts ?? [],
      process.env.CLOUDFLARE_ACCOUNT_ID
    );
    const env = { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId };
    // The list, because "d1 info" would read the local entry in wrangler.jsonc
    const findDatabase = () => databaseFrom(ask(['d1', 'list'], env), DATABASE);
    if (!findDatabase()) {
      wrangler(['d1', 'create', DATABASE, '--update-config=false'], { env });
    }
    writePrivate(
      LOCAL,
      checkLocal({ name: newName(), databaseId: findDatabase(), accountId })
    );
    console.log('\nDone. The private details are in deploy.local.json.');
  },

  deploy,
  secrets,

  provider() {
    const list = PROVIDERS[process.argv[3]];
    if (!list) {
      throw new Error('Choose one: npm run provider mailjet, or brevo');
    }
    writeDeployConfig();
    askForSecrets(list);
  },

  async dev() {
    run('npm', ['--prefix', '..', 'run', 'build:full']);
    run('npm', ['--prefix', '..', 'run', 'build:match']);
    wrangler(['d1', 'migrations', 'apply', 'DB', '--local']);
    const page = spawn(
      'npx',
      ['vite', 'preview', '--config', 'vite.match.config.ts'],
      { cwd: join(folder, '..'), stdio: 'inherit' }
    );
    const app = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1'], {
      cwd: folder,
      stdio: 'inherit',
    });
    // Ctrl+C reaches both. Wait for Wrangler, then make sure both stopped.
    process.on('SIGINT', () => undefined);
    await new Promise((resolve) => app.on('exit', resolve));
    page.kill();
  },

  async 'move-address'() {
    const local = startMove(checkLocal(readJson(LOCAL)));
    // Saved and shown first, so the old address is not lost if this stops
    writePrivate(LOCAL, local);
    const howToDelete = local.oldNames
      .map((name) => `  npx wrangler delete --name ${name} -c ${DEPLOY}`)
      .join('\n');
    console.log(`Old addresses, to delete after the move:\n${howToDelete}\n`);
    await deploy();
    secrets();
    writePrivate(LOCAL, { ...readJson(LOCAL), moving: false });
    console.log(
      '\nIf you use Mailjet or Brevo, enter their keys again: npm run provider mailjet, or brevo'
    );
    console.log(
      `\nThe app has moved. Check that the new address works, then delete the old one:\n${howToDelete}`
    );
  },

  async rescue() {
    if (!existsSync(inFolder('.dev.vars'))) {
      throw new Error(
        'Rescue mode needs .dev.vars. See "Rescue mode" in CLOUDFLARE_SETUP.md.'
      );
    }
    const local = checkLocal(readJson(LOCAL));
    if (!local.matchUrl) {
      throw new Error('Run "npm run deploy" once, so emails can link to it.');
    }
    run('npm', ['--prefix', '..', 'run', 'build:full']);
    const proxy = await startDatabaseProxy({
      target: `https://api.cloudflare.com/client/v4/accounts/${local.accountId}/d1/database/${local.databaseId}/query`,
      getToken: signInToken(),
    });
    writePrivate(inFolder(RESCUE), rescueConfig(base(), local, proxy.url));

    console.log('\nRescue mode uses the REAL data. Open http://127.0.0.1:8787');
    console.log('Sign-in codes appear below. Press Ctrl+C to stop.\n');
    const app = spawn(
      'npx',
      ['wrangler', 'dev', '-c', RESCUE, '--ip', '127.0.0.1', '--port', '8787'],
      { cwd: folder, stdio: 'inherit' }
    );
    // Ctrl+C reaches Wrangler too. Wait for it, then stop the proxy.
    process.on('SIGINT', () => undefined);
    await new Promise((resolve) => app.on('exit', resolve));
    proxy.close();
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
  await command();
} catch (error) {
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
