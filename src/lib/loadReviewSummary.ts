import 'server-only';

import { reviewsApiUrl } from './reviewsApi';
import { EMPTY_REVIEW_SUMMARY, parseReviewSummary, type ReviewSummary } from './reviewSummary';

export async function loadReviewSummary(): Promise<ReviewSummary> {
  const url = reviewsApiUrl();
  if (!url) return EMPTY_REVIEW_SUMMARY;

  try {
    const response = await fetch(url, {
      cache: 'force-cache',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return EMPTY_REVIEW_SUMMARY;
    return parseReviewSummary(await response.json());
  } catch {
    return EMPTY_REVIEW_SUMMARY;
  }
}
