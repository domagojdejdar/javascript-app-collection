/**
 * Builds the text of an email as mail servers expect it
 */
export const SENDER_NAME = 'Secret Santa';

export interface Mail {
  to: string;
  /** Who gets the answers, if not the sending mailbox */
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
}

export type MailResult = { provider?: string } & (
  | { status: 'sent' }
  | {
      /**
       * rejected: this address was refused.
       * quota: the daily limit is reached.
       * unavailable: not sent, another provider may be tried.
       * unknown: handed over, but the answer never came. Never retry by itself.
       */
      status: 'rejected' | 'quota' | 'unavailable' | 'unknown';
      /** Never contains an address or a name */
      reason: string;
    }
);

export interface Sender {
  name: string;
  address: string;
}

const encoder = new TextEncoder();
const base64 = (text: string) =>
  btoa(
    Array.from(encoder.encode(text), (byte) => String.fromCharCode(byte)).join(
      ''
    )
  );
const oneLine = (text: string) => text.replace(/[\r\n]+/g, ' ');

/** Encoded words may be 75 characters long, which is 45 bytes of text */
function encodeHeader(text: string): string {
  const parts = [''];
  let bytes = 0;
  for (const character of oneLine(text)) {
    const size = encoder.encode(character).length;
    if (bytes + size > 42) {
      parts.push('');
      bytes = 0;
    }
    parts[parts.length - 1] += character;
    bytes += size;
  }
  return parts.map((part) => `=?UTF-8?B?${base64(part)}?=`).join('\r\n ');
}

const encodeBody = (text: string) =>
  (base64(text).match(/.{1,76}/g) ?? []).join('\r\n');

export function buildMessage(
  mail: Mail,
  from: Sender,
  id: string,
  now: Date
): string {
  const boundary = `part-${id}`;
  const part = (type: string, content: string) => [
    `--${boundary}`,
    `Content-Type: ${type}; charset=UTF-8`,
    'Content-Transfer-Encoding: base64',
    '',
    encodeBody(content),
  ];

  return [
    `From: ${encodeHeader(from.name)}`,
    ` <${oneLine(from.address)}>`,
    `To: <${oneLine(mail.to)}>`,
    ...(mail.replyTo ? [`Reply-To: <${oneLine(mail.replyTo)}>`] : []),
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${oneLine(from.address).split('@')[1]}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    ...part('text/plain', mail.text),
    ...part('text/html', mail.html),
    `--${boundary}--`,
  ].join('\r\n');
}
