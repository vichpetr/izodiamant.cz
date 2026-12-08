import { getDB } from '@/lib/db';
import { isReviewPlatform, recordReviewClick } from '@/lib/quotes/reviewLink';
import { REVIEW_URLS } from '@/lib/quotes/reviews';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string; platforma: string }> }) {
  const { token, platforma } = await params;
  const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
  const db = getDB();
  if (!db || !isReviewPlatform(platforma) || !(await recordReviewClick(db, token, platforma))) {
    return new Response('Nenalezeno.', { status: 404, headers });
  }
  return new Response(null, { status: 302, headers: { ...headers, Location: REVIEW_URLS[platforma] } });
}
