'use client';

import { useState, useEffect } from 'react';
import { reviewsApiUrl } from './reviewsApi';
import { EMPTY_REVIEW_SUMMARY, parseReviewSummary, type ReviewSummary } from './reviewSummary';

export type { ReviewSummary, SourceSummary } from './reviewSummary';

export function useReviewSummary(initialSummary: ReviewSummary = EMPTY_REVIEW_SUMMARY): ReviewSummary {
  const workerUrl = reviewsApiUrl();

  const [summary, setSummary] = useState<ReviewSummary>(initialSummary);

  useEffect(() => {
    if (!workerUrl) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(workerUrl);
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;

        setSummary(parseReviewSummary(json));
      } catch {
        return;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [workerUrl]);

  return summary;
}
