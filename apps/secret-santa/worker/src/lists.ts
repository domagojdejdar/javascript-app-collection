/**
 * Saved lists. Everything in a list is only reachable through its owner.
 */
import {
  nameKey,
  normalizeName,
  validateListName,
} from '../../src/shared/rules';
import { DEFAULT_THEME, isTheme, type ThemeId } from '../../src/shared/themes';
import { handleDraws, readDraws } from './draws';
import { handleEmails } from './emails';
import type { Env } from './env';
import { empty, fail, invalid, json, jsonText, readBody } from './http';
import type { Session } from './sessions';
import { handleSetup, readGroups, readMeta, readPeople } from './setup';

const MAX_LISTS = 50;

export interface ListRow {
  id: string;
  name: string;
  draw_name: string;
  current_draw_id: string | null;
  history_limit: number;
  theme: string;
}

/** Finds a list by its ID and owner together */
export function requireList(
  env: Env,
  userId: string,
  listId: string
): Promise<ListRow | null> {
  return env.DB.prepare(
    `SELECT id, name, draw_name, current_draw_id, history_limit, theme
     FROM lists WHERE id = ? AND user_id = ?`
  )
    .bind(listId, userId)
    .first<ListRow>();
}

const nameTaken = () => invalid({ errorKey: 'lists.nameTaken' });

async function showLists(env: Env, userId: string): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, updated_at AS updatedAt,
       (SELECT COUNT(*) FROM people WHERE list_id = lists.id) AS peopleCount
     FROM lists WHERE user_id = ? ORDER BY updated_at DESC, name_key`
  )
    .bind(userId)
    .all();
  return json({ lists: results });
}

async function createList(
  env: Env,
  userId: string,
  name: string,
  theme: ThemeId
): Promise<Response> {
  const id = crypto.randomUUID();
  const now = Date.now();
  // The limit is part of the statement, so simultaneous calls cannot pass it.
  // CAST, because Cloudflare's database API may turn numbers into text.
  const created = await env.DB.prepare(
    `INSERT INTO lists
       (id, user_id, name, name_key, draw_name, created_at, updated_at, theme)
     SELECT ?1, ?2, ?3, ?4, ?3, ?5, ?5, ?7
     WHERE (SELECT COUNT(*) FROM lists WHERE user_id = ?2) < CAST(?6 AS INTEGER)
     ON CONFLICT DO NOTHING RETURNING id`
  )
    .bind(id, userId, normalizeName(name), nameKey(name), now, MAX_LISTS, theme)
    .first();
  if (created) return json({ id }, 201);

  const isTaken = await env.DB.prepare(
    'SELECT 1 FROM lists WHERE user_id = ? AND name_key = ?'
  )
    .bind(userId, nameKey(name))
    .first();
  return isTaken
    ? nameTaken()
    : invalid({ errorKey: 'lists.tooMany', errorParams: { max: MAX_LISTS } });
}

async function renameList(
  env: Env,
  list: ListRow,
  name: string
): Promise<Response> {
  const renamed = await env.DB.prepare(
    `UPDATE OR IGNORE lists SET name = ?, name_key = ?, updated_at = ?
     WHERE id = ? RETURNING id`
  )
    .bind(normalizeName(name), nameKey(name), Date.now(), list.id)
    .first();
  return renamed ? empty() : nameTaken();
}

/** Everything the browser shows for one list */
async function showList(env: Env, list: ListRow): Promise<Response> {
  const [meta, participants, groups, draws] = await Promise.all([
    readMeta(env, list.id, list.draw_name),
    readPeople(env, list.id),
    readGroups(env, list.id),
    readDraws(env, list.id),
  ]);
  const rest = JSON.stringify({
    meta: { ...meta, theme: list.theme },
    participants,
    groups,
    currentDrawId: list.current_draw_id,
    historyLimit: list.history_limit,
  });
  // The draws are JSON text already
  return jsonText(`${rest.slice(0, -1)},"draws":${draws}}`);
}

async function setTheme(
  request: Request,
  env: Env,
  listId: string
): Promise<Response> {
  const theme = (await readBody(request))?.theme;
  if (!isTheme(theme)) return fail(400, 'bad_request');
  await env.DB.prepare('UPDATE lists SET theme = ? WHERE id = ?')
    .bind(theme, listId)
    .run();
  return empty();
}

/** Returns null if the call is not about lists */
export async function handleLists(
  request: Request,
  env: Env,
  session: Session,
  ctx: ExecutionContext
): Promise<Response | null> {
  const { method } = request;
  const { pathname } = new URL(request.url);
  const userId = session.user.id;
  const match = pathname.match(/^\/api\/lists(?:\/([\w-]+)(\/.+)?)?$/);
  if (!match) return null;
  const [, listId, rest] = match;

  if (!listId && method === 'GET') return showLists(env, userId);

  const list = listId ? await requireList(env, userId, listId) : null;
  if (listId && !list) return fail(404, 'not_found');

  if (list && !rest && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM lists WHERE id = ?').bind(list.id).run();
    return empty();
  }
  if (!rest && method === (list ? 'PUT' : 'POST')) {
    const { name, theme = DEFAULT_THEME } = (await readBody(request)) ?? {};
    if (typeof name !== 'string' || !isTheme(theme)) {
      return fail(400, 'bad_request');
    }
    const check = validateListName(name);
    if (!check.isValid) return invalid(check);
    return list
      ? renameList(env, list, name)
      : createList(env, userId, name, theme);
  }
  if (!list) return null;
  if (!rest && method === 'GET') return showList(env, list);
  const route = `${method} ${rest}`;
  if (route === 'PUT /theme') return setTheme(request, env, list.id);
  return (
    (await handleSetup(route, request, env, list)) ??
    (await handleEmails(route, request, env, list, session.user.email, ctx)) ??
    (await handleDraws(route, request, env, list))
  );
}
