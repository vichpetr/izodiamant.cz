'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function SpravaLanding() {
  const router = useRouter();
  useEffect(() => {
    router.replace(window.matchMedia('(max-width: 639px)').matches ? '/sprava/dnes' : '/sprava/zakazky');
  }, [router]);

  return (
    <main className="min-h-screen bg-neutral-light p-6">
      <h1 className="text-2xl font-black uppercase italic">Správa zakázek</h1>
      <p className="mt-4">Vyberte, kam pokračovat:</p>
      <nav aria-label="Vstup do správy" className="mt-4 flex flex-wrap gap-4">
        <Link prefetch={false} href="/sprava/dnes" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-bold">Dnes</Link>
        <Link prefetch={false} href="/sprava/zakazky" className="inline-flex min-h-11 items-center rounded-lg bg-white px-4 font-bold">Zakázky</Link>
      </nav>
    </main>
  );
}
