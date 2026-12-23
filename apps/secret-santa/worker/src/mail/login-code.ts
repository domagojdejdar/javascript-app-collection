import type { Mail } from './message';

const texts = {
  en: {
    subject: 'Your sign-in code',
    code: 'Your code is',
    hint: 'It works once, for 10 minutes. If you did not ask for it, ignore this email.',
  },
  de: {
    subject: 'Ihr Anmeldecode',
    code: 'Ihr Code lautet',
    hint: 'Er gilt einmal und 10 Minuten lang. Falls Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail.',
  },
  hr: {
    subject: 'Vaš kod za prijavu',
    code: 'Vaš kod je',
    hint: 'Vrijedi jednom, 10 minuta. Ako ga niste zatražili, zanemarite ovu poruku.',
  },
};

export function loginCodeMail(
  to: string,
  code: string,
  language: unknown
): Mail {
  const text =
    language === 'de' || language === 'hr' ? texts[language] : texts.en;
  return {
    to,
    subject: `Secret Santa: ${text.subject}`,
    text: `${text.code} ${code}\n\n${text.hint}\n`,
    html: `<p>${text.code}</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px">${code}</p><p>${text.hint}</p>`,
  };
}
