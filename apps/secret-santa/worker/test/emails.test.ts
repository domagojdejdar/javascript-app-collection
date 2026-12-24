import { createExecutionContext } from 'cloudflare:test';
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
  listed: string | null;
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
    const shown = await show(path);
    expect(shown).toMatchObject({ mode: null, isNewest: true });
    // Everyone is listed, so an address can be corrected before sending
    expect(shown.people.map((p) => p.status)).toEqual(Array(4).fill(null));
    expect((await next(path)).counts).toEqual({});
    expect(sent).toEqual([]);
  });

  it('only saves the messages in log mode', async () => {
    const path = await draw();
    const list = path.split('/draws')[0];
    await ana.put(`${list}/theme`, { theme: 'straw-stars' });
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
    expect(message.text).toContain('/en/straw-stars/?myDrawResult=');
    const link = decodeMatch(message.text.match(/\?myDrawResult=(\S+)/)![1])!;
    expect(link).toMatchObject({ giver: 'Ana', draw: 'Office', version: 1 });
    expect(NAMES.slice(1, 4)).toContain(link.receiver);
  });

  it('sends everyone their own match, three at a time', async () => {
    await addPeople([...NAMES.slice(4), ...MORE]);
    const path = await draw();
    await setMode('live');
    await start(path, 'live');
    expect(sent).toHaveLength(0);
    expect((await next(path)).counts).toEqual({ sent: 3, pending: 9 });
    expect((await next(path)).counts).toEqual({ sent: 6, pending: 6 });
    expect((await next(path)).counts).toEqual({ sent: 9, pending: 3 });
    expect(await next(path)).toEqual({ counts: { sent: 12 }, stopped: null });
    await next(path);

    expect(new Set(sent.map((mail) => mail.to)).size).toBe(12);
    const links = sent.map(
      (mail) => decodeMatch(mail.text.match(/\?myDrawResult=(\S+)/)![1])!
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
    await next(path);
    expect(sent).toEqual([]);
    expect(new Set(await statuses(path))).toEqual(new Set(['logged']));
  });

  it('never sends links that lead nowhere', async () => {
    const path = await draw();
    const [listId, drawId] = path.match(/[\w-]{36}/g)!;
    const { handleEmails } = await import('../src/emails');
    const answer = await handleEmails(
      `POST /draws/${drawId}/send`,
      new Request('https://app.test', { method: 'POST' }),
      { ...env, MATCH_PAGE_URL: '' },
      { id: listId } as Parameters<typeof handleEmails>[3],
      'ana@example.com',
      createExecutionContext()
    );
    expect(await errorOf(answer!)).toEqual([500, 'not_configured']);
    expect(await count('deliveries')).toBe(0);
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
      await next(path);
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
    expect(await statuses(path)).toEqual([
      ...Array(3).fill('sending'),
      'pending',
    ]);
    vi.setSystemTime(Date.now() + 121_000);
    expect(await statuses(path)).toEqual([
      ...Array(3).fill('unknown'),
      'pending',
    ]);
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
    expect(JSON.stringify(people)).not.toMatch(/receiver|myDrawResult/);

    spies.forEach((spy) => spy.mockClear());
    const { sendNext } = await import('../src/emails');
    await start(path, 'log');
    const [listId, drawId] = path.match(/[\w-]{36}/g)!;
    const deployed = { ...env, ENVIRONMENT: 'deployed' as const };
    await sendNext(deployed, listId, drawId);
    await sendNext(deployed, listId, drawId);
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
    await next(path);
    await ana.del(`${list}/draws`);
    expect((await ana.get(`${path}/deliveries`)).status).toBe(404);
  });

  describe('drawing again', () => {
    const redraw = (body: object = {}) =>
      ana.post(`${list}/draws`, { language: 'en', ...body });
    const subjects = () => [...new Set(sent.map((mail) => mail.subject))];

    it('needs a confirmation only after live emails', async () => {
      const first = await draw();
      await sendAll(first, 'log');
      const second = await draw();
      await sendAll(second, 'live');
      expect(await errorOf(await redraw())).toEqual([409, 'already_emailed']);
      expect(await errorOf(await redraw({ confirmed: 'yes' }))).toEqual([
        409,
        'already_emailed',
      ]);
      expect(await count('draws')).toBe(2);

      const third = await draw({ confirmed: true });
      await sendAll(third, 'live');
      expect(subjects()).toEqual([
        'Secret Santa: Office (version 2)',
        'Secret Santa: Office (version 3, replaces the earlier email)',
      ]);
      await ana.put(`${list}/draw-name`, { name: 'Family' });
      await draw();
    });

    it('still knows about emails of a deleted draw', async () => {
      await sendAll(await draw(), 'live');
      await ana.del(`${list}/current-draw`);
      await ana.del(`${list}/draws`);
      expect(await count('draws')).toBe(0);
      expect(await errorOf(await redraw())).toEqual([409, 'already_emailed']);
      await sendAll(await draw({ confirmed: true }), 'live');
      expect(subjects()[1]).toContain('replaces the earlier email');
    });

    it('cancels what was not sent yet', async () => {
      await addPeople([...NAMES.slice(4), ...MORE]);
      const first = await draw();
      await setMode('live');
      await start(first, 'live');
      await next(first);
      const second = await draw({ confirmed: true });
      const old = await next(first);
      expect(old.counts).toEqual({ sent: 3, cancelled: 9 });
      expect(sent).toHaveLength(3);
      expect((await show(first)).isNewest).toBe(false);
      expect(await errorOf(await start(first, 'live'))).toEqual([
        409,
        'already_sent',
      ]);
      expect((await show(second)).isNewest).toBe(true);
    });

    it('warns before cancelling waiting emails, whatever the draw is called', async () => {
      await addPeople(NAMES.slice(4));
      const first = await draw();
      await setMode('live');
      await start(first, 'live');
      await next(first);
      await ana.put(`${list}/draw-name`, { name: 'Family' });
      const refused = await redraw();
      expect(refused.status).toBe(409);
      expect(await refused.json()).toEqual({
        error: 'emails_waiting',
        params: { count: 4 },
      });
      await next(first);
      expect((await next(first)).counts).toEqual({ sent: 7 });
      expect((await redraw()).status).toBe(201);
    });

    it('does not warn about emails that are only logged', async () => {
      const first = await draw();
      await start(first, 'log');
      expect((await redraw()).status).toBe(201);
    });

    it('cannot send an older draw', async () => {
      const first = await draw();
      const second = await draw();
      await setMode('live');
      expect(await errorOf(await start(first, 'live'))).toEqual([
        409,
        'not_newest',
      ]);
      await sendAll(second, 'live');
      await env.DB.prepare('DELETE FROM draws WHERE id = ?')
        .bind(second.split('/').pop())
        .run();
      expect(await errorOf(await start(first, 'live'))).toEqual([
        409,
        'not_newest',
      ]);
    });

    it('waits for emails that are leaving right now', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const path = await draw();
      await setMode('live');
      await start(path, 'live');
      let finish!: () => void;
      let reached!: () => void;
      const leaving = new Promise<void>((resolve) => (reached = resolve));
      deliverWith(async (_env, mails) => {
        reached();
        await new Promise<void>((resolve) => (finish = resolve));
        return mails.map(() => ({ status: 'sent' }));
      });
      const step = next(path);
      await leaving;
      expect(await errorOf(await redraw({ confirmed: true }))).toEqual([
        409,
        'emails_running',
      ]);
      expect(await count('draws')).toBe(1);
      expect(await count('assignments')).toBe(4);
      finish();
      await step;
      expect(await errorOf(await redraw())).toEqual([409, 'already_emailed']);
      expect((await redraw({ confirmed: true })).status).toBe(201);
      const { results } = await env.DB.prepare(
        'SELECT version FROM draws'
      ).all();
      expect(results).toEqual([{ version: 1 }, { version: 2 }]);
    });

    it('treats a step that never finished as sent', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const path = await draw();
      await setMode('live');
      await start(path, 'live');
      await env.DB.prepare(
        "UPDATE deliveries SET status = 'sending', claimed_at = ?"
      )
        .bind(Date.now())
        .run();
      expect(await errorOf(await redraw())).toEqual([409, 'emails_running']);
      vi.setSystemTime(Date.now() + 121_000);
      expect(await errorOf(await redraw())).toEqual([409, 'already_emailed']);
    });

    it('never lets a step and a redraw both win', async () => {
      for (let round = 0; round < 5; round++) {
        sent = [];
        const path = await draw({ confirmed: true });
        await setMode('live');
        await start(path, 'live');
        const [step, again] = await Promise.all([
          next(path),
          redraw({ confirmed: true }),
        ]);
        const wasSent = step.counts.sent === 4;
        if (again.status === 201 && !wasSent) expect(sent).toEqual([]);
        else expect(sent).toHaveLength(4);
        expect(await count("deliveries WHERE status = 'sending'")).toBe(0);
      }
    });
  });

  it('shows where the list has another address by now', async () => {
    const path = await draw();
    const { results } = await env.DB.prepare(
      "SELECT id FROM people WHERE name IN ('Ana', 'Ivan') ORDER BY name"
    ).all<{ id: string }>();
    await ana.put(`${list}/people/${results[0].id}`, {
      name: 'Ana',
      email: 'new@example.com',
    });
    await ana.del(`${list}/people/${results[1].id}`);
    const { people } = await show(path);
    expect(people.map((p) => [p.email, p.listed]).slice(0, 3)).toEqual([
      ['ana@example.com', 'new@example.com'],
      ['ivan@example.com', null],
      ['marta@example.com', 'marta@example.com'],
    ]);
  });

  it('finishes a step even if the browser leaves', async () => {
    const path = await draw();
    await start(path, 'log');
    const [listId, drawId] = path.match(/[\w-]{36}/g)!;
    const { handleEmails } = await import('../src/emails');
    const waitUntil = vi.fn();
    await handleEmails(
      `POST /draws/${drawId}/send/next`,
      new Request('https://app.test', { method: 'POST' }),
      env,
      { id: listId } as Parameters<typeof handleEmails>[3],
      'ana@example.com',
      { waitUntil } as unknown as ExecutionContext
    );
    expect(waitUntil).toHaveBeenCalledTimes(1);
    expect(waitUntil.mock.calls[0][0]).toBeInstanceOf(Promise);
  });

  describe('correcting an address', () => {
    const correct = (
      path: string,
      id: string,
      email: unknown,
      updatePerson = false
    ) => ana.put(`${path}/addresses/${id}`, { email, updatePerson });
    const idOf = async (path: string, name: string) => {
      const row = await env.DB.prepare(
        'SELECT id FROM assignments WHERE draw_id = ? AND name = ?'
      )
        .bind(path.split('/').pop(), name)
        .first<string>('id');
      return row!;
    };
    const saved = () =>
      env.DB.prepare("SELECT email FROM people WHERE name = 'Ana'").first(
        'email'
      );
    const matches = async () =>
      (
        await env.DB.prepare(
          'SELECT name, receiver_person_id FROM assignments'
        ).all()
      ).results;

    it('changes only where the email goes', async () => {
      const path = await draw();
      const before = await matches();
      const id = await idOf(path, 'Ana');
      const answer = await correct(path, id, ' New@Example.com ');
      expect(await answer.json()).toEqual({ personUpdated: false });
      expect(await saved()).toBe('ana@example.com');
      expect(
        await (await correct(path, id, 'new@example.com', true)).json()
      ).toEqual({ personUpdated: true });
      expect(await saved()).toBe('new@example.com');
      expect(await matches()).toEqual(before);
      await sendAll(path, 'live');
      expect(sent.map((mail) => mail.to)).toContain('new@example.com');
      expect(sent.map((mail) => mail.to)).not.toContain('ana@example.com');
    });

    it('refuses invalid, used and unknown ones', async () => {
      const path = await draw();
      const id = await idOf(path, 'Ana');
      const keyOf = async (response: Response) =>
        (await response.json<{ key: string }>()).key;
      expect(await keyOf(await correct(path, id, 'a@b'))).toBe(
        'errors.emailInvalid'
      );
      expect(await keyOf(await correct(path, id, 'IVAN@example.com'))).toBe(
        'errors.emailTaken'
      );
      expect((await correct(path, 'nobody', 'x@b.co')).status).toBe(404);
      const other = await draw();
      expect((await correct(other, id, 'x@b.co')).status).toBe(404);
      await ana.put(`${list}/people/x`, {});
      await addPeople(['Eva']);
      expect(
        await (await correct(path, id, 'eva@example.com', true)).json()
      ).toEqual({ personUpdated: false });
    });

    it('waits while that email is leaving', async () => {
      const path = await draw();
      await start(path, 'log');
      await env.DB.prepare(
        "UPDATE deliveries SET status = 'sending', claimed_at = ?"
      )
        .bind(Date.now())
        .run();
      const id = await idOf(path, 'Ana');
      expect(await errorOf(await correct(path, id, 'x@b.co'))).toEqual([
        409,
        'emails_running',
      ]);
    });

    it('sends again only to that person, with the same match', async () => {
      const path = await draw();
      answer = ({ to }) =>
        to.startsWith('ana')
          ? { status: 'rejected', reason: 'RCPT 550' }
          : { status: 'sent' };
      await sendAll(path, 'live');
      const first = sent.find((mail) => mail.to.startsWith('ana'))!;
      sent = [];
      const id = await idOf(path, 'Ana');
      await correct(path, id, 'new@example.com');
      const again = () => ana.post(`${path}/resend`, { assignmentId: id });
      expect((await again()).status).toBe(204);
      expect(await errorOf(await again())).toEqual([409, 'cannot_resend']);
      await next(path);
      expect(sent.map((mail) => mail.to)).toEqual(['new@example.com']);
      expect(sent[0].text).toBe(first.text);
      expect(await statuses(path)).toEqual(Array(4).fill('sent'));

      await draw({ confirmed: true });
      expect(await errorOf(await again())).toEqual([409, 'cannot_resend']);
    });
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
        await ivan.post(`${base}/resend`, { assignmentId }),
        await ivan.put(`${base}/addresses/${assignmentId}`, {
          email: 'x@b.co',
          updatePerson: true,
        }),
        await ivan.get(`${base}/deliveries/${assignmentId}/message`),
      ]) {
        expect(response.status).toBe(404);
      }
    }
  });
});
