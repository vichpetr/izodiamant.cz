import type { Metadata } from 'next';
import Link from 'next/link';
import { getDB } from '@/lib/db';
import { listJobs } from '@/lib/quotes/timeline';
import { listCustomerOptions } from '@/lib/quotesDb';
import SpravaNav from '../SpravaNav';
import { createQuoteAction } from '../nabidky/actions';
import NewQuoteModal from '../nabidky/NewQuoteModal';
import JobList from './JobList';
import { requireAdmin } from './auth';

export const metadata: Metadata = { title: 'Zakázky', robots: { index: false, follow: false } };

const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

export default async function ZakazkyPage({ searchParams }: { searchParams: Promise<{ filtr?: string; q?: string }> }) {
  const email = await requireAdmin(true);
  const params = await searchParams;
  const db = getDB();
  const [jobs, customers] = await Promise.all([db ? listJobs(db) : [], listCustomerOptions()]);
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-6 max-sm:pb-[calc(160px+env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-black uppercase italic">Zakázky</h1>
          <div className="flex items-center gap-3">
            <Link
              href="/sprava/nabidky"
              prefetch={false}
              className={`text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-white border border-neutral-dark/10 text-neutral-dark/70 hover:text-neutral-dark max-sm:min-h-11 max-sm:inline-flex max-sm:items-center ${focusCls}`}
            >
              Všechny nabídky
            </Link>
            <NewQuoteModal customers={customers} action={createQuoteAction} mobileFloating />
          </div>
        </div>
        {db ? <JobList jobs={jobs} initialFilter={params.filtr ?? ''} initialQuery={params.q ?? ''} /> : <p role="status">Databáze není připojená. Zakázky nyní nelze načíst.</p>}
      </div>
    </main>
  );
}
