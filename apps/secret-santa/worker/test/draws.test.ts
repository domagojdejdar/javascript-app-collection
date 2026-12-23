import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { count, newList, signInAs, type Client } from './signed-in';

interface Draw {
  id: string;
  name: string;
  version: number;
  timestamp: number;
  participants: { id: string; name: string }[];
  groups: { id: string; name: string; participantIds: string[] }[];
  assignments: {
    id: string;
    giverId: string;
    revealed: boolean;
    revealedAt: number | null;
  }[];
}
interface Setup {
  meta: { name: string; lastVersion: number };
  participants: { id: string; name: string; email: string }[];
  groups: { id: string; name: string; participantIds: string[] }[];
  currentDrawId: string | null;
  draws: Draw[];
}
const PEOPLE = ['Ana', 'Ivan', 'Marta', 'Željko'];

describe('draws', () => {
  let ana: Client;
  let list: string;
  let ids: string[];
  let pair: string;

  const setup = async () => (await ana.get(list)).json<Setup>();
  const draw = () => ana.post(`${list}/draws`, { language: 'hr' });
  const versions = async () => (await setup()).draws.map((d) => d.version);
  const rows = async () =>
    (
      await env.DB.prepare(
        'SELECT person_id AS giver, receiver_person_id AS receiver FROM assignments'
      ).all<{ giver: string; receiver: string }>()
    ).results;

  beforeEach(async () => {
    ana = await signInAs('ana@example.com');
    list = await newList(ana);
    ids = [];
    for (const [i, name] of PEOPLE.entries()) {
      const added = await ana.post(`${list}/people`, {
        name,
        email: `p${i}@example.com`,
      });
      ids.push((await added.json<{ person: { id: string } }>()).person.id);
    }
    const group = await ana.post(`${list}/groups`, { name: 'Pair' });
    pair = (await group.json<{ group: { id: string } }>()).group.id;
    await ana.put(`${list}/groups/${pair}`, {
      participantIds: [ids[0], ids[1]],
    });
  });

  it('gives everyone one match outside their groups', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await draw()).status).toBe(201);
      const matches = await rows();
      expect(new Set(matches.slice(-4).map((m) => m.giver)).size).toBe(4);
      expect(new Set(matches.slice(-4).map((m) => m.receiver)).size).toBe(4);
      for (const { giver, receiver } of matches) {
        expect(giver).not.toBe(receiver);
        const both = [giver, receiver].filter((id) =>
          ids.slice(0, 2).includes(id)
        );
        expect(both.length).toBeLessThan(2);
      }
    }
  });

  it('never tells the matches', async () => {
    const created = await draw();
    const { id } = await created.clone().json<{ id: string }>();
    const shown = await ana.get(list);
    const texts = [await created.text(), await shown.clone().text()];
    for (const text of texts) expect(text).not.toMatch(/receiver/i);

    const { draws, currentDrawId } = await shown.json<Setup>();
    expect(currentDrawId).toBe(id);
    expect(draws).toEqual([
      {
        id,
        name: 'Office',
        version: 1,
        timestamp: expect.any(Number),
        participants: PEOPLE.map((name, i) => ({ id: ids[i], name })),
        groups: [
          {
            id: pair,
            name: 'Pair',
            participantIds: expect.arrayContaining(ids.slice(0, 2)),
            createdAt: expect.any(Number),
          },
        ],
        assignments: ids.map((giverId) => ({
          id: expect.any(String),
          giverId,
          revealed: false,
          revealedAt: null,
        })),
      },
    ]);
  });

  it('counts versions per name and never uses one twice', async () => {
    await draw();
    await draw();
    await ana.put(`${list}/draw-name`, { name: 'Čaj' });
    await draw();
    expect(await versions()).toEqual([1, 2, 1]);

    expect((await ana.post(`${list}/start-fresh`)).status).toBe(204);
    expect((await ana.del(`${list}/draws`)).status).toBe(204);
    expect(await setup()).toMatchObject({
      meta: { name: '', lastVersion: 0 },
      currentDrawId: null,
      draws: [],
    });
    const named = await ana.put(`${list}/draw-name`, { name: 'OFFICE' });
    expect(await named.json()).toEqual({ name: 'OFFICE', lastVersion: 2 });
    await draw();
    expect(await versions()).toEqual([3]);
  });

  it('gives simultaneous draws different versions', async () => {
    await Promise.all([draw(), draw()]);
    expect((await versions()).sort()).toEqual([1, 2]);
  });

  it('keeps the newest draws and always the current one', async () => {
    await ana.put(`${list}/history-limit`, { count: 2 });
    for (let i = 0; i < 3; i++) await draw();
    expect(await versions()).toEqual([3, 2]);
    const oldest = (await setup()).draws[1].id;
    await ana.post(`${list}/draws/${oldest}/select`);
    await ana.put(`${list}/history-limit`, { count: 1 });
    expect(await versions()).toEqual([3, 2]);
    await ana.del(`${list}/draws`);
    expect(await versions()).toEqual([2]);
    expect(await count('assignments')).toBe(4);
    expect((await ana.del(`${list}/current-draw`)).status).toBe(204);
    expect(await setup()).toMatchObject({
      currentDrawId: null,
      draws: [{ version: 2 }],
    });
  });

  it('changes nothing when a draw is not possible', async () => {
    const keyOf = async () =>
      (await (await draw()).json<{ key: string }>()).key;
    await ana.put(`${list}/groups/${pair}`, {
      participantIds: ids.slice(0, 3),
    });
    const before = await setup();
    expect(await keyOf()).toBe('errors.noValidDraw');
    expect(await setup()).toEqual(before);
    await ana.put(`${list}/groups/${pair}`, { participantIds: [ids[0]] });
    expect(await keyOf()).toBe('errors.groupTooSmall');
    await ana.del(`${list}/people`);
    expect(await keyOf()).toBe('errors.tooFewPeople');
    await ana.post(`${list}/start-fresh`);
    expect(await keyOf()).toBe('draw.nameRequired');
    const wrong = await ana.post(`${list}/draws`, { language: 'fr' });
    expect(wrong.status).toBe(400);
    expect(await count('draws')).toBe(0);
  });

  describe('checking a match', () => {
    let path: string;
    let current: Draw;
    const reveal = (i: number, name: unknown, from = path) =>
      ana.post(`${from}/reveal`, {
        assignmentId: current.assignments[i].id,
        name,
      });
    const expected = async (i: number) => {
      const row = (await rows()).find((r) => r.giver === ids[i])!;
      return PEOPLE[ids.indexOf(row.receiver)];
    };

    beforeEach(async () => {
      await draw();
      current = (await setup()).draws[0];
      path = `${list}/draws/${current.id}`;
    });

    it('needs the right name, however it is typed', async () => {
      expect(await (await reveal(3, 'Zeljko')).json()).toEqual({
        receiver: null,
      });
      expect((await setup()).draws[0].assignments[3].revealed).toBe(false);
      expect(await (await reveal(3, ' z\u030CELJKO ')).json()).toEqual({
        receiver: await expected(3),
      });
      expect(
        (await setup()).draws[0].assignments.map((a) => a.revealed)
      ).toEqual([false, false, false, true]);
      expect((await setup()).draws[0].assignments[3].revealedAt).toEqual(
        expect.any(Number)
      );
      expect((await reveal(3, 5)).status).toBe(400);
    });

    it('is not affected by later changes to the list', async () => {
      const receiver = await expected(0);
      await ana.put(`${list}/people/${ids[0]}`, {
        name: 'Anna',
        email: 'new@example.com',
      });
      await ana.del(`${list}/people/${ids[2]}`);
      await ana.del(`${list}/groups/${pair}`);
      expect((await setup()).draws[0]).toEqual(current);
      expect(await (await reveal(0, 'Ana')).json()).toEqual({ receiver });
    });

    it('puts the people, addresses and groups of a draw back', async () => {
      const before = await setup();
      await ana.put(`${list}/people/${ids[0]}`, {
        name: 'Anna',
        email: 'new@example.com',
      });
      await ana.del(`${list}/people/${ids[1]}`);
      await ana.post(`${list}/people`, { name: 'Eva', email: 'e@example.com' });
      await ana.put(`${list}/draw-name`, { name: 'Other' });
      expect((await ana.post(`${path}/restore`)).status).toBe(204);

      const after = await setup();
      const people = (s: Setup) =>
        s.participants.map(({ id, name, email }) => ({ id, name, email }));
      expect(people(after)).toEqual(people(before));
      expect(after.groups[0].participantIds.sort()).toEqual(
        before.groups[0].participantIds.sort()
      );
      expect(after).toMatchObject({
        meta: { name: 'Office', lastVersion: 1 },
        currentDrawId: null,
        draws: [{ version: 1 }],
      });
      // The restored names follow the same rules as typed ones
      const again = await ana.post(`${list}/people`, {
        name: 'ŽELJKO',
        email: 'z@example.com',
      });
      expect(again.status).toBe(422);
    });

    it('opens an old draw with its name', async () => {
      await ana.put(`${list}/draw-name`, { name: 'Other' });
      await draw();
      expect((await ana.post(`${path}/select`)).status).toBe(204);
      expect(await setup()).toMatchObject({
        meta: { name: 'Office', lastVersion: 1 },
        currentDrawId: current.id,
      });
    });

    it('keeps draws, lists and users apart', async () => {
      await draw();
      const newer = `${list}/draws/${(await setup()).draws[0].id}`;
      expect((await reveal(0, 'Ana', newer)).status).toBe(404);

      const other = await newList(ana, 'Family');
      const wrongList = `${other}/draws/${current.id}`;
      expect((await reveal(0, 'Ana', wrongList)).status).toBe(404);
      expect((await ana.post(`${wrongList}/restore`)).status).toBe(404);
      expect((await ana.post(`${wrongList}/select`)).status).toBe(404);

      const ivan = await signInAs('ivan@example.com');
      const before = await setup();
      const body = { assignmentId: current.assignments[0].id, name: 'Ana' };
      for (const response of [
        await ivan.post(`${path}/reveal`, body),
        await ivan.post(`${path}/select`),
        await ivan.post(`${path}/restore`),
        await ivan.post(`${list}/draws`, { language: 'en' }),
        await ivan.del(`${list}/draws`),
        await ivan.del(`${list}/current-draw`),
        await ivan.post(`${list}/start-fresh`),
      ]) {
        expect(response.status).toBe(404);
      }
      expect(await setup()).toEqual(before);
    });
  });
});
