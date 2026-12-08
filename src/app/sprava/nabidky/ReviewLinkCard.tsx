import { getDB } from '@/lib/db';
import { ensureReviewToken, reviewLink } from '@/lib/quotes/reviewLink';
import { siteOrigin } from '../siteOrigin';
import { cardCls, headingCls } from './ui';

export default async function ReviewLinkCard({ jobId }: { jobId: number }) {
  const db = getDB();
  if (!db) return null;
  const url = reviewLink(await ensureReviewToken(db, jobId), await siteOrigin());
  return (
    <section className={`${cardCls} space-y-3`}>
      <h2 className={headingCls}>Odkaz na hodnocení zakázky</h2>
      <a href={url} target="_blank" rel="noreferrer" className="block break-all rounded text-sm font-bold text-primary-ink underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink">{url}</a>
      <p className="text-sm text-neutral-dark/70">Stejný odkaz je v děkovném e-mailu.</p>
    </section>
  );
}
