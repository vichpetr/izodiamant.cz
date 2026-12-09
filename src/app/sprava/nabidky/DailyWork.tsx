import { getDB } from '@/lib/db';
import { dueFollowUps, dueNextSteps } from '@/lib/quotes/followup';
import { loadInquiryWarning } from '@/lib/quotes/funnel';
import { fetchWorkerReviews, matchJobOptions, pendingReviewMatches, type MatchCandidate, type PendingReviewMatch } from '@/lib/quotes/reviewMatch';
import { reviewsApiUrl } from '@/lib/reviewsApi';
import { REVIEWS_AUTO_KEY, dueReviewRequests, normalizeSalutation, saveSalutation, type ReviewRequest } from '@/lib/quotes/reviews';
import { callQuotesWorker, getWorkerStatus } from '@/lib/quotesWorker';
import { listInbox, listQuotes } from '@/lib/quotesDb';
import {
  assignInboxAction,
  confirmReviewMatchAction,
  followUpDraftAction,
  followUpSendAction,
  markLostAction,
  pollInboxAction,
  realizeJobAction,
  rejectReviewMatchAction,
  retryInboxAction,
  reviewSendAction,
  reviewStatusAction,
  reviewsAutoAction,
  setNextStepAction,
  snoozeFollowUpAction,
} from './actions';
import InboxPanel from './InboxPanel';
import TodayPanel from './TodayPanel';

/**
 * Kontaktům, kterým se má poděkovat a ještě nemají oslovení, ho jednou navrhne AI
 * a uloží (příště se už neptá). Selhání nevadí – v e-mailu pak bude „Dobrý den,“.
 */
async function withSalutations(reviews: ReviewRequest[]): Promise<ReviewRequest[]> {
  const db = getDB();
  return Promise.all(
    reviews.map(async (r) => {
      if (r.salutation || !db) return r;
      try {
        const res = await callQuotesWorker<{ salutation: string | null }>('/ai/salutation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: r.customerName }),
        });
        const salutation = normalizeSalutation(res.salutation);
        if (salutation) await saveSalutation(db, r.customerId, salutation);
        return { ...r, salutation };
      } catch {
        return r;
      }
    }),
  );
}

async function loadReviewMatches(): Promise<{ pending: PendingReviewMatch[]; candidates: MatchCandidate[] }> {
  const db = getDB();
  if (!db) return { pending: [], candidates: [] };
  return pendingReviewMatches(db, await fetchWorkerReviews(reviewsApiUrl())).catch(() => ({ pending: [], candidates: [] }));
}

export default async function DailyWork({ status, mobileQueue = false }: { status: Awaited<ReturnType<typeof getWorkerStatus>>; mobileQueue?: boolean }) {
  const db = getDB();
  const [quotes, inbox, followUps, nextSteps, reviews, reviewsAuto, funnelWarning, reviewMatches] = await Promise.all([
    listQuotes(),
    listInbox(),
    db ? dueFollowUps(db).catch(() => []) : [],
    db ? dueNextSteps(db).catch(() => []) : [],
    db ? dueReviewRequests(db).then(withSalutations, () => []) : [],
    db
      ? db.prepare('SELECT value FROM settings WHERE key = ?').bind(REVIEWS_AUTO_KEY).first<{ value: string }>().then((r) => r?.value === '1', () => false)
      : false,
    db ? loadInquiryWarning(db).catch(() => null) : null,
    loadReviewMatches(),
  ]);
  return (
    <>
      <TodayPanel
        mobileQueue={mobileQueue}
        funnelWarning={funnelWarning}
        followUps={followUps}
        nextSteps={nextSteps}
        toSort={inbox.filter((m) => m.status === 'dotaz' && !m.quote_id).length}
        sendEnabled={Boolean(status?.sendEnabled)}
        draftAction={followUpDraftAction}
        sendAction={followUpSendAction}
        snoozeAction={snoozeFollowUpAction}
        lostAction={markLostAction}
        nextStepAction={setNextStepAction}
        reviews={reviews}
        reviewsAuto={reviewsAuto}
        reviewActions={{ send: reviewSendAction, status: reviewStatusAction, realize: realizeJobAction, auto: reviewsAutoAction }}
        reviewMatches={reviewMatches.pending}
        matchJobs={matchJobOptions(reviewMatches.candidates)}
        matchActions={{ confirm: confirmReviewMatchAction, reject: rejectReviewMatchAction }}
      />
      <InboxPanel
        status={status}
        inbox={inbox}
        quotes={quotes
          .filter((q) => q.status !== 'odmitnuto')
          .map((q) => ({ id: q.id, label: [q.number ?? `#${q.id}`, q.client_name, q.city].filter(Boolean).join(' · ') }))}
        pollAction={pollInboxAction}
        retryAction={retryInboxAction}
        assignAction={assignInboxAction}
      />
    </>
  );
}
