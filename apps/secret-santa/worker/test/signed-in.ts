import { env } from 'cloudflare:workers';
import { startSession } from '../src/sessions';
import { call, ORIGIN, passGate, type CallOptions } from './helpers';

export interface Client {
  userId: string;
  get(path: string): Promise<Response>;
  post(path: string, body?: unknown): Promise<Response>;
  put(path: string, body?: unknown): Promise<Response>;
  del(path: string): Promise<Response>;
}

/** Adds the user if needed and returns calls with their cookies and token */
export async function signInAs(email: string, isAdmin = 0): Promise<Client> {
  await env.DB.prepare(
    'INSERT INTO users VALUES (?, ?, ?, 1) ON CONFLICT (email) DO NOTHING'
  )
    .bind(crypto.randomUUID(), email, isAdmin)
    .run();
  const userId = (await env.DB.prepare('SELECT id FROM users WHERE email = ?')
    .bind(email)
    .first<string>('id'))!;
  const { csrf, cookie } = await startSession(new Request(ORIGIN), env, userId);
  const cookies = [await passGate(), cookie.split(';')[0]];
  const send = (method: string) => (path: string, body?: unknown) => {
    const options: CallOptions = {
      method,
      body,
      cookies,
      headers: { 'X-CSRF-Token': csrf },
    };
    return call(path, options);
  };
  return {
    userId,
    get: send('GET'),
    post: send('POST'),
    put: send('PUT'),
    del: send('DELETE'),
  };
}

/** Creates a list and returns its path */
export async function newList(client: Client, name = 'Office') {
  const response = await client.post('/api/lists', { name });
  const { id } = await response.json<{ id: string }>();
  return `/api/lists/${id}`;
}

/** Puts exactly these people into a group */
export async function setMembers(groupPath: string, ids: string[]) {
  const groupId = groupPath.split('/').pop();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM group_members WHERE group_id = ?').bind(
      groupId
    ),
    env.DB.prepare(
      'INSERT INTO group_members SELECT ?, value FROM json_each(?)'
    ).bind(groupId, JSON.stringify(ids)),
  ]);
}

export const count = async (table: string): Promise<number> =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>(
    'n'
  ))!;
