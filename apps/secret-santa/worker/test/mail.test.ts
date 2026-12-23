import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { sendWithGmail } from '../src/mail/gmail';
import { buildMessage, type Mail } from '../src/mail/message';
import { fakeSmtp, type Script } from './fake-smtp';

const mail = (changes: Partial<Mail> = {}): Mail => ({
  to: 'ana@example.com',
  subject: 'Hello',
  text: 'Plain text',
  html: '<p>HTML</p>',
  ...changes,
});
const decode = (base64: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0))
  );
const headerOf = (message: string, name: string) => {
  const head = message.split('\r\n\r\n')[0].replace(/\r\n /g, ' ');
  const lines = head.split('\r\n').filter((l) => l.startsWith(`${name}: `));
  expect(lines).toHaveLength(1);
  return lines[0]
    .slice(name.length + 2)
    .replace(/\?= =\?UTF-8\?B\?/g, '?==?UTF-8?B?')
    .replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_m, part) => decode(part));
};
const bodiesOf = (message: string) =>
  [...message.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n--/g)].map((m) =>
    decode(m[1])
  );
const send = async (script?: Script, mails = [mail()]) => {
  const server = fakeSmtp(script);
  const results = await sendWithGmail(env, mails, server.connect);
  return { server, results, statuses: results.map((r) => r.status) };
};
const forPerson =
  (name: string, reply: string): Script =>
  (command) =>
    command === `RCPT TO:<${name}@example.com>` ? reply : undefined;
const three = ['ana', 'ivan', 'marta'].map((name) =>
  mail({ to: `${name}@example.com` })
);

describe('building a message', () => {
  const build = (changes: Partial<Mail>) =>
    buildMessage(
      mail(changes),
      { name: 'Tajni Djed Mraz', address: 'sender@example.com' },
      'id-1',
      new Date('2026-12-23T18:00:00Z')
    );

  it('keeps accents in the subject and both bodies', () => {
    const subject = 'Tajni Djed Mraz: Božić čćžšđ 🎅 '.repeat(4).trim();
    const message = build({
      subject,
      text: 'Željko\nĐurđa',
      html: '<b>Željko</b>',
    });
    expect(headerOf(message, 'Subject')).toBe(subject);
    expect(bodiesOf(message)).toEqual(['Željko\nĐurđa', '<b>Željko</b>']);
    expect(message).toMatch(/^[\x20-\x7e\r\n]*$/);
    for (const line of message.split('\r\n')) {
      expect(line.length).toBeLessThanOrEqual(78);
    }
  });

  it('has the headers mail apps expect', () => {
    const message = build({});
    expect(headerOf(message, 'From')).toBe(
      'Tajni Djed Mraz <sender@example.com>'
    );
    expect(headerOf(message, 'To')).toBe('<ana@example.com>');
    expect(headerOf(message, 'Date')).toBe('Wed, 23 Dec 2026 18:00:00 +0000');
    expect(headerOf(message, 'Message-ID')).toBe('<id-1@example.com>');
  });

  it('cannot be given extra headers', () => {
    const message = build({ subject: 'Hi\r\nBcc: evil@example.com\n\nBody' });
    expect(message.split('\r\n').some((l) => l.startsWith('Bcc'))).toBe(false);
    expect(headerOf(message, 'Subject')).toBe('Hi Bcc: evil@example.com Body');
  });
});

