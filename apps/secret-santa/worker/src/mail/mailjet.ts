/**
 * Sends email through Mailjet: https://dev.mailjet.com/email/guides/send-api-v31/
 */
import type { Env } from '../env';
import { post, safeCode } from './http-provider';
import { SENDER_NAME, type Mail, type MailResult } from './message';

function readOne(message: any): MailResult {
  if (message?.Status === 'success') return { status: 'sent' };
  const error = message?.Errors?.[0];
  if (!error) return { status: 'unknown', reason: 'unclear answer' };

  const reason = `HTTP ${Number(error.StatusCode)} ${safeCode(error.ErrorCode)}`;
  if (error.StatusCode >= 500) return { status: 'unknown', reason };
  const isAboutAddress =
    error.StatusCode === 400 &&
    [error.ErrorRelatedTo].flat().some((field) => /^To\b/.test(String(field)));
  return { status: isAboutAddress ? 'rejected' : 'unavailable', reason };
}

export async function sendWithMailjet(
  env: Pick<Env, 'GMAIL_USER' | 'MAILJET_KEY' | 'MAILJET_SECRET'>,
  mails: Mail[]
): Promise<MailResult[]> {
  const key = `${env.MAILJET_KEY?.trim()}:${env.MAILJET_SECRET?.trim()}`;
  const answer = await post(
    'https://api.mailjet.com/v3.1/send',
    { Authorization: `Basic ${btoa(key)}` },
    {
      Messages: mails.map((mail) => ({
        From: { Email: env.GMAIL_USER.trim(), Name: SENDER_NAME },
        To: [{ Email: mail.to }],
        ...(mail.replyTo ? { ReplyTo: { Email: mail.replyTo } } : {}),
        Subject: mail.subject,
        TextPart: mail.text,
        HTMLPart: mail.html,
        // The link holds the match, so it must arrive unchanged
        TrackClicks: 'disabled',
        TrackOpens: 'disabled',
      })),
    }
  );
  if (!('body' in answer)) return mails.map(() => answer);

  const messages = answer.body?.Messages;
  if (Array.isArray(messages) && messages.length === mails.length) {
    return messages.map(readOne);
  }
  return mails.map(() => ({
    status: answer.status < 300 ? 'unknown' : 'unavailable',
    reason: `HTTP ${answer.status}`,
  }));
}
