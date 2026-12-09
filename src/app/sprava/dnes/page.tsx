import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getWorkerStatus } from '@/lib/quotesWorker';
import SpravaNav from '../SpravaNav';
import DailyWork from '../nabidky/DailyWork';
import { uiFlag } from '../uiFlag';
import { requireAdmin } from '../zakazky/auth';

export const metadata: Metadata = { title: 'Dnes', robots: { index: false, follow: false } };

export default async function DnesPage() {
  const email = await requireAdmin(true);
  if (!(await uiFlag(email, 'novaSprava'))) redirect('/sprava/zakaznici');
  const status = await getWorkerStatus();
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/dnes" email={email} />
      <div className="mx-auto max-w-screen-2xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-black uppercase italic">Dnes</h1>
        <DailyWork status={status} mobileQueue />
      </div>
    </main>
  );
}