describe('sending through Gmail', () => {
  it('does not blame the addresses when Gmail blocks the sender', async () => {
    const { statuses } = await send(
      (command) =>
        command.startsWith('RCPT') ? '550 5.7.1 Blocked\r\n' : undefined,
      three
    );
    expect(statuses).toEqual(Array(3).fill('unavailable'));
  });

  it('sends several mails over one connection', async () => {
    const { server, statuses } = await send(undefined, three.slice(0, 2));
    expect(statuses).toEqual(['sent', 'sent']);
    expect(server.connections).toBe(1);
    expect(server.commands).toEqual([
      'EHLO secret-santa.local',
      `AUTH PLAIN ${btoa('\0sender@example.com\0test-app-password')}`,
      'MAIL FROM:<sender@example.com>',
      'RCPT TO:<ana@example.com>',
      'DATA',
      'MAIL FROM:<sender@example.com>',
      'RCPT TO:<ivan@example.com>',
      'DATA',
      'QUIT',
    ]);
    expect(server.messages).toHaveLength(2);
  });

  it('accepts app passwords typed with spaces', async () => {
    const server = fakeSmtp();
    await sendWithGmail(
      { ...env, GMAIL_APP_PASSWORD: ' test-app -password ' },
      [mail()],
      server.connect
    );
    expect(server.commands[1]).toBe(
      `AUTH PLAIN ${btoa('\0sender@example.com\0test-app-password')}`
    );
  });

  it('understands long replies arriving in pieces', async () => {
    const { statuses } = await send((command) =>
      command.startsWith('EHLO')
        ? [
            '250-smtp',
            '.gmail.com\r\n25',
            '0-SIZE 35\r\n250',
            ' AUTH PLAIN\r',
            '\n',
          ]
        : undefined
    );
    expect(statuses).toEqual(['sent']);
  });

  it.each([
    ['a wrong password', 'AUTH', '535 5.7.8 rejected\r\n'],
    ['a busy server', 'connect', '421 4.3.0 try later\r\n'],
    ['a server that hangs up', 'EHLO', 'close'],
  ])('is unavailable for everyone after %s', async (_name, at, reply) => {
    const { statuses, server } = await send(
      (command) => (command.startsWith(at) ? reply : undefined),
      three
    );
    expect(statuses).toEqual(['unavailable', 'unavailable', 'unavailable']);
    expect(server.messages).toHaveLength(0);
  });

  it('is unavailable when connecting fails or details are missing', async () => {
    const refuse = () => {
      throw new Error('no route');
    };
    expect(await sendWithGmail(env, [mail()], refuse)).toMatchObject([
      { status: 'unavailable' },
    ]);
    const server = fakeSmtp();
    expect(
      await sendWithGmail({ ...env, GMAIL_USER: '' }, [mail()], server.connect)
    ).toMatchObject([{ status: 'unavailable' }]);
    expect(server.connections).toBe(0);
  });

  it('continues after one refused address', async () => {
    const { statuses, server } = await send(
      forPerson('ivan', '550 5.1.1 no such user\r\n'),
      three
    );
    expect(statuses).toEqual(['sent', 'rejected', 'sent']);
    expect(server.commands).toContain('RSET');
  });

  it('does not call a temporary problem a wrong address', async () => {
    const { statuses } = await send(
      forPerson('ivan', '451 4.3.0 try later\r\n'),
      three
    );
    expect(statuses).toEqual(['sent', 'unavailable', 'sent']);
  });

  it.each(['RCPT TO:<ivan@example.com>', 'message'])(
    'stops when the daily limit is reached at %s',
    async (at) => {
      let messages = 0;
      const { statuses } = await send((command) => {
        if (command === 'message') messages += 1;
        const now =
          at === 'message' ? command === at && messages === 2 : command === at;
        return now
          ? '550-5.4.5 Daily user sending limit\r\n550 5.4.5 exceeded\r\n'
          : undefined;
      }, three);
      expect(statuses).toEqual(['sent', 'quota', 'quota']);
    }
  );

  it('does not know the result if the connection drops after the message', async () => {
    let messages = 0;
    const { statuses } = await send((command) => {
      if (command === 'message') messages += 1;
      return command === 'message' && messages === 2 ? 'close' : undefined;
    }, three);
    expect(statuses).toEqual(['sent', 'unknown', 'unavailable']);
  });

  it('still counts a mail as sent if saying goodbye fails', async () => {
    const { statuses } = await send((command) =>
      command === 'QUIT' ? 'close' : undefined
    );
    expect(statuses).toEqual(['sent']);
  });

  it.each([
    'a@example.com>\r\nRCPT TO:<evil@example.com',
    'a b@example.com',
    'no-at-sign',
    'željko@example.com',
    '',
  ])('never hands over the address %j', async (to) => {
    const { statuses, server } = await send(undefined, [mail({ to }), mail()]);
    expect(statuses).toEqual(['rejected', 'sent']);
    expect(server.commands.filter((c) => c.startsWith('RCPT'))).toEqual([
      'RCPT TO:<ana@example.com>',
    ]);
  });

  it('keeps addresses, passwords and server texts out of the reasons', async () => {
    const { results } = await send(
      forPerson('ana', '550 5.1.1 ana@example.com test-app-password\r\n')
    );
    expect(results).toEqual([{ status: 'rejected', reason: 'RCPT 550 5.1.1' }]);
  });
});
