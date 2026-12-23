import Link from 'next/link';
import { linkCls } from '../nabidky/ui';

type Crumb = { kind: string; label: string; href?: string };

/** Zákazník › Zakázka › Nabídka; nabídka jen když existuje. */
export default function Breadcrumb({ customer, job, quotes, current }: {
  customer: { id: number; name: string } | null;
  job: { id: number; label: string } | null;
  quotes: { id: number; number: string | null }[];
  current: 'zakazka' | number;
}) {
  const crumbs: Crumb[] = [
    customer ? { kind: 'Zákazník', label: customer.name, href: `/sprava/zakaznici/${customer.id}` } : { kind: 'Zákazník', label: 'nepřiřazen' },
    ...(job ? [{ kind: 'Zakázka', label: job.label, href: current === 'zakazka' ? undefined : `/sprava/zakazky/${job.id}` }] : []),
  ];
  const quote = quotes.find((q) => q.id === current) ?? quotes[0];
  if (quote) crumbs.push({ kind: 'Nabídka', label: quote.number ?? `č. ${quote.id}`, href: current === quote.id ? undefined : `/sprava/nabidky?id=${quote.id}` });
  return (
    <nav aria-label="Kde jste" className="rounded-[22px] border border-neutral-dark/10 bg-white px-[18px] py-2">
      <ol className="flex flex-wrap items-center gap-x-2.5 text-sm">
        {crumbs.map((crumb, i) => (
          <li key={crumb.kind} className="flex min-h-10 min-w-0 items-center gap-2.5">
            {i > 0 && <span aria-hidden="true">›</span>}
            <span className="text-neutral-dark/70">{crumb.kind}</span>
            {crumb.href ? <Link prefetch={false} href={crumb.href} className={`${linkCls} py-2 [overflow-wrap:anywhere]`}>{crumb.label}</Link>
              : <span aria-current={i === crumbs.length - 1 || current === 'zakazka' && i === 1 ? 'page' : undefined} className="font-bold [overflow-wrap:anywhere]">{crumb.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
