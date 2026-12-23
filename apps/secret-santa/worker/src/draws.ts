/**
 * Draws of one list
 */
import type { Env } from './env';

/** Deletes the oldest draws over the list's limit, never the current one */
export const trimDraws = (env: Env, listId: string) =>
  env.DB.prepare(
    `DELETE FROM draws WHERE list_id = ?1
       AND id IS NOT (SELECT current_draw_id FROM lists WHERE id = ?1)
       AND id NOT IN (
         SELECT id FROM draws WHERE list_id = ?1
         ORDER BY created_at DESC, rowid DESC
         LIMIT (SELECT history_limit FROM lists WHERE id = ?1))`
  ).bind(listId);
