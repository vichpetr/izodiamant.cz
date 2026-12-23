'use client';

import Link from 'next/link';
import type { TimelineItem } from '@/lib/quotes/timeline';
import { fmtDateTime } from '../nabidky/ui';
import { MessageTargetButton } from './MessageTarget';

const TYPE_LABELS = { incoming: 'Příchozí', outgoing: 'Odchozí', internal: 'Interní', event: 'Událost' };

/** Zprávy jako karty, změny stavů jako tenké řádky. U zákazníka i odkaz na zakázku. */
export default function Timeline({ items, customerId = null, jobs }: { items: readonly TimelineItem[]; customerId?: number | null; jobs?: Record<number, string> }) {
  if (items.length === 0) return <p className="text-sm">Zatím žádné zprávy ani události.</p>;
  return (
    <ol className="space-y-4">
      {items.map((item) => {
        const jobLink = jobs && (item.jobId && jobs[item.jobId]
          ? <Link prefetch={false} href={`/sprava/zakazky/${item.jobId}`} className="font-bold text-primary-ink hover:underline">{jobs[item.jobId]}</Link>
          : item.type === 'event' ? null : <span>bez zakázky</span>);
        if (item.type === 'event') {
          return (
            <li key={item.key} className="flex flex-wrap gap-x-2 border-l-2 border-neutral-dark/10 pl-3 text-xs text-neutral-dark/70">
              <time dateTime={item.at}>{fmtDateTime(item.at)}</time><span className="[overflow-wrap:anywhere]">{item.text}</span>{item.actor && <span>· {item.actor}</span>}{jobLink && <span>· {jobLink}</span>}
            </li>
          );
        }
        const m = item.message;
        const movable = m && m.id > 0 && m.kind !== 'koncept' && m.direction !== 'internal';
        return (
          <li key={item.key} className={`rounded-2xl border p-4 ${item.type === 'incoming' ? 'border-amber-200 bg-amber-50/50' : 'border-neutral-light'}`}>
            <div className="flex flex-wrap justify-between gap-2 text-xs text-neutral-dark/70"><span>{TYPE_LABELS[item.type]} · {item.label}{jobLink && <> · {jobLink}</>}</span><time dateTime={item.at}>{fmtDateTime(item.at)}</time></div>
            {m?.subject && <h3 className="mt-2 break-words font-bold">{m.subject}</h3>}
            {m && m.direction !== 'internal' && <p className="mt-1 break-words text-xs text-neutral-dark/70">{m.direction === 'in' ? `Od: ${m.from_name ?? ''} ${m.from_email ?? ''}` : `Komu: ${m.to_email ?? '—'}`}</p>}
            {(item.text || !jobs) && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.text || 'Text zprávy není uložen.'}</p>}
            {m?.status === 'error' && <p className="mt-2 text-sm text-red-800">Neodesláno / chyba: {m.error ?? 'Neznámá chyba'}</p>}
            {item.actor && <p className="mt-2 text-xs text-neutral-dark/60">{item.actor}</p>}
            {movable && <div className="mt-3"><MessageTargetButton messageId={m.id} customerId={customerId} jobId={item.jobId} label="Přesunout jinam" title="Přesunout zprávu" /></div>}
          </li>
        );
      })}
    </ol>
  );
}
