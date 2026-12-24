import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { startSession } from '../src/sessions';
import { call, passGate } from './helpers';
import { count, newList, signInAs, type Client } from './signed-in';

const names = async (client: Client) =>
  (
    await (await client.get('/api/lists')).json<{ lists: { name: string }[] }>()
  ).lists.map((list) => list.name);

describe('lists', () => {
  let ana: Client;
  let ivan: Client;

  beforeEach(async () => {
    ana = await signInAs('ana@example.com');
    ivan = await signInAs('ivan@example.com');
  });

  it('creates, shows, renames and deletes lists', async () => {
    const created = await ana.post('/api/lists', { name: ' Office ' });
    expect(created.status).toBe(201);
    const { id } = await created.json<{ id: string }>();
    const { lists } = await (
      await ana.get('/api/lists')
    ).json<{ lists: unknown[] }>();
    expect(lists).toEqual([
      { id, name: 'Office', peopleCount: 0, updatedAt: expect.any(Number) },
    ]);
    const drawName = 'SELECT draw_name FROM lists';
    expect(await env.DB.prepare(drawName).first('draw_name')).toBe('Office');

    expect((await ana.put(`/api/lists/${id}`, { name: 'Work' })).status).toBe(
      204
    );
    expect(await names(ana)).toEqual(['Work']);
    expect((await ana.del(`/api/lists/${id}`)).status).toBe(204);
    expect(await names(ana)).toEqual([]);
  });

  it('shows the last changed list first', async () => {
    await newList(ana, 'First');
    await newList(ana, 'Second');
    await env.DB.prepare(
      "UPDATE lists SET updated_at = CASE name WHEN 'First' THEN 2 ELSE 1 END"
    ).run();
    expect(await names(ana)).toEqual(['First', 'Second']);
  });

  it('refuses a used, missing or unusable name', async () => {
    const path = await newList(ana, 'Čaj');
    await newList(ana, 'Other');
    for (const response of [
      await ana.post('/api/lists', { name: 'c\u030CAJ' }),
      await ana.put(path, { name: 'other' }),
    ]) {
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({
        error: 'invalid',
        key: 'lists.nameTaken',
      });
    }
    expect(await (await ana.post('/api/lists', { name: 'x' })).json()).toEqual({
      error: 'invalid',
      key: 'lists.nameRequired',
    });
    expect((await ana.post('/api/lists', { name: 5 })).status).toBe(400);
    expect((await ana.post('/api/lists')).status).toBe(400);
    expect((await ana.put(path, { name: 'ČAJ' })).status).toBe(204);
    expect((await ivan.post('/api/lists', { name: 'Čaj' })).status).toBe(201);
  });

  it('allows 50 lists for each user', async () => {
    await env.DB.prepare(
      `INSERT INTO lists (id, user_id, name, name_key, created_at, updated_at)
       SELECT 'l' || value, ?, 'List ' || value, 'list ' || value, 1, 1
       FROM json_each(?)`
    )
      .bind(ana.userId, JSON.stringify([...Array(49).keys()]))
      .run();
    const last = await Promise.all(
      ['A1', 'A2'].map((name) => ana.post('/api/lists', { name }))
    );
    expect(last.map((response) => response.status).sort()).toEqual([201, 422]);
    expect(await (await ana.post('/api/lists', { name: 'A3' })).json()).toEqual(
      { error: 'invalid', key: 'lists.tooMany', params: { max: 50 } }
    );
    expect((await ivan.post('/api/lists', { name: 'A3' })).status).toBe(201);
  });

  it('has a theme for each list', async () => {
    const path = await newList(ana);
    const other = await newList(ana, 'Family');
    const themeOf = async (list: string) =>
      (await (await ana.get(list)).json<{ meta: { theme: string } }>()).meta
        .theme;
    expect(await themeOf(path)).toBe('knitted-jumper');

    const choose = (theme: unknown) => ana.put(`${path}/theme`, { theme });
    expect((await choose('gingerbread')).status).toBe(204);
    expect((await choose('straw-stars')).status).toBe(204);
    expect(await themeOf(path)).toBe('straw-stars');
    expect(await themeOf(other)).toBe('knitted-jumper');

    for (const wrong of ['disco', '', 5, null, undefined]) {
      expect((await choose(wrong)).status, String(wrong)).toBe(400);
    }
    const foreign = await ivan.put(`${path}/theme`, { theme: 'gingerbread' });
    expect(foreign.status).toBe(404);
    expect(await themeOf(path)).toBe('straw-stars');
  });

  it('starts a list with the theme that was chosen', async () => {
    const create = (name: string, theme?: unknown) =>
      ana.post('/api/lists', { name, theme });
    const { id } = await (await create('Club', 'gingerbread')).json<any>();
    const list = await (await ana.get(`/api/lists/${id}`)).json<any>();
    expect(list.meta.theme).toBe('gingerbread');
    for (const wrong of ['disco', '', 5, null]) {
      expect((await create('Other', wrong)).status, String(wrong)).toBe(400);
    }
    expect(await names(ana)).toEqual(['Club']);
  });

  it("hides other users' lists, from admins too", async () => {
    const path = await newList(ana);
    const admin = await signInAs('admin@example.com', 1);
    for (const other of [ivan, admin]) {
      expect(await names(other)).toEqual([]);
      expect((await other.put(path, { name: 'Mine' })).status).toBe(404);
      expect((await other.del(path)).status).toBe(404);
    }
    expect(await names(ana)).toEqual(['Office']);
  });

  it('needs a signed-in user and the token', async () => {
    const cookies = [await passGate()];
    expect((await call('/api/lists', { cookies })).status).toBe(401);
    expect((await call('/api/lists')).status).toBe(401);
    const { cookie } = await startSession(
      new Request('https://app.test'),
      env,
      ana.userId
    );
    const noToken = await call('/api/lists', {
      method: 'POST',
      body: { name: 'Office' },
      cookies: [...cookies, cookie.split(';')[0]],
    });
    expect(noToken.status).toBe(403);
    expect(await count('lists')).toBe(0);
  });

  it('removes everything below a deleted list or user', async () => {
    const path = await newList(ana);
    const id = path.split('/').pop();
    const fill = [
      `INSERT INTO people VALUES ('p', '${id}', 'A', 'a', 'a@b.co', 1)`,
      `INSERT INTO groups VALUES ('g', '${id}', 'G', 'g', 1)`,
      `INSERT INTO group_members VALUES ('g', 'p')`,
      `INSERT INTO draws VALUES ('d', '${id}', 'D', 1, 'en', '[]', 1)`,
      `INSERT INTO assignments VALUES ('a', 'd', 0, 'p', 'A', 'a@b.co', 'p', NULL)`,
      `INSERT INTO draw_versions VALUES ('${id}', 'd', 1)`,
    ];
    await env.DB.batch(fill.map((sql) => env.DB.prepare(sql)));
    await ana.del(path);
    for (const table of [
      'people',
      'groups',
      'group_members',
      'draws',
      'assignments',
      'draw_versions',
    ]) {
      expect(await count(table), table).toBe(0);
    }

    await newList(ivan);
    const admin = await signInAs('admin@example.com', 1);
    await admin.del(`/api/users/${ivan.userId}`);
    expect(await count('lists')).toBe(0);
  });
});
