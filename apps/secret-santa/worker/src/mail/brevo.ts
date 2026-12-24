/**
 * Sends email through Brevo: https://developers.brevo.com/reference/sendtransacemail
 */
import type { Env } from '../env';
import { post, safeCode } from './http-provider';
import { SENDER_NAME, type Mail, type MailResult } from './message';

async function sendOne(
  env: Pick<Env, 'GMAIL_USER' | 'BREVO_KEY'>,
  mail: Mail
): Promise<MailResult> {
  const answer = await post(
    'https://api.brevo.com/v3/smtp/email',
    { 'api-key': env.BREVO_KEY?.trim() ?? '' },
    {
      sender: { email: env.GMAIL_USER.trim(), name: SENDER_NAME },
      to: [{ email: mail.to }],
      ...(mail.replyTo ? { replyTo: { email: mail.replyTo } } : {}),
      subject: mail.subject,
      // Brevo takes either HTML or plain text, not both
      htmlContent: mail.html,
    }
  );
  if (!('body' in answer)) return answer;
  if (answer.status < 300) return { status: 'sent' };

  const code = safeCode(answer.body?.code);
  const reason = `HTTP ${answer.status} ${code}`.trim();
  if (
    answer.status === 402 ||
    ['not_enough_credits', 'Insufficient credits'].includes(code)
  ) {
    return { status: 'quota', reason };
  }
  const isAboutAddress =
    answer.status === 400 &&
    /\b(to|recipients?)\b/i.test(String(answer.body?.message)) &&
    !/\bsender\b/i.test(String(answer.body?.message));
  return { status: isAboutAddress ? 'rejected' : 'unavailable', reason };
}

export const sendWithBrevo = (
  env: Pick<Env, 'GMAIL_USER' | 'BREVO_KEY'>,
  mails: Mail[]
): Promise<MailResult[]> =>
  Promise.all(mails.map((mail) => sendOne(env, mail)));
