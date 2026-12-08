import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { reviewJob } from '@/lib/quotes/reviewLink';
import { REVIEW_SITES } from '@/lib/quotes/reviews';
import { pageMetadata } from '@/lib/seo';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return {
    ...pageMetadata({ path: `/hodnoceni/${token}`, title: 'Vaše hodnocení', description: 'Podělte se o svou zkušenost se společností IZODIAMANT.' }),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function ReviewPage({ params }: Props) {
  const { token } = await params;
  const db = getDB();
  if (!db || !(await reviewJob(db, token))) notFound();
  const path = `/hodnoceni/${token}`;

  return (
    <main className="min-h-screen bg-neutral-light px-4 pb-20 pt-32 text-neutral-dark">
      <div className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <h1 className="text-3xl font-black">Podělte se o svou zkušenost</h1>
        <p className="mt-4 leading-relaxed">Děkujeme za důvěru. Vaše hodnocení pomůže dalším lidem při výběru firmy pro sanaci zdiva. Vyberte si, kde ho chcete napsat.</p>
        <nav aria-label="Napsat hodnocení" className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {REVIEW_SITES.map((site) => (
            <a
              key={site.key}
              href={`${path}/${site.key}`}
              rel="nofollow noreferrer"
              className="group flex flex-col items-center rounded-2xl border border-neutral-dark/10 px-3 pb-4 pt-5 text-center hover:border-neutral-dark/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/images/email/${site.logo}`} width={136} height={48} alt="" className="h-12 w-[136px] object-contain" />
              <span className="mt-3 rounded-[10px] bg-neutral-dark px-6 py-2.5 text-[13px] font-bold uppercase tracking-wider text-primary group-hover:opacity-90">
                Hodnotit<span className="sr-only"> na {site.label}</span>
              </span>
            </a>
          ))}
        </nav>
        <h2 className="mt-8 text-lg font-bold">Co můžete v hodnocení zmínit?</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Co jsme pro vás dělali?</li>
          <li>Jak probíhala spolupráce?</li>
          <li>Doporučili byste nás?</li>
        </ul>
        <p className="mt-6 text-sm text-neutral-dark/70">Napište vlastními slovy svou zkušenost. Hodnocení je dobrovolné.</p>
      </div>
    </main>
  );
}
