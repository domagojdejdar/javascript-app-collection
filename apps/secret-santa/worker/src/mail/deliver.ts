import type { Env } from '../env';
import { sendWithBrevo } from './brevo';
import { sendWithGmail } from './gmail';
import { sendWithMailjet } from './mailjet';
import type { Mail, MailResult } from './message';
import { settleQuota, takeQuota } from './usage';

export interface Provider {
  name: string;
  /** Emails per UTC day */
  dailyCap: number;
  isConfigured(env: Env): boolean;
  /** One result per mail, in the same order */
  send(env: Env, mails: Mail[]): Promise<MailResult[]>;
}

export interface DeliverOptions {
  /** For sign-in codes, which should not wait because of other emails */
  ignoreCap?: boolean;
}

/** The first one that can send does. Every one sends as GMAIL_USER. */
const PROVIDERS: Provider[] = [
  {
    name: 'gmail',
    // Google's own limit is believed to be about 500
    dailyCap: 400,
    isConfigured: (env) => Boolean(env.GMAIL_USER && env.GMAIL_APP_PASSWORD),
    send: (env, mails) => sendWithGmail(env, mails),
  },
  {
    name: 'mailjet',
    dailyCap: 200,
    isConfigured: (env) =>
      Boolean(env.GMAIL_USER && env.MAILJET_KEY && env.MAILJET_SECRET),
    send: sendWithMailjet,
  },
  {
    name: 'brevo',
    dailyCap: 300,
    isConfigured: (env) => Boolean(env.GMAIL_USER && env.BREVO_KEY),
    send: sendWithBrevo,
  },
];

/**
 * Only messages that surely were not sent go to the next provider.
 *
 * @returns one result per mail, in the same order. Never throws.
 */
export async function sendThrough(
  providers: Provider[],
  env: Env,
  mails: Mail[],
  { ignoreCap = false }: DeliverOptions = {}
): Promise<MailResult[]> {
  const results: MailResult[] = mails.map(() => ({
    status: 'unavailable',
    reason: 'no provider is set up',
  }));
  let waiting = mails.map((_mail, index) => index);
  let onlyQuota = true;

  for (const { name, dailyCap, isConfigured, send } of providers) {
    if (waiting.length === 0) break;
    if (!isConfigured(env)) continue;

    const cap = ignoreCap ? Number.MAX_SAFE_INTEGER : dailyCap;
    let answers: MailResult[];
    try {
      const count = waiting.length;
      if (await takeQuota(env.DB, name, count, cap, ignoreCap)) {
        const batch = waiting.map((index) => mails[index]);
        answers = await send(env, batch).catch((): MailResult[] =>
          batch.map(() => ({ status: 'unknown', reason: 'stopped early' }))
        );
        const notSent = answers.filter(
          ({ status }) => status !== 'sent' && status !== 'unknown'
        ).length;
        const isUsedUp = answers.some(({ status }) => status === 'quota');
        if (notSent > 0) {
          // What was sent stays sent, even if this cannot be saved
          await settleQuota(env.DB, name, notSent, isUsedUp).catch(
            () => undefined
          );
        }
      } else {
        answers = waiting.map(() => ({ status: 'quota', reason: 'daily cap' }));
      }
    } catch {
      answers = waiting.map(() => ({
        status: 'unavailable',
        reason: 'database',
      }));
    }

    waiting.forEach((index, i) => {
      results[index] = { ...answers[i], provider: name };
    });
    if (answers.some(({ status }) => status === 'unavailable')) {
      onlyQuota = false;
    }
    waiting = waiting.filter((index) =>
      ['quota', 'unavailable'].includes(results[index].status)
    );
  }

  // "Used up" promises that it works again tomorrow
  if (!onlyQuota) {
    for (const index of waiting) {
      results[index] = {
        ...results[index],
        status: 'unavailable',
      } as MailResult;
    }
  }
  return results;
}

type Deliver = (
  env: Env,
  mails: Mail[],
  options?: DeliverOptions
) => Promise<MailResult[]>;

const useProviders: Deliver = (env, mails, options) =>
  sendThrough(PROVIDERS, env, mails, options);
let current = useProviders;

/** Lets tests replace the real providers. Null brings them back. */
export function deliverWith(replacement: Deliver | null): void {
  current = replacement ?? useProviders;
}

export const deliver: Deliver = (env, mails, options) =>
  current(env, mails, options);
