import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendWithBrevo } from '../src/mail/brevo';
import { sendThrough, type Provider } from '../src/mail/deliver';
import { sendWithMailjet } from '../src/mail/mailjet';
import type { Mail, MailResult } from '../src/mail/message';

const mail = (name: string): Mail => ({
  to: `${name}@example.com`,
  replyTo: 'host@example.com',
  subject: 'Hello',
  text: 'Text',
  html: '<p>HTML</p>',
});
const mails = ['ana', 'ivan', 'marta'].map(mail);
const keys = {
  ...env,
  MAILJET_KEY: 'key',
  MAILJET_SECRET: 'secret',
  BREVO_KEY: 'brevo',
};
let requests: { url: string; headers: Headers; body: any }[];
const answer = (reply: (body: any) => Response | Promise<Response>) =>
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push({ url, headers: new Headers(init.headers), body });
    return reply(body);
  });
const statuses = (results: MailResult[]) => results.map((r) => r.status);

beforeEach(async () => {
  requests = [];
  await env.DB.prepare('DELETE FROM provider_usage').run();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Mailjet', () => {
  it('sends all messages in one request without click tracking', async () => {
    answer((body) =>
      Response.json({
        Messages: body.Messages.map(() => ({ Status: 'success' })),
      })
    );
    expect(statuses(await sendWithMailjet(keys, mails))).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe('https://api.mailjet.com/v3.1/send');
    expect(requests[0].headers.get('Authorization')).toBe(
      `Basic ${btoa('key:secret')}`
    );
    expect(requests[0].body.Messages[0]).toEqual({
      From: { Email: 'sender@example.com', Name: 'Secret Santa' },
      To: [{ Email: 'ana@example.com' }],
      ReplyTo: { Email: 'host@example.com' },
      Subject: 'Hello',
      TextPart: 'Text',
      HTMLPart: '<p>HTML</p>',
      TrackClicks: 'disabled',
      TrackOpens: 'disabled',
    });
  });

  it('reads the answer for each message', async () => {
    const error = (StatusCode: number, ErrorRelatedTo: string[]) => ({
      Status: 'error',
      Errors: [
        {
          StatusCode,
          ErrorCode: 'mj-0013',
          ErrorRelatedTo,
          ErrorMessage: 'ivan@example.com',
        },
      ],
    });
    answer(() =>
      Response.json(
        {
          Messages: [
            { Status: 'success' },
            error(400, ['To[0].Email']),
            error(403, ['From']),
          ],
        },
        { status: 400 }
      )
    );
    const results = await sendWithMailjet(keys, mails);
    expect(statuses(results)).toEqual(['sent', 'rejected', 'unavailable']);
    expect(JSON.stringify(results)).not.toContain('@');
  });
});

