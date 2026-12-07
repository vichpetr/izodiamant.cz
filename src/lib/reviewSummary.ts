export interface SourceSummary {
  rating: number;
  count: number;
  url: string;
}

export interface ReviewSummary {
  firmy: SourceSummary | null;
  google: SourceSummary | null;
}

export const EMPTY_REVIEW_SUMMARY: ReviewSummary = { firmy: null, google: null };

function sourceSummary(source: unknown, url: string): SourceSummary | null {
  if (!source || typeof source !== 'object') return null;
  const { rating, count, error } = source as Record<string, unknown>;
  return !error && typeof rating === 'number' &&
    Number.isFinite(rating) && rating >= 1 && rating <= 5 &&
    typeof count === 'number' && Number.isInteger(count) && count > 0
    ? { rating, count, url }
    : null;
}

export function parseReviewSummary(data: unknown): ReviewSummary {
  if (!data || typeof data !== 'object') return EMPTY_REVIEW_SUMMARY;
  const json = data as Record<string, unknown>;
  const sources = json.sources && typeof json.sources === 'object'
    ? json.sources as Record<string, unknown>
    : null;

  return {
    firmy: sourceSummary(json.sources ? sources?.firmy : json,
      process.env.NEXT_PUBLIC_FIRMY_PROFILE_URL || 'https://www.firmy.cz/detail/13505805-izodiamant-nove-hrady-mokra-lhota.html'),
    google: sourceSummary(sources?.google,
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_URL || 'https://www.google.com/maps?cid=11693549259963803968'),
  };
}
