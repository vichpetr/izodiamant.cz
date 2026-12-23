'use client';

// Seznam zákazníků: počet zakázek (poptané / vyhrané), poslední komunikace, skupiny pro
// rozesílku (A = zákazníci za poslední rok, B = letos jsme si psali) a výběr příjemců.
// Filtrace i výběr jsou klientské nad již načtenými daty.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { CustomerOverview, Segment } from '@/lib/quotes/customers';
import ActionForm, { type ActionState } from './ActionForm';
import { Icons } from '@/components/Icons';
import { matchesText } from '@/lib/quotes/jobList';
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
const labelCls = 'text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 ml-1';
const mobileControlCls = 'max-sm:min-h-11 max-sm:min-w-0 max-sm:w-full max-sm:text-base';

type Group = 'all' | Segment | 'review' | 'optout';

const inGroup = (c: CustomerRow, g: Group) =>
  g === 'all' || (g === 'optout' ? c.opted_out : g === 'review' ? !!c.review_requested_at : c.segment === g);

const SEGMENT_SHORT: Record<Segment, string> = { A: 'Zákazník za rok', B: 'Poptávka letos' };

/** Kdo smí do rozesílky: má e-mail a není odhlášený. */
export const canMail = (c: CustomerRow) => !!c.email && c.email.includes('@') && !c.opted_out;

