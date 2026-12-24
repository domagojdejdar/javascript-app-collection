/**
 * Emails of one draw. The browser asks for one small step at a time, so
 * each stays within the free plan's limits.
 */
import { DEFAULT_THEME, isTheme } from '../../src/shared/themes';
import type { MatchLink } from '../../src/shared/match-link';
import { cleanEmail } from '../../src/shared/email';
import { nameKey } from '../../src/shared/rules';
import { isLocal, type Env } from './env';
import { empty, fail, invalid, json, readBody } from './http';
import type { ListRow } from './lists';
import { deliver } from './mail/deliver';
import { matchMail } from './mail/match-mail';
import type { Mail, MailResult } from './mail/message';
import { readEmailMode, type EmailMode } from './settings';

export type DeliveryStatus =
  | 'pending'
  | 'sending'
  | 'sent'
  | 'logged'
  | 'failed'
  | 'unknown'
  | 'cancelled';

/** The free plan allows 10 ms of CPU. Sending 3 emails for real took 13. */
const STEP_SIZE = 3;
/** Longer than any provider may take */
export const GIVE_UP_AFTER_MS = 2 * 60 * 1000;

interface DrawRow {
  id: string;
  name: string;
  version: number;
  language: MatchLink['language'];
}

/** The last draw of the list, unless a later version was already emailed */
const IS_NEWEST = `
  draws.id = (SELECT id FROM draws WHERE list_id = ?1
              ORDER BY created_at DESC, rowid DESC LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM emailed_versions
                  WHERE list_id = ?1 AND name_key = ?3
                    AND version > draws.version)`;

async function isNewest(
  env: Env,
  listId: string,
  draw: DrawRow
): Promise<boolean> {
  const found = await env.DB.prepare(
    `SELECT 1 FROM draws WHERE id = ?2 AND ${IS_NEWEST}`
  )
    .bind(listId, draw.id, nameKey(draw.name))
    .first();
  return found !== null;
}

const readSend = (env: Env, drawId: string) =>
  env.DB.prepare('SELECT mode, reply_to FROM sends WHERE draw_id = ?')
    .bind(drawId)
    .first<{ mode: EmailMode; reply_to: string }>();

/** Remembers that people know their match, also after the draw is deleted */
const rememberEmailed = (env: Env, draw: DrawRow) =>
  env.DB.prepare(
    `INSERT INTO emailed_versions
     SELECT draws.list_id, ?2, draws.version
     FROM draws JOIN sends ON sends.draw_id = draws.id AND sends.mode = 'live'
     WHERE draws.id = ?1 AND EXISTS (
       SELECT 1 FROM deliveries
       WHERE draw_id = ?1 AND status IN ('sent', 'unknown'))
     ON CONFLICT DO NOTHING`
  ).bind(draw.id, nameKey(draw.name));

/** A step that never finished may have sent its emails */
async function giveUpOldSteps(env: Env, draw: DrawRow): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE deliveries
     SET claim = NULL, reason = 'no answer', status = iif(
       (SELECT mode FROM sends WHERE draw_id = ?1) = 'live',
       'unknown', 'pending')
     WHERE draw_id = ?1 AND status = 'sending' AND claimed_at < ?2`
    ).bind(draw.id, Date.now() - GIVE_UP_AFTER_MS),
    rememberEmailed(env, draw),
  ]);
}

/** The same for every draw of a list */
export async function giveUpOldStepsOf(
  env: Env,
  listId: string
): Promise<void> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, version, language FROM draws
     WHERE list_id = ? AND id IN (
       SELECT draw_id FROM deliveries WHERE status = 'sending')`
  )
    .bind(listId)
    .all<DrawRow>();
  for (const draw of results) await giveUpOldSteps(env, draw);
}

