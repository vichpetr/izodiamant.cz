'use client';

// Seznam zákazníků: počet zakázek (poptané / vyhrané), poslední komunikace, skupiny pro
// rozesílku (viz segmentOf v lib/quotes/customers) a výběr příjemců.
// Filtrace i výběr jsou klientské nad již načtenými daty.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { CustomerOverview, Segment } from '@/lib/quotes/customers';
import ActionForm, { type ActionState } from './ActionForm';
import { Icons } from '@/components/Icons';
import { matchesText } from '@/lib/quotes/jobList';
import { cardCls, ghostBtn, inputCls, linkCls } from './nabidky/ui';
import { MergeCustomersDialog } from './zakaznici/CustomerActions';

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;
export type CustomerRow = CustomerOverview & { segment: Segment | null };

const PAGE_SIZE = 25;

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('cs-CZ');
}

const selectCls = 'border-2 border-neutral-light rounded-xl px-3 py-2 text-sm font-medium outline-none focus:border-primary bg-white';
const dateCls = 'border-2 border-neutral-light rounded-xl px-3 py-2 text-sm outline-none focus:border-primary';
const labelCls = 'text-sm font-bold';
const barBtn = `${ghostBtn} !bg-white/10 !text-white hover:!bg-white/20`;
const mobileControlCls = 'max-sm:min-h-11 max-sm:min-w-0 max-sm:w-full max-sm:text-base';

type Group = 'all' | Segment | 'review' | 'optout';

const inGroup = (c: CustomerRow, g: Group) =>
  g === 'all' || (g === 'optout' ? c.opted_out : g === 'review' ? !!c.review_requested_at : c.segment === g);

const SEGMENT_SHORT: Record<Segment, string> = { A: 'Zákazník – realizace', B: 'Zákazník – nabídka' };

/** Kdo smí do rozesílky: má e-mail a není odhlášený. */
export const canMail = (c: CustomerRow) => !!c.email && c.email.includes('@') && !c.opted_out;

