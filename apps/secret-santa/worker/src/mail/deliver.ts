import type { Env } from '../env';
import { sendWithGmail, type MailResult } from './gmail';
import type { Mail } from './message';

type Deliver = (env: Env, mails: Mail[]) => Promise<MailResult[]>;

const useProviders: Deliver = (env, mails) => sendWithGmail(env, mails);
let current = useProviders;

/** Lets tests replace the real providers. Null brings them back. */
export function deliverWith(replacement: Deliver | null): void {
  current = replacement ?? useProviders;
}

export const deliver: Deliver = (env, mails) => current(env, mails);