async function startSending(
  request: Request,
  env: Env,
  listId: string,
  draw: DrawRow,
  replyTo: string
): Promise<Response> {
  if (!env.MATCH_PAGE_URL) return fail(500, 'not_configured');
  const mode = (await readBody(request))?.mode;
  if (mode !== 'log' && mode !== 'live') return fail(400, 'bad_request');
  // The host confirmed one mode, so nothing may happen in the other one
  if (mode !== (await readEmailMode(env))) return fail(409, 'mode_changed');
  if ((await readSend(env, draw.id))?.mode === 'live') {
    return fail(409, 'already_sent');
  }
  // Only logged emails are replaced. If another tab started a moment ago,
  // the last two statements change nothing.
  // The draw must still be the newest when this is saved.
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM deliveries WHERE draw_id = ?1 AND EXISTS (
         SELECT 1 FROM sends WHERE draw_id = ?1 AND mode = 'log')`
    ).bind(draw.id),
    env.DB.prepare("DELETE FROM sends WHERE draw_id = ? AND mode = 'log'").bind(
      draw.id
    ),
    env.DB.prepare(
      `INSERT INTO sends (draw_id, mode, reply_to, started_at)
       SELECT id, ?4, ?5, ?6 FROM draws WHERE id = ?2 AND ${IS_NEWEST}
       ON CONFLICT DO NOTHING`
    ).bind(listId, draw.id, nameKey(draw.name), mode, replyTo, Date.now()),
    env.DB.prepare(
      `INSERT INTO deliveries (assignment_id, draw_id, status)
       SELECT id, draw_id, 'pending' FROM assignments
       WHERE draw_id = ?1 AND EXISTS (SELECT 1 FROM sends WHERE draw_id = ?1)
       ON CONFLICT DO NOTHING`
    ).bind(draw.id),
  ]);
  return (await readSend(env, draw.id)) ? empty() : fail(409, 'not_newest');
}

const NEW_STATUS: Record<MailResult['status'], DeliveryStatus> = {
  sent: 'sent',
  rejected: 'failed',
  unknown: 'unknown',
  quota: 'pending',
  unavailable: 'pending',
};

interface ClaimedRow {
  id: string;
  email: string;
  giver: string;
  receiver: string;
}

async function sendClaimed(
  env: Env,
  listId: string,
  draw: DrawRow,
  claim: string
): Promise<'quota' | 'unavailable' | null> {
  const send = await readSend(env, draw.id);
  const { results: rows } = await env.DB.prepare(
    `SELECT giver.id, giver.email, giver.name AS giver,
       receiver.name AS receiver
     FROM deliveries
     JOIN assignments AS giver ON giver.id = deliveries.assignment_id
     JOIN assignments AS receiver ON receiver.draw_id = giver.draw_id
       AND receiver.person_id = giver.receiver_person_id
     WHERE deliveries.draw_id = ? AND deliveries.claim = ?
     ORDER BY giver.position`
  )
    .bind(draw.id, claim)
    .all<ClaimedRow>();
  if (!send || rows.length === 0) return null;

  const earlier = await env.DB.prepare(
    `SELECT 1 FROM emailed_versions
     WHERE list_id = ? AND name_key = ? AND version < CAST(? AS INTEGER)`
  )
    .bind(listId, nameKey(draw.name), draw.version)
    .first();
  const theme = await env.DB.prepare('SELECT theme FROM lists WHERE id = ?')
    .bind(listId)
    .first('theme');
  const mails = rows.map(({ email, giver, receiver }) =>
    matchMail({
      to: email,
      replyTo: send.reply_to,
      link: {
        giver,
        receiver,
        draw: draw.name,
        version: draw.version,
        language: draw.language,
      },
      pageUrl: env.MATCH_PAGE_URL,
      theme: isTheme(theme) ? theme : DEFAULT_THEME,
      replacesEarlier: earlier !== null,
    })
  );

  const save = (
    row: ClaimedRow,
    status: DeliveryStatus,
    result: { provider?: string; reason?: string },
    mail?: Mail
  ) =>
    env.DB.prepare(
      `UPDATE deliveries SET status = ?, claim = NULL, provider = ?,
         reason = ?, message_json = ?
       WHERE assignment_id = ? AND claim = ?`
    ).bind(
      status,
      result.provider ?? null,
      result.reason ?? null,
      mail ? JSON.stringify({ subject: mail.subject, text: mail.text }) : null,
      row.id,
      claim
    );

  if (send.mode === 'log') {
    await env.DB.batch(rows.map((row, i) => save(row, 'logged', {}, mails[i])));
    if (isLocal(env)) {
      for (const { to, subject, text } of mails) {
        // eslint-disable-next-line no-console
        console.log(`Logged email to ${to}\n${subject}\n\n${text}`);
      }
    }
    return null;
  }

  const results = await deliver(env, mails);
  await env.DB.batch([
    ...rows.map((row, i) =>
      save(row, NEW_STATUS[results[i].status], results[i])
    ),
    rememberEmailed(env, draw),
  ]);
  const waiting = results.map(({ status }) => status);
  // One address that has to wait does not hold up the others
  if (!waiting.every((s) => s === 'quota' || s === 'unavailable')) return null;
  return waiting.includes('unavailable') ? 'unavailable' : 'quota';
}

const findDraw = (env: Env, listId: string, drawId: string) =>
  env.DB.prepare(
    'SELECT id, name, version, language FROM draws WHERE id = ? AND list_id = ?'
  )
    .bind(drawId, listId)
    .first<DrawRow>();

/** Sends up to five emails and says how many are left */
export async function sendNext(
  env: Env,
  listId: string,
  drawId: string
): Promise<Response> {
  const draw = await findDraw(env, listId, drawId);
  if (!draw) return fail(404, 'not_found');
  await giveUpOldSteps(env, draw);

  // Taken in one statement, so no other step or redraw comes in between
  const claim = crypto.randomUUID();
  await env.DB.prepare(
    `UPDATE deliveries SET status = 'sending', claim = ?4, claimed_at = ?5
     WHERE assignment_id IN (
       SELECT deliveries.assignment_id FROM deliveries
       JOIN assignments ON assignments.id = deliveries.assignment_id
       JOIN draws ON draws.id = deliveries.draw_id
       WHERE draws.id = ?2 AND deliveries.status = 'pending' AND ${IS_NEWEST}
       ORDER BY deliveries.reason IS NOT NULL, assignments.position
       LIMIT ${STEP_SIZE})`
  )
    .bind(listId, draw.id, nameKey(draw.name), claim, Date.now())
    .run();
  const stopped = await sendClaimed(env, listId, draw, claim);

  const { results } = await env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM deliveries
     WHERE draw_id = ? GROUP BY status`
  )
    .bind(draw.id)
    .all<{ status: DeliveryStatus; n: number }>();
  const counts = Object.fromEntries(results.map((r) => [r.status, r.n]));
  return json({ counts, stopped });
}

