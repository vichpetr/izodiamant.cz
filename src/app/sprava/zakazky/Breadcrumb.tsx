import Link from 'next/link';

type Crumb = { label: string; href?: string };

/** Zákazník › Zakázka › Nabídka; nabídka jen když existuje. */
export default function Breadcrumb({ customer, job, quotes, current }: {
  customer: { id: number; name: string } | null;
  job: { id: number; label: string } | null;
  quotes: { id: number; number: string | null }[];
  current: 'zakaznik' | 'zakazka' | number;
}) {
  const crumbs: Crumb[] = [
    customer ? { label: customer.name, href: current === 'zakaznik' ? undefined : `/sprava/zakaznici/${customer.id}` } : { label: 'Bez zákazníka' },
    ...(job ? [{ label: job.label, href: current === 'zakazka' ? undefined : `/sprava/zakazky/${job.id}` }] : []),
  ];
  const quote = quotes.find((q) => q.id === current) ?? quotes[0];
  if (quote) crumbs.push({ label: quote.number ?? `Nabídka #${quote.id}`, href: current === quote.id ? undefined : `/sprava/nabidky?id=${quote.id}` });
  return (
    <nav aria-label="Kde jste">
      <ol className="flex flex-wrap items-center gap-x-2 text-sm">
        {crumbs.map((crumb, i) => (
          <li key={i} className="flex min-h-11 min-w-0 items-center gap-2 sm:min-h-0">
            {i > 0 && <span aria-hidden="true" className="text-neutral-dark/40">›</span>}
            {crumb.href ? <Link prefetch={false} href={crumb.href} className="font-bold text-primary-ink underline-offset-4 hover:underline [overflow-wrap:anywhere]">{crumb.label}</Link>
              : <span aria-current={i > 0 || current === 'zakaznik' ? 'page' : undefined} className="font-bold text-neutral-dark [overflow-wrap:anywhere]">{crumb.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
