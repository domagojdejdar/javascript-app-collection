/**
 * People, groups and settings of one list
 */
import { cleanEmail } from '../../src/shared/email';
import {
  MAX_PARTICIPANTS,
  nameKey,
  normalizeName,
  validateDrawName,
  validateGroupName,
  validateParticipantName,
} from '../../src/shared/rules';
import { trimDraws } from './draws';
import type { Env } from './env';
import { empty, fail, invalid, json, readBody } from './http';
import type { ListRow } from './lists';

const MAX_GROUPS = 50;

const PERSON = 'id, name, email, created_at AS createdAt';

/** Moves the list to the top of the overview */
export const touch = (env: Env, listId: string) =>
  env.DB.prepare('UPDATE lists SET updated_at = ? WHERE id = ?').bind(
    Date.now(),
    listId
  );

export const removeEmptyGroups = (env: Env, listId: string) =>
  env.DB.prepare(
    `DELETE FROM groups WHERE list_id = ?
       AND id NOT IN (SELECT group_id FROM group_members)`
  ).bind(listId);

/** Name of the draw being set up, and the last version drawn under it */
export async function readMeta(env: Env, listId: string, name: string) {
  const lastVersion = await env.DB.prepare(
    'SELECT last_version FROM draw_versions WHERE list_id = ? AND name_key = ?'
  )
    .bind(listId, nameKey(name))
    .first<number>('last_version');
  return { name, lastVersion: lastVersion ?? 0 };
}

/** Adds a person, or changes the one with the given ID */
async function savePerson(
  request: Request,
  env: Env,
  listId: string,
  personId?: string
): Promise<Response> {
  const body = await readBody(request);
  if (typeof body?.name !== 'string' || typeof body.email !== 'string') {
    return fail(400, 'bad_request');
  }
  const check = validateParticipantName(body.name);
  if (!check.isValid) return invalid(check);
  const email = cleanEmail(body.email);
  if (!email) return invalid({ errorKey: 'errors.emailInvalid' });

  const name = normalizeName(body.name);
  const key = nameKey(name);
  const statement = personId
    ? env.DB.prepare(
        `UPDATE OR IGNORE people SET name = ?, name_key = ?, email = ?
         WHERE id = ? AND list_id = ? RETURNING ${PERSON}`
      ).bind(name, key, email, personId, listId)
    : env.DB.prepare(
        `INSERT INTO people SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT COUNT(*) FROM people WHERE list_id = ?2) < CAST(?7 AS INTEGER)
         ON CONFLICT DO NOTHING RETURNING ${PERSON}`
      ).bind(
        crypto.randomUUID(),
        listId,
        name,
        key,
        email,
        Date.now(),
        MAX_PARTICIPANTS
      );
  const [saved] = await env.DB.batch([statement, touch(env, listId)]);
  if (saved.results.length > 0) {
    return json({ person: saved.results[0] }, personId ? 200 : 201);
  }

  // Find out which rule stopped it
  const { results } = await env.DB.prepare(
    `SELECT id, name_key, email FROM people
     WHERE list_id = ?1 AND (id = ?2 OR name_key = ?3 OR email = ?4)`
  )
    .bind(listId, personId ?? '', key, email)
    .all<{ id: string; name_key: string; email: string }>();
  if (personId && !results.some((row) => row.id === personId)) {
    return fail(404, 'not_found');
  }
  const others = results.filter((row) => row.id !== personId);
  if (others.some((row) => row.name_key === key)) {
    return invalid({ errorKey: 'errors.nameTaken' });
  }
  if (others.length > 0) return invalid({ errorKey: 'errors.emailTaken' });
  return invalid({
    errorKey: 'errors.tooManyPeople',
    errorParams: { max: MAX_PARTICIPANTS },
  });
}

/** Removes one person, or everybody */
async function removePeople(
  env: Env,
  listId: string,
  personId?: string
): Promise<Response> {
  const [removed] = await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM people WHERE list_id = ?1 AND (?2 IS NULL OR id = ?2)
       RETURNING id`
    ).bind(listId, personId ?? null),
    personId
      ? removeEmptyGroups(env, listId)
      : env.DB.prepare('DELETE FROM groups WHERE list_id = ?').bind(listId),
    touch(env, listId),
  ]);
  return personId && removed.results.length === 0
    ? fail(404, 'not_found')
    : empty();
}

async function createGroup(
  request: Request,
  env: Env,
  listId: string
): Promise<Response> {
  const name = (await readBody(request))?.name;
  if (typeof name !== 'string') return fail(400, 'bad_request');
  const check = validateGroupName(name);
  if (!check.isValid) return invalid(check);

  const group = {
    id: crypto.randomUUID(),
    name: normalizeName(name),
    participantIds: [],
    createdAt: Date.now(),
  };
  const [created] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO groups SELECT ?1, ?2, ?3, ?4, ?5
       WHERE (SELECT COUNT(*) FROM groups WHERE list_id = ?2) < CAST(?6 AS INTEGER)
       ON CONFLICT DO NOTHING RETURNING id`
    ).bind(
      group.id,
      listId,
      group.name,
      nameKey(name),
      group.createdAt,
      MAX_GROUPS
    ),
    touch(env, listId),
  ]);
  if (created.results.length > 0) return json({ group }, 201);

  const isTaken = await env.DB.prepare(
    'SELECT 1 FROM groups WHERE list_id = ? AND name_key = ?'
  )
    .bind(listId, nameKey(name))
    .first();
  return isTaken
    ? invalid({ errorKey: 'errors.groupNameTaken' })
    : invalid({
        errorKey: 'errors.tooManyGroups',
        errorParams: { max: MAX_GROUPS },
      });
}

