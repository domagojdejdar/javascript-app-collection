/**
 * Draws of one list. Only revealMatch() ever answers with a match.
 */
import {
  nameKey,
  sameName,
  validateDrawName,
  validateGroupConfiguration,
  validateMinimumParticipants,
} from '../../src/shared/rules';
import type { Group } from '../../src/types';
import { drawMatches } from '../../src/utils/matching';
import { giveUpOldStepsOf } from './emails';
import type { Env } from './env';
import { empty, fail, invalid, json, readBody } from './http';
import type { ListRow } from './lists';
import { readGroups, readPeople, touch } from './setup';

/** Draws whose emails are not all sent must stay until they are */
const HAS_NO_WAITING_EMAILS = `id NOT IN (
  SELECT draw_id FROM deliveries WHERE status IN ('pending', 'sending'))`;

/** Deletes the oldest draws over the list's limit, never the current one */
export const trimDraws = (env: Env, listId: string) =>
  env.DB.prepare(
    `DELETE FROM draws WHERE list_id = ?1 AND ${HAS_NO_WAITING_EMAILS}
       AND id IS NOT (SELECT current_draw_id FROM lists WHERE id = ?1)
       AND id NOT IN (
         SELECT id FROM draws WHERE list_id = ?1
         ORDER BY created_at DESC, rowid DESC
         LIMIT (SELECT history_limit FROM lists WHERE id = ?1))`
  ).bind(listId);

/**
 * Every draw as JSON text, newest first. The database builds it, because
 * thousands of rows would take the Worker too much of its CPU time.
 */
export async function readDraws(env: Env, listId: string): Promise<string> {
  const { results } = await env.DB.prepare(
    `SELECT json_object(
       'id', id, 'name', name, 'version', version, 'timestamp', created_at,
       'groups', json(groups_json),
       'participants', json((
         SELECT json_group_array(json_object('id', person_id, 'name', name))
         FROM (SELECT person_id, name FROM assignments
               WHERE draw_id = draws.id ORDER BY position))),
       'assignments', json((
         SELECT json_group_array(json_object(
           'id', id, 'giverId', person_id,
           'revealed', json(iif(revealed_at IS NULL, 'false', 'true')),
           'revealedAt', revealed_at))
         FROM (SELECT id, person_id, revealed_at FROM assignments
               WHERE draw_id = draws.id ORDER BY position)))
     ) AS draw
     FROM draws WHERE list_id = ? ORDER BY created_at DESC, rowid DESC`
  )
    .bind(listId)
    .all<{ draw: string }>();
  return `[${results.map(({ draw }) => draw).join(',')}]`;
}

const setCurrent = (
  env: Env,
  listId: string,
  drawId: string | null,
  drawName: string
) =>
  env.DB.prepare(
    `UPDATE lists SET current_draw_id = ?, draw_name = ?, updated_at = ?
     WHERE id = ?`
  ).bind(drawId, drawName, Date.now(), listId);

const WAITING_EMAILS = `
  FROM deliveries JOIN draws ON draws.id = deliveries.draw_id
  JOIN sends ON sends.draw_id = draws.id AND sends.mode = 'live'
  WHERE draws.list_id = ?1 AND status = 'pending'`;

/**
 * No new draw while emails are leaving, and only on purpose if people
 * already know their match or would never get their email. Part of the
 * statements that save the draw, so no email can start in between.
 * ?1 list, ?2 name, ?3 confirmed.
 */
const MAY_DRAW = `
  NOT EXISTS (SELECT 1 FROM deliveries JOIN draws ON draws.id = draw_id
              WHERE draws.list_id = ?1 AND status = 'sending')
  AND (?3 = 'yes' OR (
    NOT EXISTS (SELECT 1 FROM emailed_versions
                WHERE list_id = ?1 AND name_key = ?2)
    AND NOT EXISTS (SELECT 1 ${WAITING_EMAILS})))`;

