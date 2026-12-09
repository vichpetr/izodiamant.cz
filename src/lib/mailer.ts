// Odesílání e-mailů z webu přes quotes-worker (SMTP schránky Seznam, stejná jako
// u nabídek). Odesílatel je vždy ta schránka (MAILBOX_USER ve quotes-worker/wrangler.toml).

import { callQuotesWorker, isQuotesWorkerAvailable } from './quotesWorker';
import type { EmailAudit } from './quotes/emailAudit';

export interface WebMail {
  to: string;
  subject: string;
  html: string;
  replyTo?: string | null;
  /** Kopie do Odeslaných; vypnout u zpráv do vlastní schránky. */
  saveToSent?: boolean;
  /** Upozornění na poptávku z webu – čtení schránky ho nezpracuje jako novou poptávku. */
  webForm?: boolean;
  /** Message-ID zprávy, na kterou e-mail odpovídá (vlákno zakázky). */
  inReplyTo?: string | null;
  references?: string | null;
  audit?: EmailAudit;
}

export const isMailerAvailable = isQuotesWorkerAvailable;

export async function sendWebMail(mail: WebMail): Promise<{ messageId: string }> {
  return callQuotesWorker<{ messageId: string }>('/mail/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(mail),
  });
}
