import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeMatch } from '../../src/shared/match-link';
import type { Env } from '../src/env';
import { deliverWith } from '../src/mail/deliver';
import type { Mail, MailResult } from '../src/mail/message';
import { count, newList, signInAs, type Client } from './signed-in';

interface Person {
  assignmentId: string;
  name: string;
  email: string;
  status: string;
  reason: string | null;
}
interface Deliveries {
  mode: string | null;
  isNewest: boolean;
  people: Person[];
}
const NAMES = ['Ana', 'Ivan', 'Marta', 'Željko', 'Đurđa', 'Luka', 'Eva'];
const MORE = ['Petra', 'Josip', 'Nina', 'Filip', 'Iva'];

describe('emailing a draw', () => {
  let ana: Client;
  let list: string;
  let sent: Mail[];
  let answer: (mail: Mail) => MailResult;

  const setMode = (mode: string) =>
    env.DB.prepare("UPDATE settings SET value = ? WHERE key = 'email_mode'")
      .bind(mode)
      .run();
  const addPeople = (names: string[]) =>
    Promise.all(
      names.map((name) =>
        ana.post(`${list}/people`, {
          name,
          email: `${name.normalize('NFD').replace(/[^a-z]/gi, '')}@example.com`,
        })
      )
    );
  const draw = async (body: object = {}) => {
    const made = await ana.post(`${list}/draws`, { language: 'en', ...body });
    expect(made.status).toBe(201);
    return `${list}/draws/${(await made.json<{ id: string }>()).id}`;
  };
  const start = (path: string, mode: string) =>
    ana.post(`${path}/send`, { mode });
  const next = async (path: string) =>
    (await ana.post(`${path}/send/next`)).json<{
      counts: Record<string, number>;
      stopped: string | null;
    }>();
  const show = async (path: string) =>
    (await ana.get(`${path}/deliveries`)).json<Deliveries>();
  const statuses = async (path: string) =>
    (await show(path)).people.map((p) => p.status);
  const errorOf = async (response: Response) => [
    response.status,
    (await response.json<{ error: string }>()).error,
  ];
  const sendAll = async (path: string, mode: string) => {
    await setMode(mode);
    expect((await start(path, mode)).status).toBe(204);
    for (let i = 0; i < 5; i++) {
      const { counts, stopped } = await next(path);
      if (stopped || !counts.pending) return;
    }
  };

  beforeEach(async () => {
    sent = [];
    answer = () => ({ status: 'sent' });
    deliverWith(async (_env: Env, mails: Mail[]) => {
      sent.push(...mails);
      return mails.map((mail) => ({ provider: 'fake', ...answer(mail) }));
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    ana = await signInAs('ana@example.com');
    list = await newList(ana);
    await addPeople(NAMES.slice(0, 4));
  });
  afterEach(() => {
    deliverWith(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends nothing when drawing', async () => {
    await setMode('live');
    const path = await draw();
    expect(await count('deliveries')).toBe(0);
    expect(await show(path)).toMatchObject({ mode: null, isNewest: true });
    expect((await next(path)).counts).toEqual({});
    expect(sent).toEqual([]);
  });

  it('only saves the messages in log mode', async () => {
    const path = await draw();
    await sendAll(path, 'log');
    expect(sent).toEqual([]);
    const { people } = await show(path);
    expect(people.map((p) => [p.name, p.status])).toEqual(
      NAMES.slice(0, 4).map((name) => [name, 'logged'])
    );
    const saved = await ana.get(
      `${path}/deliveries/${people[0].assignmentId}/message`
    );
    const message = await saved.json<{ subject: string; text: string }>();
    expect(message.subject).toBe('Secret Santa: Office');
    const link = decodeMatch(message.text.match(/#(\S+)/)![1])!;
    expect(link).toMatchObject({ giver: 'Ana', draw: 'Office', version: 1 });
    expect(NAMES.slice(1, 4)).toContain(link.receiver);
  });

  it('sends everyone their own match, five at a time', async () => {
    await addPeople([...NAMES.slice(4), ...MORE]);
    const path = await draw();
    await setMode('live');
    await start(path, 'live');
    expect(sent).toHaveLength(0);
    expect((await next(path)).counts).toEqual({ sent: 5, pending: 7 });
    expect((await next(path)).counts).toEqual({ sent: 10, pending: 2 });
    expect(await next(path)).toEqual({ counts: { sent: 12 }, stopped: null });
    await next(path);

    expect(new Set(sent.map((mail) => mail.to)).size).toBe(12);
    const links = sent.map(
      (mail) => decodeMatch(mail.text.match(/#(\S+)/)![1])!
    );
    expect(new Set(links.map((l) => l.giver)).size).toBe(12);
    expect(new Set(links.map((l) => l.receiver)).size).toBe(12);
    const { results } = await env.DB.prepare(
      `SELECT g.name AS giver, g.email, r.name AS receiver FROM assignments g
       JOIN assignments r ON r.person_id = g.receiver_person_id`
    ).all<{ giver: string; email: string; receiver: string }>();
    for (const [i, { to, replyTo }] of sent.entries()) {
      expect(replyTo).toBe('ana@example.com');
      const row = results.find((r) => r.giver === links[i].giver)!;
      expect([to, links[i].receiver]).toEqual([row.email, row.receiver]);
    }
    const { people } = await show(path);
    const id = people[0].assignmentId;
    const saved = await ana.get(`${path}/deliveries/${id}/message`);
    expect(saved.status).toBe(404);
  });

  it('never sends one email twice from two tabs', async () => {
    await addPeople([...NAMES.slice(4), ...MORE]);
    const path = await draw();
    await setMode('live');
    await Promise.all([start(path, 'live'), start(path, 'live')]);
    await Promise.all(Array.from({ length: 6 }, () => next(path)));
    expect(sent).toHaveLength(12);
    expect(new Set(sent.map((mail) => mail.to)).size).toBe(12);
  });

  it('sends only in the mode the host confirmed', async () => {
    const path = await draw();
    await setMode('live');
    expect(await errorOf(await start(path, 'log'))).toEqual([
      409,
      'mode_changed',
    ]);
    await setMode('log');
    expect(await errorOf(await start(path, 'live'))).toEqual([
      409,
      'mode_changed',
    ]);
    expect((await start(path, 'other')).status).toBe(400);
    expect(await count('deliveries')).toBe(0);

    await start(path, 'log');
    await setMode('live');
    await next(path);
    expect(sent).toEqual([]);
    expect(new Set(await statuses(path))).toEqual(new Set(['logged']));
  });

  it('can really send after logging, but starts only once', async () => {
    const path = await draw();
    await sendAll(path, 'log');
    await sendAll(path, 'log');
    await sendAll(path, 'live');
    expect(sent).toHaveLength(4);
    expect(await errorOf(await start(path, 'live'))).toEqual([
      409,
      'already_sent',
    ]);
    await setMode('log');
    expect(await errorOf(await start(path, 'log'))).toEqual([
      409,
      'already_sent',
    ]);
    expect(await statuses(path)).toEqual(Array(4).fill('sent'));
  });

  it.each(['quota', 'unavailable'] as const)(
    'waits after %s',
    async (status) => {
      const path = await draw();
      answer = () => ({ status, reason: 'test' });
      await setMode('live');
      await start(path, 'live');
      expect(await next(path)).toEqual({
        counts: { pending: 4 },
        stopped: status,
      });
      answer = () => ({ status: 'sent' });
      expect(await next(path)).toEqual({ counts: { sent: 4 }, stopped: null });
    }
  );

  it('is not held up by one address that has to wait', async () => {
    await addPeople(NAMES.slice(4));
    const path = await draw();
    answer = ({ to }) =>
      to === 'Ana@example.com'.toLowerCase()
        ? { status: 'unavailable', reason: 'RCPT 450' }
        : { status: 'sent' };
    await setMode('live');
    await start(path, 'live');
    expect(await next(path)).toMatchObject({ stopped: null });
    expect(await next(path)).toMatchObject({
      counts: { sent: 6, pending: 1 },
      stopped: null,
    });
    expect((await next(path)).stopped).toBe('unavailable');
  });

  it('remembers refused and unclear ones and never repeats them', async () => {
    const path = await draw();
    answer = ({ to }) =>
      to.startsWith('ana')
        ? { status: 'rejected', reason: 'RCPT 550' }
        : to.startsWith('ivan')
          ? { status: 'unknown', reason: 'no answer' }
          : { status: 'sent' };
    await sendAll(path, 'live');
    await next(path);
    expect(await statuses(path)).toEqual(['failed', 'unknown', 'sent', 'sent']);
    expect((await show(path)).people[0].reason).toBe('RCPT 550');
    expect(sent).toHaveLength(4);
  });

  it('does not guess about a step that never finished', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const path = await draw();
    await setMode('live');
    await start(path, 'live');
    deliverWith(() => Promise.reject(new Error('stopped')));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await ana.post(`${path}/send/next`)).status).toBe(500);
    expect(await statuses(path)).toEqual(Array(4).fill('sending'));
    vi.setSystemTime(Date.now() + 121_000);
    expect(await statuses(path)).toEqual(Array(4).fill('unknown'));
    expect(await count('emailed_versions')).toBe(1);
  });

  it('keeps private data out of deployed logs and answers', async () => {
    const logs = ['log', 'info', 'warn', 'error'] as const;
    const spies = logs.map((l) => vi.spyOn(console, l).mockReturnValue());
    const path = await draw();
    const { mode, people } = await (async () => {
      await sendAll(path, 'log');
      return show(path);
    })();
    expect(mode).toBe('log');
    // Local: printed for the developer
    expect(JSON.stringify(spies[0].mock.calls)).toContain('ana@example.com');
    expect(JSON.stringify(people)).not.toMatch(/receiver|#/);

    spies.forEach((spy) => spy.mockClear());
    const { sendNext } = await import('../src/emails');
    await start(path, 'log');
    const [listId, drawId] = path.match(/[\w-]{36}/g)!;
    await sendNext({ ...env, ENVIRONMENT: 'deployed' }, listId, drawId);
    expect(await statuses(path)).toEqual(Array(4).fill('logged'));
    expect(spies.flatMap((spy) => spy.mock.calls)).toEqual([]);
  });

  it('keeps draws with unfinished emails', async () => {
    const path = await draw();
    await start(path, 'log');
    await ana.del(`${list}/current-draw`);
    await ana.del(`${list}/draws`);
    expect((await ana.get(`${path}/deliveries`)).status).toBe(200);
    await next(path);
    await ana.del(`${list}/draws`);
    expect((await ana.get(`${path}/deliveries`)).status).toBe(404);
  });

  it('belongs to its owner only', async () => {
    const path = await draw();
    await sendAll(path, 'log');
    const { assignmentId } = (await show(path)).people[0];
    const ivan = await signInAs('ivan@example.com', 1);
    const other = await newList(ivan, 'Mine');
    const drawId = path.split('/').pop();
    for (const base of [path, `${other}/draws/${drawId}`]) {
      for (const response of [
        await ivan.post(`${base}/send`, { mode: 'log' }),
        await ivan.post(`${base}/send/next`),
        await ivan.get(`${base}/deliveries`),
        await ivan.get(`${base}/deliveries/${assignmentId}/message`),
      ]) {
        expect(response.status).toBe(404);
      }
    }
  });
});