function Badges({ c }: { c: CustomerRow }) {
  return (
    <span className="flex flex-wrap gap-1">
      {c.segment && (
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${c.segment === 'A' ? 'bg-primary/20 text-primary-ink' : 'bg-neutral-light text-neutral-dark/70'}`}>
          {SEGMENT_SHORT[c.segment]}
        </span>
      )}
      {c.review_requested_at && <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-sky-800">Žádost o hodnocení</span>}
      {c.opted_out && <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-red-700">Odhlášen</span>}
    </span>
  );
}

function Jobs({ c }: { c: CustomerRow }) {
  return (
    <span title="Poptané / vyhrané zakázky" className="whitespace-nowrap font-bold text-neutral-dark">
      {c.jobs_total} <span className="text-neutral-dark/30">/</span> <span className={c.jobs_won ? 'text-primary-ink' : 'text-neutral-dark/40'}>{c.jobs_won}</span>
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
    <section className="bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 sm:p-8 max-sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="text-lg font-black uppercase italic text-neutral-dark">
          Zákazníci <span className="text-neutral-dark/30 text-sm">({filtered.length}{anyFilter ? ` z ${customers.length}` : ''})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => selectGroup('A')} className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-primary/15 text-primary-ink hover:bg-primary/25 max-sm:min-h-11">
            Vybrat zákazníky za rok ({groupCount('A')})
          </button>
          <button type="button" onClick={() => selectGroup('B')} className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-neutral-light text-neutral-dark/70 hover:text-neutral-dark max-sm:min-h-11">
            Vybrat poptávky letos ({groupCount('B')})
          </button>
          <button type="button" onClick={() => selectGroup('review')} className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-sky-50 text-sky-800 hover:bg-sky-100 max-sm:min-h-11">
            Vybrat se žádostí o hodnocení ({groupCount('review')})
          </button>
          {anyFilter && (
            <button type="button" onClick={resetFilters} className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 hover:text-primary-ink px-2 max-sm:min-h-11">
              Zrušit filtry
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6 bg-neutral-light/50 rounded-2xl p-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="f-query" className={labelCls}>Hledat</label>
          <input id="f-query" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Jméno, e-mail, telefon…" className={`${dateCls} ${mobileControlCls}`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-segment" className={labelCls}>Skupina</label>
          <select id="f-segment" value={segment} onChange={(e) => setSegment(e.target.value as typeof segment)} className={`${selectCls} ${mobileControlCls}`}>
            <option value="all">Všichni</option>
            <option value="A">Zákazník za rok</option>
            <option value="B">Poptávka letos</option>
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

      {selected.size > 0 && (
        <div className="sticky top-2 z-20 mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-dark px-4 py-3 text-white shadow-lg">
          <span className="text-sm font-bold">Vybráno {selected.size} {selected.size === 1 ? 'kontakt' : selected.size < 5 ? 'kontakty' : 'kontaktů'}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setSelected(new Set())} className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-white/60 hover:text-white max-sm:min-h-11">Zrušit výběr</button>
            {selectedRows.length >= 2 && selectedRows.length <= 11 && (
              <button type="button" onClick={() => setMerging(true)} className="text-[11px] font-black uppercase tracking-widest px-4 py-2 rounded-lg bg-white text-neutral-dark hover:opacity-90 max-sm:min-h-11">
                Sloučit…
              </button>
            )}
            <button type="button" onClick={openComposer} disabled={!selectedRows.some(canMail)} className="text-[11px] font-black uppercase tracking-widest px-4 py-2 rounded-lg bg-primary text-neutral-dark hover:opacity-90 disabled:opacity-40 max-sm:min-h-11">
              Připravit e-mail →
            </button>
          </div>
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
          <ul className="space-y-3 sm:hidden" aria-label="Zákazníci">
            {pageItems.map((c) => (
              <li key={c.id} className="flex min-w-0 items-start gap-3 rounded-2xl border border-neutral-dark/10 bg-white p-4 text-sm [overflow-wrap:anywhere]">
                <div className="pt-1">{checkbox(c)}</div>
                <Link prefetch={false} href={`/sprava/zakaznici/${c.id}`} className="min-w-0 flex-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-ink">
                  <h3 className="text-base font-bold">{c.name}</h3>
                  <div className="mt-1 space-y-0.5 text-neutral-dark/70">
                    {c.email && <p>{c.email}</p>}
                    {c.phone && <p>{c.phone}</p>}
                  </div>
                  <p className="mt-2 text-neutral-dark/70">Zakázky <Jobs c={c} /> · komunikace {fmt(c.last_activity_at)}</p>
                  <div className="mt-2"><Badges c={c} /></div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto hidden sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 border-b border-neutral-light">
                  <th className="py-3 pr-3 w-8">
                    <input type="checkbox" checked={allFilteredSelected} onChange={toggleAllFiltered} disabled={mailable.length === 0}
                      aria-label="Vybrat všechny vyfiltrované" className="h-5 w-5 accent-[#5c6a00]" />
                  </th>
                  <th className="py-3 pr-4">Zákazník</th>
                  <th className="py-3 pr-4">Kontakt</th>
                  <th className="py-3 pr-4" title="Poptané / vyhrané">Zakázky</th>
                  <th className="py-3 pr-4">Poslední komunikace</th>
                  <th className="py-3 pr-4">Skupina</th>
                  <th className="py-3 pl-2 sticky right-0 bg-white"><span className="sr-only">Akce</span></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((c) => (
                  <tr key={c.id} className="border-b border-neutral-light/60 align-top">
                    <td className="py-4 pr-3">{checkbox(c)}</td>
                    <td className="py-4 pr-4">
                      <Link prefetch={false} href={`/sprava/zakaznici/${c.id}`} className="font-bold text-neutral-dark hover:text-primary-ink hover:underline">{c.name}</Link>
                      <div className="text-xs text-neutral-dark/40">zadáno {fmt(c.created_at)}</div>
                    </td>
                    <td className="py-4 pr-4 text-neutral-dark/70">
                      {c.email && <div>{c.email}</div>}
                      {c.phone && <div>{c.phone}</div>}
                      {!c.email && !c.phone && '—'}
                    </td>
                    <td className="py-4 pr-4"><Jobs c={c} /></td>
                    <td className="py-4 pr-4 text-neutral-dark/70 whitespace-nowrap">
                      {fmt(c.last_activity_at)}
                      {c.last_talk_at !== c.last_activity_at && c.last_talk_at && <div className="text-xs text-neutral-dark/40">psali jsme si {fmt(c.last_talk_at)}</div>}
                    </td>
                    <td className="py-4 pr-4"><Badges c={c} /></td>
                    <td className="py-4 pl-2 sticky right-0 bg-white">
                      <div className="flex items-center gap-1 justify-end">
                        <Link prefetch={false} href={`/sprava/zakaznici/${c.id}`} title="Detail" aria-label={`Detail zákazníka ${c.name}`}
                          className="p-2 rounded-lg text-neutral-dark/40 hover:text-primary-ink hover:bg-neutral-light transition-colors">
                          <Icons.Info className="w-5 h-5" />
                        </Link>
                        <ActionForm action={deleteCustomerAction}>
                          <input type="hidden" name="id" value={c.id} />
                          <button type="submit" title="Smazat" aria-label={`Smazat zákazníka ${c.name}`} className="p-2 rounded-lg text-neutral-dark/30 hover:text-red-500 hover:bg-red-50 transition-colors"><Icons.Trash className="w-5 h-5" /></button>
                        </ActionForm>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-4 mt-6 pt-4 border-t border-neutral-light max-sm:flex-wrap">
          <span className="text-xs text-neutral-dark/50 font-medium">
            {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} z {filtered.length}
          </span>
          <div className="flex items-center gap-3 max-sm:flex-wrap">
            <button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}
              className="text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none max-sm:min-h-11">
              ← Předchozí
            </button>
            <span className="text-xs font-bold text-neutral-dark/60 whitespace-nowrap">Strana {currentPage} / {totalPages}</span>
            <button type="button" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}
              className="text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none max-sm:min-h-11">
              Další →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