function Badges({ c }: { c: CustomerRow }) {
  return (
    <span className="mt-1 flex flex-wrap gap-1 empty:hidden">
      {c.segment && (
        <span className={`rounded-full px-2 py-0.5 text-[13px] font-bold ${c.segment === 'A' ? 'bg-primary/20 text-primary-ink' : 'bg-neutral-light text-neutral-dark/70'}`}>
          {SEGMENT_SHORT[c.segment]}
        </span>
      )}
      {c.review_requested_at && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[13px] font-bold text-sky-800">Žádost o hodnocení</span>}
      {c.opted_out && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[13px] font-bold text-red-700">Odhlášen</span>}
    </span>
  );
}

export default function CustomerTable({
  customers,
  deleteCustomerAction,
}: {
  customers: CustomerRow[];
  deleteCustomerAction: Action;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [segment, setSegment] = useState<Group>('all');
  const [won, setWon] = useState<'all' | 'yes' | 'no'>('all');
  const [lastFrom, setLastFrom] = useState('');
  const [lastTo, setLastTo] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const [merging, setMerging] = useState(false);

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (!matchesText(query, [c.name, c.email, c.phone, c.project], c.phone)) return false;
      if (!inGroup(c, segment)) return false;
      if (won === 'yes' && !c.jobs_won && !c.realized_at) return false;
      if (won === 'no' && (c.jobs_won || c.realized_at)) return false;
      const last = c.last_activity_at.slice(0, 10);
      if (lastFrom && last < lastFrom) return false;
      if (lastTo && last > lastTo) return false;
      return true;
    });
  }, [customers, query, segment, won, lastFrom, lastTo]);

  const anyFilter = query || segment !== 'all' || won !== 'all' || lastFrom || lastTo;

  const [page, setPage] = useState(1);
  const filterKey = `${query}|${segment}|${won}|${lastFrom}|${lastTo}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const mailable = filtered.filter(canMail);
  const allFilteredSelected = mailable.length > 0 && mailable.every((c) => selected.has(c.id));
  const toggle = (id: number) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const toggleAllFiltered = () => setSelected((prev) => {
    const next = new Set(prev);
    for (const c of mailable) {
      if (allFilteredSelected) next.delete(c.id);
      else next.add(c.id);
    }
    return next;
  });
  const selectGroup = (g: Group) => {
    setSelected(new Set(customers.filter((c) => inGroup(c, g) && canMail(c)).map((c) => c.id)));
    setSegment(g);
  };
  const groupCount = (g: Group) => customers.filter((c) => inGroup(c, g) && canMail(c)).length;
  const selectedRows = customers.filter((c) => selected.has(c.id));
  const preset = selectedRows.length && selectedRows.every((c) => c.segment === 'A' || c.review_requested_at) ? 'A' : 'B';
  const openComposer = () => {
    const ids = selectedRows.filter(canMail).map((c) => c.id).join(',');
    router.push(`/sprava/zakaznici/rozesilka?ids=${ids}&text=${preset}`);
  };
  const resetFilters = () => { setQuery(''); setSegment('all'); setWon('all'); setLastFrom(''); setLastTo(''); };

  const checkbox = (c: CustomerRow) => (
    <input
      type="checkbox"
      checked={selected.has(c.id)}
      onChange={() => toggle(c.id)}
      aria-label={`Vybrat: ${c.name}`}
      title={canMail(c) ? undefined : c.opted_out ? 'Odhlášen z rozesílek, jde jen sloučit' : 'Bez e-mailu, jde jen sloučit'}
      className="h-5 w-5 shrink-0 accent-[#5c6a00]"
    />
  );

  return (
    <section className={cardCls}>
      <div className="mb-3">
        <label htmlFor="f-query" className="mb-1.5 block text-sm font-bold">Hledat zákazníka</label>
        <input id="f-query" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Jméno, e-mail, telefon" className={inputCls} />
      </div>
      <details className="mb-3" open={segment !== 'all' || won !== 'all' || !!lastFrom || !!lastTo || undefined}>
        <summary className="cursor-pointer py-1 text-sm font-bold text-neutral-dark/70">Filtry a výběr pro rozesílku</summary>
        <div className="mt-3 space-y-4 rounded-[14px] border border-neutral-dark/10 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => selectGroup('A')} className={ghostBtn}>Vybrat zákazníky s realizací ({groupCount('A')})</button>
            <button type="button" onClick={() => selectGroup('B')} className={ghostBtn}>Vybrat zákazníky s nabídkou ({groupCount('B')})</button>
            <button type="button" onClick={() => selectGroup('review')} className={ghostBtn}>Vybrat se žádostí o hodnocení ({groupCount('review')})</button>
            <button type="button" onClick={toggleAllFiltered} disabled={mailable.length === 0} className={ghostBtn}>{allFilteredSelected ? 'Zrušit výběr vyfiltrovaných' : `Vybrat vyfiltrované (${mailable.length})`}</button>
            {anyFilter && <button type="button" onClick={resetFilters} className={ghostBtn}>Zrušit filtry</button>}
          </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="f-segment" className={labelCls}>Skupina</label>
          <select id="f-segment" value={segment} onChange={(e) => setSegment(e.target.value as typeof segment)} className={`${selectCls} ${mobileControlCls}`}>
            <option value="all">Všichni</option>
            <option value="A">Zákazník – realizace za rok</option>
            <option value="B">Zákazník – nabídka za rok</option>
            <option value="review">Odeslaná žádost o hodnocení</option>
            <option value="optout">Odhlášení z rozesílek</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-won" className={labelCls}>Zakázka</label>
          <select id="f-won" value={won} onChange={(e) => setWon(e.target.value as typeof won)} className={`${selectCls} ${mobileControlCls}`}>
            <option value="all">Vše</option>
            <option value="yes">S vyhranou zakázkou</option>
            <option value="no">Bez vyhrané zakázky</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <span className={labelCls}>Poslední komunikace</span>
          <div className="flex items-center gap-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <input type="date" value={lastFrom} onChange={(e) => setLastFrom(e.target.value)} className={`${dateCls} ${mobileControlCls} min-w-0`} aria-label="Poslední komunikace od" />
            <span className="text-neutral-dark/30">–</span>
            <input type="date" value={lastTo} onChange={(e) => setLastTo(e.target.value)} className={`${dateCls} ${mobileControlCls} min-w-0`} aria-label="Poslední komunikace do" />
          </div>
        </div>
      </div>
        </div>
      </details>
      <p className="mb-3 text-sm text-neutral-dark/70">Zaškrtněte dva nebo více zákazníků, které chcete sloučit.</p>

      {selected.size > 0 && (
        <div className="sticky top-2.5 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-neutral-dark px-3.5 py-2.5 text-white">
          <strong className="mr-auto">Vybráno: {selected.size}</strong>
          {selectedRows.length < 2 && <span className="text-sm">Ke sloučení vyberte ještě jednoho</span>}
          {selectedRows.length >= 2 && selectedRows.length <= 11 && <button type="button" onClick={() => setMerging(true)} className={`${ghostBtn} !bg-primary hover:brightness-105`}>Sloučit…</button>}
          <button type="button" onClick={openComposer} disabled={!selectedRows.some(canMail)} className={barBtn}>Připravit e-mail</button>
          <button type="button" onClick={() => setSelected(new Set())} className={barBtn}>Zrušit výběr</button>
        </div>
      )}

      {merging && (
        <MergeCustomersDialog
          people={selectedRows.map((c) => ({ id: c.id, name: c.name, contact: [c.email, c.phone].filter(Boolean).join(' · '), jobs: c.jobs_total }))}
          onClose={() => setMerging(false)}
          onDone={() => { setMerging(false); setSelected(new Set()); }}
        />
      )}

      {filtered.length === 0 ? (
        <p className="text-neutral-dark/50 font-medium">{customers.length === 0 ? 'Zatím žádní zákazníci.' : 'Žádný zákazník neodpovídá filtru.'}</p>
      ) : (
        <>
          <ul aria-label="Zákazníci">
            {pageItems.map((c) => (
              <li key={c.id} className="flex items-center gap-3.5 border-t border-neutral-dark/10 px-1 py-[13px]">
                {checkbox(c)}
                <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <Link prefetch={false} href={`/sprava/zakaznici/${c.id}`} className={linkCls}>{c.name}</Link>
                  <p className="text-sm text-neutral-dark/70">{c.email || 'bez e-mailu'}{c.phone && ` · ${c.phone}`}</p>
                  <Badges c={c} />
                </div>
                <span className="shrink-0 text-right text-sm text-neutral-dark/70">Zakázek: {c.jobs_total}<span className="hidden sm:block">{fmt(c.last_activity_at)}</span></span>
                <ActionForm action={deleteCustomerAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <button type="submit" title="Smazat" aria-label={`Smazat zákazníka ${c.name}`} className="flex h-11 w-9 items-center justify-center rounded-lg text-neutral-dark/40 hover:bg-red-50 hover:text-red-600"><Icons.Trash className="h-5 w-5" /></button>
                </ActionForm>
              </li>
            ))}
          </ul>
        </>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-4 mt-6 pt-4 border-t border-neutral-light max-sm:flex-wrap">
          <span className="text-xs text-neutral-dark/50 font-medium">
            {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} z {filtered.length}
          </span>
          <div className="flex items-center gap-3 max-sm:flex-wrap">
            <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}
              className="text-[13px] font-bold px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none max-sm:min-h-11">
              ← Předchozí
            </button>
            <span className="text-xs font-bold text-neutral-dark/60 whitespace-nowrap">Strana {currentPage} / {totalPages}</span>
            <button type="button" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}
              className="text-[13px] font-bold px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none max-sm:min-h-11">
              Další →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
