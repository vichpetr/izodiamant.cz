// Poděkování za realizaci + prosba o hodnocení. Šablona je sdílená s quotes-workerem
// (src/lib/quotes/reviews.ts); web jen dosadí odkazy z proměnných prostředí, jsou-li nastavené.

import { REVIEW_URLS, reviewEmail, reviewSubject, type ReviewUrls } from './quotes/reviews';

export const reviewUrls: ReviewUrls = {
  google: process.env.NEXT_PUBLIC_GOOGLE_REVIEW_URL || REVIEW_URLS.google,
  firmy: process.env.NEXT_PUBLIC_FIRMY_REVIEW_URL || REVIEW_URLS.firmy,
  facebook: REVIEW_URLS.facebook,
};

export function thankYouSubject(): string {
  return reviewSubject(1);
}

/** Sestaví HTML poděkování. `salutation` je uložené oslovení kontaktu (jinak „Dobrý den,“). */
export function thankYouHtml(salutation: string | null): string {
  return reviewEmail(salutation, 1, reviewUrls).html;
}
