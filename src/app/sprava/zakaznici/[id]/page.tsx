import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDB, type Customer } from '@/lib/db';
import { CustomerFields } from '../../CustomerDetail';
import SpravaNav from '../../SpravaNav';
import { cardCls } from '../../nabidky/ui';
import { requireAdmin } from '../../zakazky/auth';

export const metadata: Metadata = { title: 'Detail zákazníka', robots: { index: false, follow: false } };

export default async function ZakaznikPage({ params }: { params: Promise<{ id: string }> }) {
  const email = await requireAdmin(true);
  const { id } = await params;
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) notFound();
  const db = getDB();
  if (!db) return <main className="min-h-screen bg-neutral-light"><SpravaNav active="/sprava/zakaznici" email={email} /><p className="p-6">Databáze není připojená. Zákazníka nyní nelze načíst.</p></main>;
  const customer = await db.prepare(
    `SELECT c.*, e.sent_at AS last_email_at, e.status AS last_email_status, e.sent_by AS last_email_by
       FROM customers c LEFT JOIN email_log e ON e.id = (
         SELECT id FROM email_log WHERE customer_id = c.id ORDER BY sent_at DESC, id DESC LIMIT 1
       ) WHERE c.id = ?`,
  ).bind(Number(id)).first<Customer>();
  if (!customer) notFound();
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakaznici" email={email} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link href="/sprava/zakaznici" className="text-sm text-primary-ink hover:underline">← Zákazníci</Link>
        <h1 className="text-2xl font-black uppercase italic">{customer.name}</h1>
        <section className={cardCls}><CustomerFields customer={customer} /></section>
      </div>
    </main>
  );
}
