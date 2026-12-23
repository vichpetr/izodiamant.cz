import type { Metadata } from 'next';
import { getWorkerStatus } from '@/lib/quotesWorker';
import SpravaNav from '../SpravaNav';
import DailyWork from '../nabidky/DailyWork';
import { titleCls } from '../nabidky/ui';
import { requireAdmin } from '../zakazky/auth';

export const metadata: Metadata = { title: 'Dnes', robots: { index: false, follow: false } };

export default async function DnesPage() {
  const email = await requireAdmin(true);
  const status = await getWorkerStatus();
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/dnes" email={email} />
      <div className="mx-auto max-w-[1240px] space-y-5 px-4 py-6 sm:px-5">
        <h1 className={titleCls}>Dnes</h1>
        <DailyWork status={status} />
      </div>
    </main>
  );
}