async function showDeliveries(
  env: Env,
  listId: string,
  draw: DrawRow
): Promise<Response> {
  await giveUpOldSteps(env, draw);
  const [send, newest, { results: people }] = await Promise.all([
    readSend(env, draw.id),
    isNewest(env, listId, draw),
    env.DB.prepare(
      `SELECT assignments.id AS assignmentId, assignments.name,
         assignments.email, status, reason,
         -- The address in the list by now, null if the person was removed
         people.email AS listed
       FROM assignments
       LEFT JOIN people ON people.id = assignments.person_id
       LEFT JOIN deliveries ON deliveries.assignment_id = assignments.id
       WHERE assignments.draw_id = ? ORDER BY position`
    )
      .bind(draw.id)
      .all(),
  ]);
  return json({ mode: send?.mode ?? null, isNewest: newest, people });
}

/** Changes where one email goes. The name and the match stay. */
async function correctAddress(
  request: Request,
  env: Env,
  listId: string,
  draw: DrawRow,
  assignmentId: string
): Promise<Response> {
  const body = await readBody(request);
  if (!body || typeof body.updatePerson !== 'boolean') {
    return fail(400, 'bad_request');
  }
  const email = cleanEmail(body.email);
  if (!email) return invalid({ errorKey: 'errors.emailInvalid' });
  await giveUpOldSteps(env, draw);

  const changed = await env.DB.prepare(
    `UPDATE assignments SET email = ?1
     WHERE id = ?2 AND draw_id = ?3
       AND NOT EXISTS (SELECT 1 FROM assignments AS other
                       WHERE other.draw_id = ?3 AND other.id <> ?2
                         AND other.email = ?1 COLLATE NOCASE)
       AND NOT EXISTS (SELECT 1 FROM deliveries
                       WHERE assignment_id = ?2 AND status = 'sending')
     RETURNING person_id`
  )
    .bind(email, assignmentId, draw.id)
    .first<string>('person_id');
  if (!changed) {
    const row = await env.DB.prepare(
      `SELECT (SELECT status FROM deliveries WHERE assignment_id = ?1) AS status
       FROM assignments WHERE id = ?1 AND draw_id = ?2`
    )
      .bind(assignmentId, draw.id)
      .first<{ status: DeliveryStatus | null }>();
    if (!row) return fail(404, 'not_found');
    return row.status === 'sending'
      ? fail(409, 'emails_running')
      : invalid({ errorKey: 'errors.emailTaken' });
  }

  // Not possible if the person is gone or someone new has this address
  const person = body.updatePerson
    ? await env.DB.prepare(
        `UPDATE OR IGNORE people SET email = ? WHERE id = ? AND list_id = ?
         RETURNING id`
      )
        .bind(email, changed, listId)
        .first()
    : null;
  return json({ personUpdated: person !== null });
}

