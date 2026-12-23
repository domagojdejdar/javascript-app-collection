/**
 * Sends email through Gmail's mail server with an app password
 */
import { connect as openSocket } from 'cloudflare:sockets';
import type { Env } from '../env';
import { buildMessage, type Mail } from './message';

export type MailResult =
  | { status: 'sent' }
  | {
      /**
       * rejected: this address was refused.
       * quota: the daily limit is reached.
       * unavailable: not sent, another provider may be tried.
       * unknown: handed over, but the answer never came. Never retry by itself.
       */
      status: 'rejected' | 'quota' | 'unavailable' | 'unknown';
      reason: string;
    };

const TIME_LIMIT_MS = 25_000;
const SENDER_NAME = 'Secret Santa';

interface Reply {
  code: number;
  /** For example "5.1.1", empty if the server sent none */
  detail: string;
}

class Conversation {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private readonly writer: WritableStreamDefaultWriter<Uint8Array>;
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();
  private buffer = '';

  constructor(socket: Socket) {
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
  }

  /** Long replies use "250-..." lines and end with "250 ..." */
  async reply(): Promise<Reply> {
    for (;;) {
      const match = this.buffer.match(
        /^(?:\d{3}-[^\r\n]*\r\n)*(\d{3})(?: (\d\.\d{1,3}\.\d{1,3})?[^\r\n]*)?\r\n/
      );
      if (match) {
        this.buffer = this.buffer.slice(match[0].length);
        return { code: Number(match[1]), detail: match[2] ?? '' };
      }
      const { value, done } = await this.reader.read();
      if (done) throw new Error('connection closed');
      this.buffer += this.decoder.decode(value, { stream: true });
    }
  }

  async say(text: string): Promise<Reply> {
    await this.writer.write(this.encoder.encode(`${text}\r\n`));
    return this.reply();
  }
}

const reasonOf = (step: string, { code, detail }: Reply) =>
  `${step} ${code} ${detail}`.trim();

function refusal(step: string, reply: Reply): MailResult {
  const reason = reasonOf(step, reply);
  if (reply.detail === '5.4.5') return { status: 'quota', reason };
  const aboutThisMail = step === 'RCPT' || step === 'message';
  return {
    status: aboutThisMail && reply.code >= 500 ? 'rejected' : 'unavailable',
    reason,
  };
}

/** Mail servers without special support only take plain ASCII addresses */
const isSafeAddress = (address: string) =>
  /^[!-;=?-~]+@[a-z0-9.-]+$/i.test(address) && !/["(),:;\\]/.test(address);

async function sendOne(
  server: Conversation,
  user: string,
  mail: Mail
): Promise<MailResult> {
  const steps = [
    ['MAIL', `MAIL FROM:<${user}>`, 250],
    ['RCPT', `RCPT TO:<${mail.to}>`, 250],
    ['DATA', 'DATA', 354],
  ] as const;
  for (const [step, command, expected] of steps) {
    const reply = await server.say(command);
    if (reply.code !== expected) return refusal(step, reply);
  }

  const message = buildMessage(
    mail,
    { name: SENDER_NAME, address: user },
    crypto.randomUUID(),
    new Date()
  );
  let reply: Reply;
  try {
    reply = await server.say(`${message}\r\n.`);
  } catch {
    return { status: 'unknown', reason: 'no answer after the message' };
  }
  return reply.code === 250 ? { status: 'sent' } : refusal('message', reply);
}

async function signIn(
  server: Conversation,
  user: string,
  password: string
): Promise<MailResult | null> {
  const greeting = await server.reply();
  if (greeting.code !== 220) return refusal('connect', greeting);
  const hello = await server.say('EHLO secret-santa.local');
  if (hello.code !== 250) return refusal('EHLO', hello);
  const auth = await server.say(`AUTH PLAIN ${btoa(`\0${user}\0${password}`)}`);
  return auth.code === 235 ? null : refusal('AUTH', auth);
}

/**
 * @returns one result per mail, in the same order. Never throws.
 */
export async function sendWithGmail(
  env: Pick<Env, 'GMAIL_USER' | 'GMAIL_APP_PASSWORD'>,
  mails: Mail[],
  connect: () => Socket = () =>
    openSocket(
      { hostname: 'smtp.gmail.com', port: 465 },
      { secureTransport: 'on', allowHalfOpen: false }
    )
): Promise<MailResult[]> {
  const results: MailResult[] = [];
  const fillWith = (result: MailResult) => {
    while (results.length < mails.length) results.push(result);
    return results;
  };

  const user = env.GMAIL_USER?.trim();
  // Google shows app passwords with spaces
  const password = env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  if (!user || !password) {
    return fillWith({ status: 'unavailable', reason: 'not configured' });
  }

  let socket: Socket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const opened = connect();
    socket = opened;
    timer = setTimeout(() => void opened.close(), TIME_LIMIT_MS);
    const server = new Conversation(opened);

    const refused = await signIn(server, user, password);
    if (refused) return fillWith(refused);

    for (const mail of mails) {
      if (!isSafeAddress(mail.to)) {
        results.push({ status: 'rejected', reason: 'invalid address' });
        continue;
      }
      const result = await sendOne(server, user, mail);
      results.push(result);
      if (result.status === 'quota') return fillWith(result);
      if (result.status === 'unknown') break;
      if (result.status !== 'sent') await server.say('RSET');
    }
    if (results.length === mails.length) {
      await server.say('QUIT').catch(() => undefined);
    }
  } catch {
    // Everything not yet answered was never handed over
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    await socket?.close().catch(() => undefined);
  }
  return fillWith({ status: 'unavailable', reason: 'no connection' });
}
