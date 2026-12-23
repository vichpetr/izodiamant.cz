import { getDB } from '@/lib/db';
import { dueFollowUps, dueNextSteps } from '@/lib/quotes/followup';
import { loadInquiryWarning } from '@/lib/quotes/funnel';
import { fetchWorkerReviews, matchJobOptions, pendingReviewMatches, type MatchCandidate, type PendingReviewMatch } from '@/lib/quotes/reviewMatch';
import { reviewsApiUrl } from '@/lib/reviewsApi';
import { REVIEWS_AUTO_KEY, dueReviewRequests, normalizeSalutation, saveSalutation, type ReviewRequest } from '@/lib/quotes/reviews';
import { callQuotesWorker, getWorkerStatus } from '@/lib/quotesWorker';
import { listInbox } from '@/lib/quotesDb';
import { listJobs } from '@/lib/quotes/timeline';
import { loadSnoozed, todayRows } from '@/lib/quotes/today';
import { confirmReviewMatchAction, pollInboxAction, rejectReviewMatchAction, retryInboxAction, reviewsAutoAction } from './actions';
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

export default async function DailyWork({ status }: { status: Awaited<ReturnType<typeof getWorkerStatus>> }) {
  const db = getDB();
  const now = new Date();
  const [inbox, jobs, followUps, nextSteps, reviews, snoozed, reviewsAuto, funnelWarning, reviewMatches] = await Promise.all([
    listInbox(),
    db ? listJobs(db) : [],
    db ? dueFollowUps(db, now).catch(() => []) : [],
    db ? dueNextSteps(db, now).catch(() => []) : [],
    db ? dueReviewRequests(db, now).then(withSalutations, () => []) : [],
    db ? loadSnoozed(db).catch(() => new Map<number, string>()) : new Map<number, string>(),
    db
      ? db.prepare('SELECT value FROM settings WHERE key = ?').bind(REVIEWS_AUTO_KEY).first<{ value: string }>().then((r) => r?.value === '1', () => false)
      : false,
    db ? loadInquiryWarning(db).catch(() => null) : null,
    loadReviewMatches(),
  ]);
  return (
    <>
      <TodayPanel
        rows={todayRows({ jobs, followUps, nextSteps, reviews, snoozed, now })}
        reviewsAuto={reviewsAuto}
        autoAction={reviewsAutoAction}
        funnelWarning={funnelWarning}
        reviewMatches={reviewMatches.pending}
        matchJobs={matchJobOptions(reviewMatches.candidates)}
        matchActions={{ confirm: confirmReviewMatchAction, reject: rejectReviewMatchAction }}
      />
      <InboxPanel status={status} inbox={inbox} pollAction={pollInboxAction} retryAction={retryInboxAction} />
    </>
  );
}
