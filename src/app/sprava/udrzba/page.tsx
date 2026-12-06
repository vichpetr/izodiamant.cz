import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { getDB } from '@/lib/db';
import { backfillPreview, type BackfillDb } from '@/lib/quotes/backfill';
import SpravaNav from '../SpravaNav';
import BackfillRunner from './BackfillRunner';
import { LABELS } from './labels';

export const metadata: Metadata = {
  title: 'Údržba dat',
  robots: { index: false, follow: false },
};

export default async function UdrzbaPage() {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const db = getDB();
  const preview = db ? await backfillPreview(db as unknown as BackfillDb) : null;
  // Zprávy a poděkování se kontrolují vždy celé, do „zbývá“ je nepočítáme.
  const pending = preview
    ? preview.kontaktyNormalizace + preview.zakazkyKNabidkam + preview.zakazkyBezNabidky + preview.realizovaneZakazky + preview.prijateEmaily + preview.podkladyKZakazce
    : 0;

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/log" email={session.user.email} />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <section className="bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-lg font-black uppercase italic text-neutral-dark mb-2">Přenos historie do zakázek</h1>
            <p className="text-sm text-neutral-dark/60">
              Založí zakázky ke stávajícím nabídkám a kontaktům a přenese do nich přijaté i odeslané e-maily. Původní
              tabulky se nemění, jen se k nim doplní vazba na zakázku. Jde pustit znovu, co už přeneseno je, přeskočí.
            </p>
          </div>
          {!preview ? (
            <p className="text-red-600 text-sm">Databáze není dostupná.</p>
          ) : (
            <>
              <ul className="text-sm text-neutral-dark/70 space-y-1">
                {Object.entries(preview).map(([k, v]) =>
                  k === 'hotovo' ? null : (
                    <li key={k}>
                      {LABELS[k as keyof typeof LABELS]}: <strong>{String(v)}</strong>
                    </li>
                  ),
                )}
              </ul>
              <BackfillRunner pending={pending} />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
