'use client';

// Seznam nabídek s filtrem podle stavu a hledáním. Klik kamkoli na řádek = detail.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import type { QuoteListRow } from '@/lib/quotesDb';
import { formatArea, formatCzk } from '@/lib/quotes/calc';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';
import { StatusBadge, fileUrl, fmtDateTime } from './ui';

const PAGE_SIZE = 20;

function priceLabel(q: QuoteListRow): string {
  if (!q.items_count) return '—';
  if (q.mode === 'varianty') return `${q.items_count} varianty`;
  return formatCzk((q.work_total ?? 0) + q.transport_price);
}

export default function QuotesTable({ quotes }: { quotes: QuoteListRow[] }) {
  const [status, setStatus] = useState<'all' | QuoteStatus>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const tableRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return quotes.filter((row) => {
      if (status !== 'all' && row.status !== status) return false;
      if (!q) return true;
      return [row.number, row.client_name, row.client_email, row.city, row.site_address, row.site_name].some((v) => v?.toLowerCase().includes(q));
    });
  }, [quotes, status, query]);

  const counts = useMemo(() => {
    const c: Partial<Record<QuoteStatus, number>> = {};
    quotes.forEach((q) => (c[q.status] = (c[q.status] ?? 0) + 1));
    return c;
  }, [quotes]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const paginated = filtered.slice(start, start + PAGE_SIZE);

  if (page !== currentPage) setPage(currentPage);

  function changePage(nextPage: number) {
    setPage(Math.max(1, Math.min(nextPage, totalPages)));
    tableRef.current?.scrollIntoView({ block: 'start' });
  }

  return (
    <div ref={tableRef} className="bg-white rounded-3xl border border-neutral-dark/5 overflow-hidden">
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-4 border-b border-neutral-light">
        <button
          type="button"
          onClick={() => {
            setStatus('all');
            setPage(1);
          }}
          className={`shrink-0 text-[11px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg ${status === 'all' ? 'bg-neutral-dark text-white' : 'bg-neutral-light text-neutral-dark/60'}`}
        >
          Vše ({quotes.length})
        </button>
        <div className={`relative shrink-0 rounded-lg ${status !== 'all' ? 'bg-neutral-dark text-white' : 'bg-neutral-light text-neutral-dark/60'}`}>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as 'all' | QuoteStatus);
              setPage(1);
            }}
            aria-label="Filtrovat podle stavu"
            className="appearance-none bg-transparent text-[11px] font-black uppercase tracking-widest pl-3 pr-8 py-1.5 rounded-lg focus-visible:outline-primary"
          >
            <option value="all" className="text-neutral-dark">Stav…</option>
            {(Object.keys(QUOTE_STATUSES) as QuoteStatus[]).map((s) =>
              counts[s] ? (
                <option key={s} value={s} className="text-neutral-dark">{QUOTE_STATUSES[s]} ({counts[s]})</option>
              ) : null,
            )}
          </select>
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">▾</span>
        </div>
        <div className="relative flex-1 min-w-0 basis-full sm:basis-auto sm:min-w-[16rem]">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-dark/60">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4 4" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Hledat klienta, e-mail, místo, číslo nabídky…"
            aria-label="Hledat v nabídkách"
            className="w-full min-w-0 border-2 border-primary/40 bg-primary/5 rounded-xl pl-10 pr-3 py-2.5 text-base outline-none placeholder:text-neutral-dark/60 focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="p-8 text-center text-neutral-dark/50 text-sm">Žádné nabídky.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] font-black uppercase tracking-widest text-neutral-dark/40">
                <th className="px-4 py-3">Nabídka</th>
                <th className="px-4 py-3">Klient</th>
                <th className="px-4 py-3">Místo</th>
                <th className="px-4 py-3 text-right">Plocha</th>
                <th className="px-4 py-3 text-right">Cena</th>
                <th className="px-4 py-3">Stav</th>
                <th className="px-4 py-3">PDF</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((q) => (
                <tr
                  key={q.id}
                  onClick={(e) => {
                    // Odkazy uvnitř řádku (číslo, PDF) fungují po svém – i s Ctrl/Cmd pro novou záložku.
                    if ((e.target as HTMLElement).closest('a')) return;
                    router.push(`/sprava/nabidky?id=${q.id}`);
                  }}
                  className="border-t border-neutral-light hover:bg-neutral-light/50 cursor-pointer"
                >
                  <td className="px-4 py-3">
                    <Link prefetch={false} href={`/sprava/nabidky?id=${q.id}`} className="font-bold text-neutral-dark hover:text-primary-ink">
                      {q.number ?? `Koncept #${q.id}`}
                    </Link>
                    <div className="text-[11px] text-neutral-dark/40">
                      {fmtDateTime(q.created_at)}
                      {q.source === 'email' && ' · z e-mailu'}
                      {q.source === 'kalkulacka' && ' · z kalkulačky'}
                      {q.source === 'zakazka' && ' · z konverzace zakázky'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{q.client_name}</div>
                    <div className="text-[11px] text-neutral-dark/40">{q.client_email ?? q.client_phone ?? ''}</div>
                  </td>
                  <td className="px-4 py-3 text-neutral-dark/70">{[q.site_name, q.city].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{q.total_area ? formatArea(q.total_area) : '—'}</td>
                  <td className="px-4 py-3 text-right font-bold whitespace-nowrap">{priceLabel(q)}</td>
                  <td className="px-4 py-3"><StatusBadge status={q.status} /></td>
                  <td className="px-4 py-3">
                    {q.pdf_key ? (
                      <a href={fileUrl(q.pdf_key)} target="_blank" rel="noopener" className="text-[11px] font-black uppercase tracking-widest text-primary-ink hover:underline">
                        Otevřít
                      </a>
                    ) : (
                      <span className="text-neutral-dark/30">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-t border-neutral-light text-sm">
          <span className="text-neutral-dark/60">{start + 1}–{Math.min(start + PAGE_SIZE, filtered.length)} z {filtered.length}</span>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              aria-label="Předchozí strana nabídek"
              disabled={currentPage === 1}
              onClick={() => changePage(currentPage - 1)}
              className="rounded-lg bg-neutral-light px-3 py-2 font-bold hover:bg-neutral-dark/10 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-light"
            >
              ← Předchozí
            </button>
            <span aria-live="polite" className="whitespace-nowrap text-neutral-dark/60">Strana {currentPage} z {totalPages}</span>
            <button
              type="button"
              aria-label="Další strana nabídek"
              disabled={currentPage === totalPages}
              onClick={() => changePage(currentPage + 1)}
              className="rounded-lg bg-neutral-light px-3 py-2 font-bold hover:bg-neutral-dark/10 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-neutral-light"
            >
              Další →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
