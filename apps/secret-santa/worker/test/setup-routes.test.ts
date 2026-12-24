import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { count, newList, setMembers, signInAs, type Client } from './signed-in';

interface Setup {
  meta: { name: string; lastVersion: number };
  participants: { id: string; name: string; email: string }[];
  groups: { id: string; name: string; participantIds: string[] }[];
  historyLimit: number;
}

describe('people and groups', () => {
  let ana: Client;
  let list: string;

  const add = (name: string, email = `${name}@example.com`, path = list) =>
    ana.post(`${path}/people`, { name, email });
  const person = async (name: string, path = list) =>
    (
      await (
        await add(name, undefined, path)
      ).json<{ person: { id: string } }>()
    ).person.id;
  const group = async (name: string, path = list) =>
    (
      await (
        await ana.post(`${path}/groups`, { name })
      ).json<{ group: { id: string } }>()
    ).group.id;
  const setup = async () => (await ana.get(list)).json<Setup>();
  const fill = (amount: number) =>
    env.DB.prepare(
      `INSERT INTO people SELECT 'p' || value, ?, 'P' || value, 'p' || value,
         value || '@example.com', value FROM json_each(?)`
    )
      .bind(list.split('/').pop(), JSON.stringify([...Array(amount).keys()]))
      .run();
  const keyOf = async (response: Response) => {
    expect(response.status).toBe(422);
    return (await response.json<{ key: string }>()).key;
  };

  beforeEach(async () => {
    ana = await signInAs('ana@example.com');
    list = await newList(ana);
  });

  it('saves people and shows the whole list', async () => {
    const response = await add(' Željko ', ' Zeljko@Example.com ');
    expect(response.status).toBe(201);
    const { person: saved } = await response.json<{ person: unknown }>();
    expect(saved).toEqual({
      id: expect.any(String),
      name: 'Željko',
      email: 'zeljko@example.com',
      createdAt: expect.any(Number),
    });
    expect(await setup()).toEqual({
      meta: { name: 'Office', lastVersion: 0, theme: 'knitted-jumper' },
      participants: [saved],
      groups: [],
      currentDrawId: null,
      historyLimit: 5,
      draws: [],
    });
  });

  it('uses each name and address once per list', async () => {
    await add('Ana', 'a@example.com');
    expect(await keyOf(await add('Ivan', 'A@EXAMPLE.com'))).toBe(
      'errors.emailTaken'
    );
    expect(await keyOf(await add('ANA', 'b@example.com'))).toBe(
      'errors.nameTaken'
    );
    expect(await keyOf(await add('Ivan', 'no address'))).toBe(
      'errors.emailInvalid'
    );
    expect(await keyOf(await add('<b>', 'b@example.com'))).toBe(
      'errors.nameInvalid'
    );
    const other = await newList(ana, 'Family');
    expect((await add('Ana', 'a@example.com', other)).status).toBe(201);
  });

  it('saves one person when the same address arrives twice at once', async () => {
    const both = await Promise.all([
      add('Ana', 'a@example.com'),
      add('Anna', 'a@example.com'),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(await count('people')).toBe(1);
  });

  it('stops at 100 people, also when two arrive together', async () => {
    await fill(99);
    const both = await Promise.all([add('Ana'), add('Ivan')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    expect(await keyOf(await add('Marta'))).toBe('errors.tooManyPeople');
    expect(await count('people')).toBe(100);
  });

  it('changes a person without touching their groups', async () => {
    const [id, other] = [await person('Ana'), await person('Ivan')];
    const pair = await group('Pair');
    await setMembers(`${list}/groups/${pair}`, [id, other]);
    const change = (name: string, email: string) =>
      ana.put(`${list}/people/${id}`, { name, email });

    expect((await change('Ana', 'ana@example.com')).status).toBe(200);
    const changed = await change('Anna', 'new@example.com');
    expect(await changed.json()).toMatchObject({
      person: { id, name: 'Anna', email: 'new@example.com' },
    });
    expect(await keyOf(await change('Ivan', 'new@example.com'))).toBe(
      'errors.nameTaken'
    );
    expect(await keyOf(await change('Ana', 'Ivan@example.com'))).toBe(
      'errors.emailTaken'
    );
    expect((await setup()).groups[0].participantIds.sort()).toEqual(
      [id, other].sort()
    );
  });

  it('removes people, and groups left empty', async () => {
    const [a, b] = [await person('Ana'), await person('Ivan')];
    const [one, both] = [await group('One'), await group('Both')];
    await setMembers(`${list}/groups/${one}`, [a]);
    await setMembers(`${list}/groups/${both}`, [a, b]);
    expect((await ana.del(`${list}/people/${a}`)).status).toBe(204);
    expect((await setup()).groups).toMatchObject([
      { id: both, participantIds: [b] },
    ]);
    expect((await ana.del(`${list}/people`)).status).toBe(204);
    expect(await setup()).toMatchObject({ participants: [], groups: [] });
  });

  it('creates, fills and removes groups', async () => {
    await fill(100);
    const created = await ana.post(`${list}/groups`, { name: ' Pair ' });
    expect(created.status).toBe(201);
    const { group: saved } = await created.json<{ group: { id: string } }>();
    expect(saved).toEqual({
      id: expect.any(String),
      name: 'Pair',
      participantIds: [],
      createdAt: expect.any(Number),
    });
    expect(
      await keyOf(await ana.post(`${list}/groups`, { name: 'pair' }))
    ).toBe('errors.groupNameTaken');

    const path = `${list}/groups/${saved.id}`;
    await setMembers(
      path,
      [...Array(100).keys()].map((i) => `p${i}`)
    );
    expect((await setup()).groups[0].participantIds).toHaveLength(100);
    expect((await ana.del(path)).status).toBe(204);
    expect((await setup()).groups).toEqual([]);
    expect((await ana.del(path)).status).toBe(404);
  });

  it('adds and removes single members without affecting others', async () => {
    await fill(3);
    const pair = await group('Pair');
    const member = (id: string) => `${list}/groups/${pair}/members/${id}`;
    const members = async () =>
      (await setup()).groups[0]?.participantIds.sort();

    await Promise.all(['p0', 'p1', 'p2'].map((id) => ana.put(member(id))));
    expect(await members()).toEqual(['p0', 'p1', 'p2']);
    expect((await ana.put(member('p0'))).status).toBe(204);
    await Promise.all(['p0', 'p1'].map((id) => ana.del(member(id))));
    expect(await members()).toEqual(['p2']);
    expect((await ana.del(member('p2'))).status).toBe(204);
    expect(await members()).toBeUndefined();

    const other = await newList(ana, 'Family');
    const stranger = await person('Eva', other);
    const kept = await group('Kept');
    const wrong = `${list}/groups/${kept}/members/${stranger}`;
    expect((await ana.put(wrong)).status).toBe(404);
    expect((await ana.put(member('p1'))).status).toBe(404);
  });

  it('stops at 50 groups', async () => {
    await env.DB.prepare(
      `INSERT INTO groups SELECT 'g' || value, ?, 'G' || value, 'g' || value, 1
       FROM json_each(?)`
    )
      .bind(list.split('/').pop(), JSON.stringify([...Array(50).keys()]))
      .run();
    expect(await keyOf(await ana.post(`${list}/groups`, { name: 'New' }))).toBe(
      'errors.tooManyGroups'
    );
  });

  it('keeps lists apart, for one user and between users', async () => {
    const other = await newList(ana, 'Family');
    const [mine, theirs] = [await person('Ana'), await person('Eva', other)];
    const [pair, family] = [await group('Pair'), await group('Kids', other)];
    await setMembers(`${list}/groups/${pair}`, [mine]);

    const values = { name: 'Xy', email: 'x@example.com' };
    for (const response of [
      await ana.put(`${list}/people/${theirs}`, values),
      await ana.del(`${list}/people/${theirs}`),
      await ana.put(`${list}/groups/${family}/members/${mine}`),
      await ana.del(`${list}/groups/${family}`),
    ]) {
      expect(response.status).toBe(404);
    }

    const ivan = await signInAs('ivan@example.com');
    const before = await setup();
    for (const response of [
      await ivan.get(list),
      await ivan.post(`${list}/people`, values),
      await ivan.put(`${list}/people/${mine}`, values),
      await ivan.del(`${list}/people/${mine}`),
      await ivan.del(`${list}/people`),
      await ivan.post(`${list}/groups`, { name: 'Mine' }),
      await ivan.del(`${list}/groups/${pair}`),
      await ivan.put(`${list}/groups/${pair}/members/${mine}`),
      await ivan.del(`${list}/groups/${pair}/members/${mine}`),
      await ivan.put(`${list}/draw-name`, { name: 'Mine' }),
      await ivan.put(`${list}/history-limit`, { count: 1 }),
    ]) {
      expect(response.status).toBe(404);
    }
    expect(await setup()).toEqual(before);
    expect(await count('people')).toBe(2);
  });

  it('saves the draw name and the history limit', async () => {
    const named = await ana.put(`${list}/draw-name`, { name: ' Xmas ' });
    expect(await named.json()).toEqual({ name: 'Xmas', lastVersion: 0 });
    expect(await keyOf(await ana.put(`${list}/draw-name`, { name: '' }))).toBe(
      'draw.nameRequired'
    );
    const limit = (value: unknown) =>
      ana.put(`${list}/history-limit`, { count: value });
    expect((await limit(9)).status).toBe(204);
    for (const wrong of [0, 51, 1.5, '3']) {
      expect((await limit(wrong)).status).toBe(400);
    }
    expect(await setup()).toMatchObject({
      meta: { name: 'Xmas' },
      historyLimit: 9,
    });
  });

  it.each([
    ['people', { name: 'Ana' }],
    ['people', { name: 1, email: 'a@example.com' }],
    ['groups', { name: null }],
  ])('refuses an incomplete call to %s', async (path, body) => {
    const status = (await ana.post(`${list}/${path}`, body)).status;
    expect(status).toBe(400);
  });
});