/** Says why a draw was refused */
async function explainRefusal(
  env: Env,
  listId: string,
  key: string
): Promise<Response> {
  const why = await env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM deliveries JOIN draws ON draws.id = draw_id
        WHERE draws.list_id = ?1 AND status = 'sending') AS running,
       (SELECT COUNT(*) FROM emailed_versions
        WHERE list_id = ?1 AND name_key = ?2) AS emailed,
       (SELECT COUNT(*) ${WAITING_EMAILS}) AS waiting`
  )
    .bind(listId, key)
    .first<{ running: number; emailed: number; waiting: number }>();
  if (why?.running) return fail(409, 'emails_running');
  if (why?.emailed || !why?.waiting) return fail(409, 'already_emailed');
  return json({ error: 'emails_waiting', params: { count: why.waiting } }, 409);
}

async function createDraw(
  request: Request,
  env: Env,
  list: ListRow
): Promise<Response> {
  const body = await readBody(request);
  const language = body?.language;
  if (!['en', 'de', 'hr'].includes(language as string)) {
    return fail(400, 'bad_request');
  }
  const [people, groups] = await Promise.all([
    readPeople(env, list.id),
    readGroups(env, list.id),
  ]);
  for (const check of [
    validateDrawName(list.draw_name),
    validateMinimumParticipants(people),
    validateGroupConfiguration(groups, people),
  ]) {
    if (!check.isValid) return invalid(check);
  }

  const matches = drawMatches(
    people.map((person) => person.id),
    groups
  );
  if (!matches) return invalid({ errorKey: 'errors.noValidDraw' });

  const id = crypto.randomUUID();
  const key = nameKey(list.draw_name);
  const assignments = people.map((person) => ({
    id: crypto.randomUUID(),
    person: person.id,
    name: person.name,
    email: person.email,
    receiver: matches.get(person.id),
  }));
  const confirmed = body?.confirmed === true ? 'yes' : 'no';
  await giveUpOldStepsOf(env, list.id);

  // One batch, so another draw at the same moment gets its own version
  const [, made] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO draw_versions SELECT ?1, ?2, 1 WHERE ${MAY_DRAW}
       ON CONFLICT DO UPDATE SET last_version = last_version + 1`
    ).bind(list.id, key, confirmed),
    env.DB.prepare(
      `INSERT INTO draws SELECT ?4, ?1, ?5, last_version, ?6, ?7, ?8
       FROM draw_versions WHERE list_id = ?1 AND name_key = ?2 AND ${MAY_DRAW}
       RETURNING id`
    ).bind(
      list.id,
      key,
      confirmed,
      id,
      list.draw_name,
      language,
      JSON.stringify(groups),
      Date.now()
    ),
    env.DB.prepare(
      `INSERT INTO assignments
       SELECT value ->> 'id', ?1, key, value ->> 'person', value ->> 'name',
         value ->> 'email', value ->> 'receiver', NULL
       FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM draws WHERE id = ?1)`
    ).bind(id, JSON.stringify(assignments)),
    // Emails of older draws that did not leave yet never will
    env.DB.prepare(
      `UPDATE deliveries SET status = 'cancelled'
       WHERE status = 'pending' AND EXISTS (SELECT 1 FROM draws WHERE id = ?2)
         AND draw_id IN (SELECT id FROM draws WHERE list_id = ?1 AND id <> ?2)`
    ).bind(list.id, id),
    env.DB.prepare(
      `UPDATE lists SET current_draw_id = ?2, updated_at = ?3
       WHERE id = ?1 AND EXISTS (SELECT 1 FROM draws WHERE id = ?2)`
    ).bind(list.id, id, Date.now()),
    trimDraws(env, list.id),
  ]);
  if (made.results.length === 0) {
    return explainRefusal(env, list.id, key);
  }
  return json({ id }, 201);
}

interface DrawRow {
  id: string;
  name: string;
  groups_json: string;
}

