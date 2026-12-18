import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { getDB, isDbAvailable } from '@/lib/db';
import { internalEmails, listCustomerOverview, segmentOf } from '@/lib/quotes/customers';
import { findDuplicateGroups, type MergeDb } from '@/lib/quotes/merge';
import { addCustomerAction, deleteCustomerAction, markCustomersDistinctAction, mergeCustomersAction, updateRealizedAtAction } from '../actions';
import DuplicatesPanel from '../DuplicatesPanel';
import SpravaNav from '../SpravaNav';
import AddCustomerModal from '../AddCustomerModal';
import CustomerTable, { type CustomerRow } from '../CustomerTable';

export const metadata: Metadata = {
  title: 'Správa zákazníků',
  robots: { index: false, follow: false },
};

export default async function SpravaPage() {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const dbReady = isDbAvailable();
  const db = getDB();
  const now = new Date();
  const internal = internalEmails(process.env.ADMIN_EMAILS);
  const customers: CustomerRow[] = db
    ? (await listCustomerOverview(db)).map((c) => ({ ...c, segment: segmentOf(c, now, internal) }))
    : [];
  const duplicates = db ? await findDuplicateGroups(db as unknown as MergeDb).catch(() => []) : [];

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakaznici" email={session.user.email} />

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        {!dbReady && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-900">
            <strong>Databáze není připojená.</strong> Chybí binding <code>DB</code> (Cloudflare D1).
            Sekce se zobrazí, ale data se nenačtou ani neuloží – dokud se D1 nenabinduje ve <code>wrangler.toml</code> (viz deployment.MD).
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-black uppercase italic text-neutral-dark tracking-tight">Zákazníci</h1>
          <AddCustomerModal action={addCustomerAction} />
        </div>

        <DuplicatesPanel groups={duplicates} mergeAction={mergeCustomersAction} distinctAction={markCustomersDistinctAction} />

        <CustomerTable
          customers={customers}
          deleteCustomerAction={deleteCustomerAction}
          updateRealizedAtAction={updateRealizedAtAction}
        />
      </div>
    </main>
  );
}
