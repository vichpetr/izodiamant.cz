import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { verifyOptOutToken } from '@/lib/quotes/optout';
import { pageMetadata } from '@/lib/seo';
import OptOutForm from './OptOutForm';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  return {
    ...pageMetadata({ path: `/odhlasit/${token}`, title: 'Odhlášení z e-mailů', description: 'Odhlášení z hromadných e-mailů IZODIAMANT.' }),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function OptOutPage({ params }: Props) {
  const { token } = await params;
  const email = await verifyOptOutToken(token, process.env.AUTH_SECRET);
  if (!email) notFound();

  return (
    <main className="min-h-screen bg-neutral-light px-4 pb-20 pt-32 text-neutral-dark">
      <div className="mx-auto max-w-xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <h1 className="text-3xl font-black">Odhlášení z e-mailů</h1>
        <p className="mt-4 leading-relaxed">
          Adresa <strong className="break-all">{email}</strong> už nebude dostávat hromadné e-maily od IZODIAMANT, jako jsou přání nebo novinky.
          Na vaše dotazy a poptávky odpovídáme dál.
        </p>
        <OptOutForm token={token} />
      </div>
    </main>
  );
}
