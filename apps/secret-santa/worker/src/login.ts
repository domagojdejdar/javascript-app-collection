/**
 * Signing in with a code sent by email
 */
import { cleanEmail } from '../../src/shared/email';
import { hmac } from './crypto';
import { isLocal, type Env } from './env';
import { clientIp } from './gate';
import { empty, fail, json, readBody } from './http';
import { takeLimit } from './limits';
import { deliver } from './mail/deliver';
import { loginCodeMail } from './mail/login-code';
import { startSession } from './sessions';
import { publicUser, toUser, type UserRow } from './users';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

/** Includes the user, so a code only works for the person it was sent to */
const hashCode = (env: Env, userId: string, code: string) =>
  hmac(env.APP_SECRET, `code:${userId}:${code}`);

function randomCode(): string {
  // Numbers above the last full million would make low codes more likely
  const limit = 4_294_000_000;
  const numbers = new Uint32Array(1);
  do crypto.getRandomValues(numbers);
  while (numbers[0] >= limit);
  return String(numbers[0] % 1_000_000).padStart(6, '0');
}

const findUser = (env: Env, email: string) =>
  env.DB.prepare('SELECT id, email, is_admin FROM users WHERE email = ?')
    .bind(email)
    .first<UserRow>();

async function addFirstAdmin(env: Env): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO users VALUES (?, ?, 1, ?)
     ON CONFLICT (email) DO UPDATE SET is_admin = 1`
  )
    .bind(crypto.randomUUID(), cleanEmail(env.ADMIN_EMAIL), Date.now())
    .run();
}

async function sendCode(
  env: Env,
  email: string,
  language: unknown
): Promise<void> {
  const now = Date.now();
  if (email === cleanEmail(env.ADMIN_EMAIL)) await addFirstAdmin(env);

  const user = await findUser(env, email);
  if (!user) return;
  // Printed instead of sent on the own computer, so there is no limit to keep.
  // This also keeps rescue mode usable when the online limits are used up.
  if (!isLocal(env)) {
    const perUser = `code:${user.id}`;
    if (!(await takeLimit(env.DB, perUser, 3, 15 * MINUTE, now))) return;
    if (!(await takeLimit(env.DB, 'codes', 50, DAY, now))) {
      console.error('Sign-in code not sent: daily limit reached');
      return;
    }
  }

  const code = randomCode();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_codes WHERE user_id = ?').bind(user.id),
    env.DB.prepare(
      `INSERT INTO login_codes (id, user_id, code_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      user.id,
      await hashCode(env, user.id, code),
      now + CODE_MINUTES * MINUTE * 1000,
      now
    ),
  ]);

  if (isLocal(env)) {
    // eslint-disable-next-line no-console
    console.log(`Sign-in code: ${code}`);
    return;
  }
  const [result] = await deliver(
    env,
    [loginCodeMail(user.email, code, language)],
    { ignoreCap: true }
  );
  if (result.status !== 'sent') {
    console.error(`Sign-in code not sent: ${result.status}, ${result.reason}`);
  }
}

/** The answer never says whether the address belongs to a user */
export async function requestCode(
  request: Request,
  env: Env,
  ctx: ExecutionContext
): Promise<Response> {
  const body = await readBody(request);
  const email = cleanEmail(body?.email);
  if (!body || !email) return fail(400, 'bad_request');

  const allowed = await takeLimit(
    env.DB,
    `ip:${clientIp(request)}`,
    10,
    HOUR,
    Date.now()
  );
  if (!allowed) return fail(429, 'too_many_attempts');

  // After the answer, so its timing gives nothing away either
  ctx.waitUntil(
    sendCode(env, email, body.language).catch((error: unknown) => {
      console.error(
        'Sign-in code not sent:',
        error instanceof Error ? error.name : ''
      );
    })
  );
  return empty();
}

/** Counts the attempt first, then uses the code up in a single statement */
async function useCode(
  env: Env,
  userId: string,
  code: string
): Promise<boolean> {
  const now = Date.now();
  const counted = await env.DB.prepare(
    `UPDATE login_codes SET attempts = attempts + 1
     WHERE user_id = ? AND used_at IS NULL AND expires_at > ? AND attempts < ?
     RETURNING id`
  )
    .bind(userId, now, MAX_ATTEMPTS)
    .first<string>('id');

  const used = await env.DB.prepare(
    `UPDATE login_codes SET used_at = ?
     WHERE id = ? AND used_at IS NULL AND code_hash = ?
     RETURNING id`
  )
    .bind(now, counted ?? '', await hashCode(env, userId, code))
    .first<string>('id');
  return used !== null;
}

async function removeExpired(env: Env): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_codes WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(
      now - DAY * 1000
    ),
  ]);
}

export async function signIn(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  if (!body) return fail(400, 'bad_request');

  const allowed = await takeLimit(
    env.DB,
    `sign-in:${clientIp(request)}`,
    30,
    HOUR,
    Date.now()
  );
  if (!allowed) return fail(429, 'too_many_attempts');

  const email = cleanEmail(body.email);
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!email || !/^\d{6}$/.test(code)) return fail(401, 'wrong_code');

  // The same work for strangers, so the timing does not reveal who is a user
  const user = await findUser(env, email);
  const isRight = await useCode(env, user?.id ?? 'nobody', code);
  if (!user || !isRight) return fail(401, 'wrong_code');

  await removeExpired(env);
  const { csrf, cookie } = await startSession(request, env, user.id);
  return json({ user: publicUser(toUser(user)), csrf }, 200, {
    'Set-Cookie': cookie,
  });
}
