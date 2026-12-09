import Link from 'next/link';
import type { ReactNode } from 'react';

export default function MobileListCard({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      prefetch={false}
      href={href}
      className="block min-w-0 rounded-2xl border border-neutral-dark/10 bg-white p-4 text-sm text-neutral-dark [overflow-wrap:anywhere] hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink"
    >
      {children}
    </Link>
  );
}
