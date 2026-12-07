import { getDB } from '@/lib/db';
import { reviewLink } from '@/lib/quotes/reviewLink';
import ActionForm from '../ActionForm';
import { createReviewLinkAction } from './reviewLinkActions';
import { cardCls, headingCls, primarySmall } from './ui';

export default async function ReviewLinkCard({ jobId }: { jobId: number }) {
  const job = await getDB()?.prepare('SELECT review_token FROM jobs WHERE id = ?').bind(jobId).first<{ review_token: string | null }>();
  const url = job?.review_token ? reviewLink(job.review_token) : null;
  return (
    <section className={`${cardCls} space-y-3`}>
      <h2 className={headingCls}>Odkaz na hodnocení zakázky</h2>
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="block break-all text-sm font-bold text-primary-ink underline">{url}</a>
      ) : (
        <ActionForm action={createReviewLinkAction}>
          <input type="hidden" name="job_id" value={jobId} />
          <button type="submit" className={primarySmall}>Vytvořit odkaz na hodnocení</button>
        </ActionForm>
      )}
    </section>
  );
}
