// Odkazy na hodnocení pro poděkování (šablona je v src/lib/quotes/reviews.ts);
// web je přebírá z proměnných prostředí, jsou-li nastavené.

import { REVIEW_URLS, type ReviewUrls } from './quotes/reviews';

export const reviewUrls: ReviewUrls = {
  google: process.env.NEXT_PUBLIC_GOOGLE_REVIEW_URL || REVIEW_URLS.google,
  firmy: process.env.NEXT_PUBLIC_FIRMY_REVIEW_URL || REVIEW_URLS.firmy,
  facebook: REVIEW_URLS.facebook,
};
