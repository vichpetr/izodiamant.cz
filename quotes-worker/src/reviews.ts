// Automatická poděkování s prosbou o hodnocení (crm/realizace-a-hodnoceni). Běží v cronu
// jen když je v adminu zapnutý přepínač (settings.reviews_auto = '1'); jinak je posílá
// člověk tlačítkem v „Dnes udělat“. Pravidla a šablona jsou sdílené v src/lib/quotes/reviews.ts.

import { REVIEWS_AUTO_KEY, dueReviewRequests, sendReviewRequest } from '../../src/lib/quotes/reviews';
import { mailboxConfigured, type Env } from './env';
import { sendTransactional } from './mailbox';

/** Nejvýš tolik e-mailů za jeden běh cronu (každých 15 min). */
const PER_RUN = 5;

export async function autoSendReviews(env: Env): Promise<{ sent: number; errors: number } | null> {
  if (!mailboxConfigured(env)) return null;
  const setting = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(REVIEWS_AUTO_KEY).first<{ value: string }>();
  if (setting?.value !== '1') return null;
  const due = (await dueReviewRequests(env.DB)).slice(0, PER_RUN);
  let sent = 0;
  let errors = 0;
  for (const request of due) {
    try {
      await sendReviewRequest(env.DB, request.jobId, (mail) => sendTransactional(env, mail), 'system');
      sent++;
    } catch (err) {
      errors++;
      console.error(`Poděkování k zakázce ${request.jobId} selhalo:`, err instanceof Error ? err.message : err);
    }
  }
  return due.length ? { sent, errors } : null;
}