/**
 * Adds or removes one member. The browser never sends the whole group, so
 * changes made at the same time cannot undo each other.
 */
async function changeMember(
  env: Env,
  listId: string,
  groupId: string,
  personId: string,
  isMember: boolean
): Promise<Response> {
  const found = await env.DB.prepare(
    `SELECT 1 FROM groups, people WHERE groups.id = ?1 AND groups.list_id = ?3
       AND people.id = ?2 AND people.list_id = ?3`
  )
    .bind(groupId, personId, listId)
    .first();
  if (!found) return fail(404, 'not_found');

  await env.DB.batch([
    ...(isMember
      ? [
          env.DB.prepare(
            `INSERT INTO group_members SELECT groups.id, people.id
             FROM groups, people WHERE groups.id = ? AND people.id = ?
             ON CONFLICT DO NOTHING`
          ).bind(groupId, personId),
        ]
      : [
          env.DB.prepare(
            'DELETE FROM group_members WHERE group_id = ? AND person_id = ?'
          ).bind(groupId, personId),
          env.DB.prepare(
            `DELETE FROM groups WHERE id = ?1
               AND NOT EXISTS (SELECT 1 FROM group_members WHERE group_id = ?1)`
          ).bind(groupId),
        ]),
    touch(env, listId),
  ]);
  return empty();
}

async function removeGroup(
  env: Env,
  listId: string,
  groupId: string
): Promise<Response> {
  const [removed] = await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM groups WHERE id = ? AND list_id = ? RETURNING id'
    ).bind(groupId, listId),
    touch(env, listId),
  ]);
  return removed.results.length > 0 ? empty() : fail(404, 'not_found');
}

async function setDrawName(
  request: Request,
  env: Env,
  listId: string
): Promise<Response> {
  const given = (await readBody(request))?.name;
  if (typeof given !== 'string') return fail(400, 'bad_request');
  const check = validateDrawName(given);
  if (!check.isValid) return invalid(check);

  const name = normalizeName(given);
  await env.DB.prepare(
    'UPDATE lists SET draw_name = ?, updated_at = ? WHERE id = ?'
  )
    .bind(name, Date.now(), listId)
    .run();
  return json(await readMeta(env, listId, name));
}

async function setHistoryLimit(
  request: Request,
  env: Env,
  listId: string
): Promise<Response> {
  const count = (await readBody(request))?.count;
  if (!Number.isInteger(count) || Number(count) < 1 || Number(count) > 50) {
    return fail(400, 'bad_request');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE lists SET history_limit = ? WHERE id = ?').bind(
      count,
      listId
    ),
    trimDraws(env, listId),
  ]);
  return empty();
}

export async function readPeople(env: Env, listId: string) {
  const { results } = await env.DB.prepare(
    `SELECT ${PERSON} FROM people WHERE list_id = ? ORDER BY created_at, rowid`
  )
    .bind(listId)
    .all<{ id: string; name: string; email: string; createdAt: number }>();
  return results;
}

export async function readGroups(env: Env, listId: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, name, created_at AS createdAt,
       (SELECT json_group_array(person_id) FROM group_members
        WHERE group_id = groups.id) AS members
     FROM groups WHERE list_id = ? ORDER BY created_at, rowid`
  )
    .bind(listId)
    .all<{ id: string; name: string; createdAt: number; members: string }>();
  return results.map(({ members, ...group }) => ({
    ...group,
    participantIds: JSON.parse(members) as string[],
  }));
}

/** Returns null if the call is not one of these */
export async function handleSetup(
  route: string,
  request: Request,
  env: Env,
  list: ListRow
): Promise<Response | null> {
  if (route === 'POST /people') return savePerson(request, env, list.id);
  if (route === 'DELETE /people') return removePeople(env, list.id);
  if (route === 'POST /groups') return createGroup(request, env, list.id);
  if (route === 'PUT /draw-name') return setDrawName(request, env, list.id);
  if (route === 'PUT /history-limit') {
    return setHistoryLimit(request, env, list.id);
  }

  const [, method, groupId, personId] =
    route.match(/^(PUT|DELETE) \/groups\/([\w-]+)\/members\/([\w-]+)$/) ?? [];
  if (method) {
    return changeMember(env, list.id, groupId, personId, method === 'PUT');
  }

  const [, action, id] =
    route.match(/^((?:PUT|DELETE) \/(?:people|groups))\/([\w-]+)$/) ?? [];
  if (action === 'PUT /people') return savePerson(request, env, list.id, id);
  if (action === 'DELETE /people') return removePeople(env, list.id, id);
  if (action === 'DELETE /groups') return removeGroup(env, list.id, id);
  return null;
}
