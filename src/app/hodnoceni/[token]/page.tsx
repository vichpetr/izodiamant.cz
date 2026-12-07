import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { reviewJob } from '@/lib/quotes/reviewLink';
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
        <nav aria-label="Napsat hodnocení" className="mt-8 flex flex-col gap-3">
          <a href={`${path}/google`} rel="nofollow noreferrer" className="rounded-xl bg-neutral-dark px-5 py-4 text-center font-bold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">Napsat hodnocení na Google</a>
          <a href={`${path}/firmy`} rel="nofollow noreferrer" className="rounded-xl border border-neutral-dark/20 px-5 py-4 text-center font-bold hover:bg-neutral-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">Hodnotit na Mapy.com</a>
          <a href={`${path}/facebook`} rel="nofollow noreferrer" className="rounded-xl border border-neutral-dark/20 px-5 py-4 text-center font-bold hover:bg-neutral-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">Doporučit na Facebooku</a>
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
