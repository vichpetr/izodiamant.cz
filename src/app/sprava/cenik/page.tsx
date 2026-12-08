import type { Metadata } from 'next';
import { getPricing, pricingUpdatedInfo } from '@/lib/quotesDb';
import SpravaNav from '../SpravaNav';
import { savePricingAction } from '../nabidky/actions';
import PricingSettings from '../nabidky/PricingSettings';
import { requireAdmin } from '../zakazky/auth';

export const metadata: Metadata = { title: 'Ceník a doprava', robots: { index: false, follow: false } };

export default async function CenikPage() {
  const email = await requireAdmin(true);
  const [pricing, updated] = await Promise.all([getPricing(), pricingUpdatedInfo()]);
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/cenik" email={email} />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div>
          <h1 className="text-2xl font-black uppercase italic text-neutral-dark tracking-tight">Ceník a doprava</h1>
          <p className="text-xs text-neutral-dark/50 mt-1">Ceny za m² řezné plochy. Nejsme plátci DPH – ceny jsou konečné.</p>
        </div>
        <PricingSettings key={updated?.updated_at ?? 'default'} pricing={pricing} updated={updated} saveAction={savePricingAction} />
      </div>
    </main>
  );
}