/** Only ever because the host asked for it */
async function resend(
  request: Request,
  env: Env,
  listId: string,
  draw: DrawRow
): Promise<Response> {
  const assignmentId = (await readBody(request))?.assignmentId;
  if (typeof assignmentId !== 'string') return fail(400, 'bad_request');
  const waiting = await env.DB.prepare(
    `UPDATE deliveries SET status = 'pending', reason = NULL
     WHERE assignment_id = ?4 AND draw_id = ?2
       AND status IN ('sent', 'failed', 'unknown')
       AND EXISTS (SELECT 1 FROM draws WHERE id = ?2 AND ${IS_NEWEST})
     RETURNING assignment_id`
  )
    .bind(listId, draw.id, nameKey(draw.name), assignmentId)
    .first();
  return waiting ? empty() : fail(409, 'cannot_resend');
}

/** Returns null if the call is not one of these */
export async function handleEmails(
  route: string,
  request: Request,
  env: Env,
  list: ListRow,
  hostEmail: string,
  ctx: ExecutionContext
): Promise<Response | null> {
  const [, method, drawId, action] =
    route.match(
      /^(GET|POST|PUT) \/draws\/([\w-]+)\/((?:send|deliveries|addresses|resend)(?:\/.+)?)$/
    ) ?? [];
  if (!drawId) return null;
  const draw = await findDraw(env, list.id, drawId);
  if (!draw) return fail(404, 'not_found');

  const call = `${method} ${action}`;
  if (call === 'POST send') {
    return startSending(request, env, list.id, draw, hostEmail);
  }
  if (call === 'POST send/next') {
    const step = sendNext(env, list.id, draw.id);
    // The result must be saved even if the browser is closed meanwhile
    ctx.waitUntil(step.catch(() => undefined));
    return step;
  }
  if (call === 'POST resend') return resend(request, env, list.id, draw);
  if (call === 'GET deliveries') return showDeliveries(env, list.id, draw);

  const [, correctedId] = call.match(/^PUT addresses\/([\w-]+)$/) ?? [];
  if (correctedId) {
    return correctAddress(request, env, list.id, draw, correctedId);
  }

  const [, assignmentId] =
    call.match(/^GET deliveries\/([\w-]+)\/message$/) ?? [];
  if (!assignmentId) return null;
  const message = await env.DB.prepare(
    `SELECT message_json FROM deliveries
     WHERE assignment_id = ? AND draw_id = ?`
  )
    .bind(assignmentId, draw.id)
    .first<string>('message_json');
  return message ? json(JSON.parse(message)) : fail(404, 'not_found');
}
