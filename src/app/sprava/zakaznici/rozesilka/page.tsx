import type { Metadata } from 'next';
import Link from 'next/link';
import { getDB } from '@/lib/db';
import { GREETING_PRESETS } from '@/lib/quotes/campaign';
import { listCustomerOverview } from '@/lib/quotes/customers';
import { DEFAULT_SALUTATION } from '@/lib/quotes/reviews';
import SpravaNav from '../../SpravaNav';
import { requireAdmin } from '../../zakazky/auth';
import CampaignComposer, { type ComposerRecipient } from './CampaignComposer';

export const metadata: Metadata = { title: 'Rozesílka', robots: { index: false, follow: false } };

export default async function RozesilkaPage({ searchParams }: { searchParams: Promise<{ ids?: string; text?: string }> }) {
  const admin = await requireAdmin(true);
  const { ids = '', text } = await searchParams;
  const wanted = new Set(ids.split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0));
  const db = getDB();
  const rows = db && wanted.size ? (await listCustomerOverview(db)).filter((c) => wanted.has(c.id)) : [];
  const recipients: ComposerRecipient[] = rows
    .filter((c) => c.email && c.email.includes('@'))
    .map((c) => ({
      customerId: c.id,
      name: c.name,
      email: c.email!.trim(),
      salutation: c.salutation ?? DEFAULT_SALUTATION,
      hasSalutation: !!c.salutation,
      optedOut: c.opted_out,
    }));

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakaznici" email={admin} />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link href="/sprava/zakaznici" className="text-sm text-primary-ink hover:underline">← Zákazníci</Link>
        <h1 className="text-[26px] font-black uppercase italic leading-tight">Rozesílka</h1>
        {recipients.length === 0 ? (
          <p className="rounded-2xl bg-white p-6">Nejdřív v seznamu <Link href="/sprava/zakaznici" className="underline">Zákazníci</Link> vyberte příjemce.</p>
        ) : (
          <CampaignComposer recipients={recipients} presets={GREETING_PRESETS} initialPreset={text === 'A' ? 'A' : 'B'} adminEmail={admin} />
        )}
      </div>
    </main>
  );
}