/** Sets the list up with the people, addresses and groups of an old draw */
async function restoreSetup(
  env: Env,
  list: ListRow,
  draw: DrawRow
): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT person_id AS id, name, email FROM assignments
     WHERE draw_id = ? ORDER BY position`
  )
    .bind(draw.id)
    .all<{ id: string; name: string; email: string }>();
  const withKey = <T extends { name: string }>(item: T) => ({
    ...item,
    key: nameKey(item.name),
  });
  const groups = JSON.stringify(
    (JSON.parse(draw.groups_json) as Group[]).map(withKey)
  );
  const forList = (sql: string) => env.DB.prepare(sql).bind(list.id);

  await env.DB.batch([
    forList('DELETE FROM groups WHERE list_id = ?'),
    forList('DELETE FROM people WHERE list_id = ?'),
    env.DB.prepare(
      `INSERT INTO people
       SELECT value ->> 'id', ?1, value ->> 'name', value ->> 'key',
         value ->> 'email', ?2 + key
       FROM json_each(?3)`
    ).bind(list.id, Date.now(), JSON.stringify(results.map(withKey))),
    env.DB.prepare(
      `INSERT INTO groups
       SELECT value ->> 'id', ?1, value ->> 'name', value ->> 'key',
         value ->> 'createdAt'
       FROM json_each(?2)`
    ).bind(list.id, groups),
    env.DB.prepare(
      `INSERT INTO group_members
       SELECT given.value ->> 'id', member.value
       FROM json_each(?) AS given,
         json_each(given.value, '$.participantIds') AS member`
    ).bind(groups),
    setCurrent(env, list.id, null, draw.name),
  ]);
  return empty();
}

/** Answers with one match if the giver's name is typed correctly */
async function revealMatch(
  request: Request,
  env: Env,
  drawId: string
): Promise<Response> {
  const body = await readBody(request);
  if (typeof body?.assignmentId !== 'string' || typeof body.name !== 'string') {
    return fail(400, 'bad_request');
  }
  const match = await env.DB.prepare(
    `SELECT giver.id, giver.name AS giver, receiver.name AS receiver
     FROM assignments AS giver JOIN assignments AS receiver
       ON receiver.draw_id = giver.draw_id
       AND receiver.person_id = giver.receiver_person_id
     WHERE giver.id = ? AND giver.draw_id = ?`
  )
    .bind(body.assignmentId, drawId)
    .first<{ id: string; giver: string; receiver: string }>();
  if (!match) return fail(404, 'not_found');
  if (!sameName(body.name, match.giver)) return json({ receiver: null });

  await env.DB.prepare('UPDATE assignments SET revealed_at = ? WHERE id = ?')
    .bind(Date.now(), match.id)
    .run();
  return json({ receiver: match.receiver });
}

/** Returns null if the call is not one of these */
export async function handleDraws(
  route: string,
  request: Request,
  env: Env,
  list: ListRow
): Promise<Response | null> {
  if (route === 'POST /draws') return createDraw(request, env, list);
  if (route === 'DELETE /draws') {
    await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM draws WHERE list_id = ?1 AND ${HAS_NO_WAITING_EMAILS}
           AND id IS NOT (SELECT current_draw_id FROM lists WHERE id = ?1)`
      ).bind(list.id),
      touch(env, list.id),
    ]);
    return empty();
  }
  if (route === 'DELETE /current-draw' || route === 'POST /start-fresh') {
    const name = route === 'POST /start-fresh' ? '' : list.draw_name;
    await setCurrent(env, list.id, null, name).run();
    return empty();
  }

  const [, drawId, action] =
    route.match(/^POST \/draws\/([\w-]+)\/(select|restore|reveal)$/) ?? [];
  if (!drawId) return null;
  const draw = await env.DB.prepare(
    'SELECT id, name, groups_json FROM draws WHERE id = ? AND list_id = ?'
  )
    .bind(drawId, list.id)
    .first<DrawRow>();
  if (!draw) return fail(404, 'not_found');

  if (action === 'restore') return restoreSetup(env, list, draw);
  if (action === 'reveal') return revealMatch(request, env, draw.id);
  await setCurrent(env, list.id, draw.id, draw.name).run();
  return empty();
}
