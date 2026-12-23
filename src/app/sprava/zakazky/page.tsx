import type { Metadata } from 'next';
import Link from 'next/link';
import { getDB } from '@/lib/db';
import { listJobs } from '@/lib/quotes/timeline';
import { listCustomerOptions } from '@/lib/quotesDb';
import SpravaNav from '../SpravaNav';
import { createQuoteAction } from '../nabidky/actions';
import NewQuoteModal from '../nabidky/NewQuoteModal';
import { ghostBtn, titleCls } from '../nabidky/ui';
import JobList from './JobList';
import { requireAdmin } from './auth';

export const metadata: Metadata = { title: 'Zakázky', robots: { index: false, follow: false } };

export default async function ZakazkyPage({ searchParams }: { searchParams: Promise<{ filtr?: string; q?: string }> }) {
  const email = await requireAdmin(true);
  const params = await searchParams;
  const db = getDB();
  const [jobs, customers] = await Promise.all([db ? listJobs(db) : [], listCustomerOptions()]);
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5 py-6 space-y-5 max-sm:pb-[calc(160px+env(safe-area-inset-bottom))]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className={titleCls}>Zakázky</h1>
          <div className="flex items-center gap-3">
            <Link
              href="/sprava/nabidky"
              prefetch={false}
              className={`${ghostBtn} inline-flex items-center !bg-white`}
            >
              Všechny nabídky
            </Link>
            <NewQuoteModal customers={customers} action={createQuoteAction} mobileFloating />
          </div>
        </div>
        {db ? <JobList jobs={jobs} now={new Date().toISOString()} initialFilter={params.filtr ?? ''} initialQuery={params.q ?? ''} /> : <p role="status">Databáze není připojená. Zakázky nyní nelze načíst.</p>}
      </div>
    </main>
  );
}
