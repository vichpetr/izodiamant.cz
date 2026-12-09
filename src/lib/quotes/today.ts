import type { FollowUp, NextStep } from './followup';
import type { PendingReviewMatch } from './reviewMatch';
import type { ReviewRequest } from './reviews';

type TodayItem =
  | { type: 'followUp'; value: FollowUp }
  | { type: 'nextStep'; value: NextStep }
  | { type: 'review'; value: ReviewRequest }
  | { type: 'reviewMatch'; value: PendingReviewMatch }
  | { type: 'inbox'; value: number };

export function groupTodayItems({ followUps, nextSteps, reviews, reviewMatches, toSort }: {
  followUps: FollowUp[];
  nextSteps: NextStep[];
  reviews: ReviewRequest[];
  reviewMatches: PendingReviewMatch[];
  toSort: number;
}): { id: string; label: string; items: TodayItem[] }[] {
  return [
    { id: 'odpovedet', label: 'Odpovědět', items: [
      ...nextSteps.map((value): TodayItem => ({ type: 'nextStep', value })),
      ...followUps.filter((f) => f.kind === 'podklady').map((value): TodayItem => ({ type: 'followUp', value })),
    ] },
    { id: 'pripomenout', label: 'Připomenout se', items: followUps.filter((f) => f.kind !== 'podklady').map((value): TodayItem => ({ type: 'followUp', value })) },
    { id: 'hodnoceni', label: 'Poděkovat a hodnocení', items: [
      ...reviews.map((value): TodayItem => ({ type: 'review', value })),
      ...reviewMatches.map((value): TodayItem => ({ type: 'reviewMatch', value })),
    ] },
    { id: 'posta', label: 'Roztřídit poštu', items: toSort > 0 ? [{ type: 'inbox', value: toSort } as TodayItem] : [] },
  ].filter((group) => group.items.length > 0);
}