describe('Brevo', () => {
  it('sends each message on its own', async () => {
    answer(() => Response.json({ messageId: 'x' }, { status: 201 }));
    expect(statuses(await sendWithBrevo(keys, mails))).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
    expect(requests).toHaveLength(3);
    expect(requests[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(requests[0].headers.get('api-key')).toBe('brevo');
    expect(requests[0].body).toEqual({
      sender: { email: 'sender@example.com', name: 'Secret Santa' },
      to: [{ email: 'ana@example.com' }],
      replyTo: { email: 'host@example.com' },
      subject: 'Hello',
      htmlContent: '<p>HTML</p>',
    });
  });

  it.each([
    [402, { code: 'other' }, 'quota'],
    [400, { code: 'not_enough_credits' }, 'quota'],
    [
      400,
      { code: 'invalid_parameter', message: 'email is not valid in to' },
      'rejected',
    ],
    [
      400,
      { code: 'invalid_parameter', message: 'sender is not valid' },
      'unavailable',
    ],
  ])('reads %s %o', async (status, body, expected) => {
    answer(() => Response.json(body, { status }));
    expect(statuses(await sendWithBrevo(keys, [mails[0]]))).toEqual([expected]);
  });
});

describe.each([
  ['Mailjet', sendWithMailjet],
  ['Brevo', sendWithBrevo],
])('%s when something is wrong', (_name, send) => {
  it.each([401, 403, 429, 302])('can be replaced after %s', async (status) => {
    answer(() => new Response('{}', { status }));
    expect(statuses(await send(keys, [mails[0]]))).toEqual(['unavailable']);
  });

  it('does not guess after a server error, odd answer or lost connection', async () => {
    answer(() => new Response('oops', { status: 502 }));
    expect(statuses(await send(keys, mails))).toEqual(Array(3).fill('unknown'));
    answer(() => Promise.reject(new Error('lost ana@example.com')));
    const lost = await send(keys, mails);
    expect(statuses(lost)).toEqual(Array(3).fill('unknown'));
    expect(JSON.stringify(lost)).not.toContain('@');
  });
});

describe('order of providers', () => {
  const provider = (
    name: string,
    reply: (mail: Mail) => MailResult['status'],
    changes: Partial<Provider> = {}
  ) => {
    const got: string[] = [];
    const entry: Provider = {
      name,
      dailyCap: 100,
      isConfigured: () => true,
      send: async (_env, batch) => {
        got.push(...batch.map(({ to }) => to.split('@')[0]));
        return batch.map(
          (m) => ({ status: reply(m), reason: 'test' }) as MailResult
        );
      },
      ...changes,
    };
    return { entry, got };
  };
  const run = (
    providers: { entry: Provider }[],
    options?: { ignoreCap?: boolean }
  ) =>
    sendThrough(
      providers.map((p) => p.entry),
      env,
      mails,
      options
    );
  const usage = async (name: string) =>
    env.DB.prepare(
      'SELECT count, used_up FROM provider_usage WHERE provider = ?'
    )
      .bind(name)
      .first();

  it('gives only unsent messages to the next one', async () => {
    const answers: Record<string, MailResult['status']> = {
      'ana@example.com': 'sent',
      'ivan@example.com': 'unavailable',
      'marta@example.com': 'rejected',
    };
    const first = provider('first', ({ to }) => answers[to]);
    const second = provider('second', () => 'sent');
    const results = await run([first, second]);
    expect(statuses(results)).toEqual(['sent', 'sent', 'rejected']);
    expect(results.map((r) => r.provider)).toEqual([
      'first',
      'second',
      'first',
    ]);
    expect(second.got).toEqual(['ivan']);
    expect(await usage('first')).toMatchObject({ count: 1 });
  });

  it('never repeats a message that may have been sent', async () => {
    const second = provider('second', () => 'sent');
    const results = await run([provider('first', () => 'unknown'), second]);
    expect(statuses(results)).toEqual(Array(3).fill('unknown'));
    expect(second.got).toEqual([]);

    const broken = provider('broken', () => 'sent', {
      send: () => Promise.reject(new Error('bug')),
    });
    expect(statuses(await run([broken, second]))).toEqual(
      Array(3).fill('unknown')
    );
    expect(second.got).toEqual([]);
  });

  it('skips one that is not set up or used up until the next UTC day', async () => {
    vi.useFakeTimers({
      now: new Date('2026-12-23T23:50:00Z'),
      toFake: ['Date'],
    });
    const off = provider('off', () => 'sent', { isConfigured: () => false });
    const full = provider('full', () => 'quota');
    const last = provider('last', () => 'sent');
    await run([off, full, last]);
    await run([off, full, last]);
    expect(off.got).toEqual([]);
    expect(full.got).toHaveLength(3);
    expect(last.got).toHaveLength(6);
    vi.setSystemTime(new Date('2026-12-24T00:01:00Z'));
    await run([off, full, last]);
    expect(full.got).toHaveLength(6);
  });

  it('keeps to the daily cap, also with simultaneous batches', async () => {
    const capped = provider('capped', () => 'sent', { dailyCap: 7 });
    const all = await Promise.all([
      run([capped]),
      run([capped]),
      run([capped]),
    ]);
    expect(capped.got).toHaveLength(6);
    expect(all.filter((r) => r[0].status === 'quota')).toHaveLength(1);
    expect(await usage('capped')).toMatchObject({ count: 6 });
    expect(statuses(await run([capped], { ignoreCap: true }))).toEqual(
      Array(3).fill('sent')
    );
  });

  it('reports used up only if no provider is just out of order', async () => {
    const full = provider('full', () => 'quota');
    const down = provider('down', () => 'unavailable');
    expect(statuses(await run([full]))).toEqual(Array(3).fill('quota'));
    expect(statuses(await run([full, down]))).toEqual(
      Array(3).fill('unavailable')
    );
    expect(statuses(await run([]))).toEqual(Array(3).fill('unavailable'));
  });
});
