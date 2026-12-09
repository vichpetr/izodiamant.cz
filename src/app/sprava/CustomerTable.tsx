'use client';

// Seznam zákazníků s filtry (datum zadání, datum realizace, poděkování,
// realizované zakázky). Filtrace je klientská nad již načtenými daty.

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { Customer } from '@/lib/db';
import ActionForm, { type ActionState } from './ActionForm';
import CustomerDetail from './CustomerDetail';
import MobileListCard from './MobileListCard';
import { Icons } from '@/components/Icons';

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

const PAGE_SIZE = 20;

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('cs-CZ');
}

const selectCls = 'border-2 border-neutral-light rounded-xl px-3 py-2 text-sm font-medium outline-none focus:border-primary';
const dateCls = 'border-2 border-neutral-light rounded-xl px-3 py-2 text-sm outline-none focus:border-primary';
const labelCls = 'text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 ml-1';

export default function CustomerTable({
  customers,
  deleteCustomerAction,
  updateRealizedAtAction,
  todayHref,
  novaSprava = false,
}: {
  customers: Customer[];
  deleteCustomerAction: Action;
  updateRealizedAtAction: Action;
  todayHref: string;
  novaSprava?: boolean;
}) {
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [realizedFrom, setRealizedFrom] = useState('');
  const [realizedTo, setRealizedTo] = useState('');
  const [thanks, setThanks] = useState<'all' | 'sent' | 'unsent'>('all');
  const [realized, setRealized] = useState<'all' | 'yes' | 'no'>('all');

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      // Člověk, který poptal znovu, se ve filtru ukáže i podle data poslední poptávky.
      const inRange = (iso?: string | null) => {
        const d = (iso || '').slice(0, 10);
        return !!d && (!createdFrom || d >= createdFrom) && (!createdTo || d <= createdTo);
      };
      if ((createdFrom || createdTo) && !inRange(c.created_at) && !inRange(c.last_contact_at)) return false;

      const rz = (c.realized_at || '').slice(0, 10);
      if (realizedFrom && (!rz || rz < realizedFrom)) return false;
      if (realizedTo && (!rz || rz > realizedTo)) return false;

      const sent = c.last_email_status === 'sent';
      if (thanks === 'sent' && !sent) return false;
      if (thanks === 'unsent' && sent) return false;

      const isRealized = !!c.realized_at;
      if (realized === 'yes' && !isRealized) return false;
      if (realized === 'no' && isRealized) return false;

      return true;
    });
  }, [customers, createdFrom, createdTo, realizedFrom, realizedTo, thanks, realized]);

  const anyFilter = createdFrom || createdTo || realizedFrom || realizedTo || thanks !== 'all' || realized !== 'all';

  // Stránkování nad vyfiltrovaným seznamem.
  const [page, setPage] = useState(1);
  // Při změně filtru zpět na první stranu (reset během renderu – React vzor,
  // bez setState v effectu).
  const filterKey = `${createdFrom}|${createdTo}|${realizedFrom}|${realizedTo}|${thanks}|${realized}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const rangeFrom = filtered.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeTo = Math.min(currentPage * PAGE_SIZE, filtered.length);
  const mobileControlCls = novaSprava ? 'max-sm:min-h-11 max-sm:min-w-0 max-sm:w-full max-sm:text-base' : '';
  const mobileDateRangeCls = novaSprava ? 'max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]' : '';

  return (
    <section className={`bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 sm:p-8 ${novaSprava ? 'max-sm:p-4' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h2 className="text-lg font-black uppercase italic text-neutral-dark">
          Zákazníci <span className="text-neutral-dark/30 text-sm">({filtered.length}{anyFilter ? ` z ${customers.length}` : ''})</span>
        </h2>
        {anyFilter && (
          <button
            type="button"
            onClick={() => { setCreatedFrom(''); setCreatedTo(''); setRealizedFrom(''); setRealizedTo(''); setThanks('all'); setRealized('all'); }}
            className={`text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 hover:text-primary-ink ${novaSprava ? 'max-sm:min-h-11' : ''}`}
          >
            Zrušit filtry
          </button>
        )}
      </div>

      {/* Filtry */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8 bg-neutral-light/50 rounded-2xl p-4">
        <div className="flex flex-col gap-1">
          <span className={labelCls}>Datum zadání</span>
          <div className={`flex items-center gap-2 ${mobileDateRangeCls}`}>
            <input type="date" value={createdFrom} onChange={(e) => setCreatedFrom(e.target.value)} className={`${dateCls} ${mobileControlCls}`} aria-label="Datum zadání od" />
            <span className="text-neutral-dark/30">–</span>
            <input type="date" value={createdTo} onChange={(e) => setCreatedTo(e.target.value)} className={`${dateCls} ${mobileControlCls}`} aria-label="Datum zadání do" />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className={labelCls}>Datum realizace</span>
          <div className={`flex items-center gap-2 ${mobileDateRangeCls}`}>
            <input type="date" value={realizedFrom} onChange={(e) => setRealizedFrom(e.target.value)} className={`${dateCls} ${mobileControlCls}`} aria-label="Datum realizace od" />
            <span className="text-neutral-dark/30">–</span>
            <input type="date" value={realizedTo} onChange={(e) => setRealizedTo(e.target.value)} className={`${dateCls} ${mobileControlCls}`} aria-label="Datum realizace do" />
          </div>
        </div>
        <div className={`grid grid-cols-2 gap-3 ${novaSprava ? 'max-sm:grid-cols-1' : ''}`}>
          <div className="flex flex-col gap-1">
            <label htmlFor="f-thanks" className={labelCls}>Poděkování</label>
            <select id="f-thanks" value={thanks} onChange={(e) => setThanks(e.target.value as typeof thanks)} className={`${selectCls} ${mobileControlCls}`}>
              <option value="all">Vše</option>
              <option value="sent">Odesláno</option>
              <option value="unsent">Neodesláno</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="f-realized" className={labelCls}>Zakázka</label>
            <select id="f-realized" value={realized} onChange={(e) => setRealized(e.target.value as typeof realized)} className={`${selectCls} ${mobileControlCls}`}>
              <option value="all">Vše</option>
              <option value="yes">Realizované</option>
              <option value="no">Nerealizované</option>
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-neutral-dark/50 font-medium">{customers.length === 0 ? 'Zatím žádní zákazníci.' : 'Žádný zákazník neodpovídá filtru.'}</p>
      ) : (
        <>
        {novaSprava && <ul className="space-y-4 sm:hidden" aria-label="Zákazníci">
          {pageItems.map((c) => (
            <li key={c.id} className="min-w-0">
              <MobileListCard href={`/sprava/zakaznici/${c.id}`}>
                <h3 className="text-base font-bold">{c.name}</h3>
                <div className="mt-3 space-y-1 text-neutral-dark/70">
                  {c.email && <p>{c.email}</p>}
                  {c.phone && <p>{c.phone}</p>}
                  {!c.email && !c.phone && <p>Kontakt není uvedený</p>}
                </div>
                {c.project && <p className="mt-3 border-t border-neutral-dark/5 pt-3 text-neutral-dark/70">{c.project}</p>}
              </MobileListCard>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                <ActionForm action={updateRealizedAtAction} className="min-w-0 flex-1">
                  <input type="hidden" name="id" value={c.id} />
                  <label htmlFor={`mobile-realized-${c.id}`} className="block text-xs font-bold text-neutral-dark/70 mb-1">Datum realizace</label>
                  <input
                    id={`mobile-realized-${c.id}`}
                    type="date"
                    name="realized_at"
                    defaultValue={c.realized_at ? c.realized_at.slice(0, 10) : ''}
                    onChange={(e) => e.currentTarget.form?.requestSubmit()}
                    title="Uloží se po změně data"
                    className="min-h-11 w-full min-w-0 border border-neutral-dark/10 rounded-xl px-3 py-2 text-base outline-none focus:border-primary"
                  />
                </ActionForm>
                <ActionForm action={deleteCustomerAction}>
                  <input type="hidden" name="id" value={c.id} />
                  <button type="submit" aria-label={`Smazat zákazníka ${c.name}`}
                    className="min-h-11 min-w-11 p-3 rounded-xl text-neutral-dark/70 hover:text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink">
                    <Icons.Trash className="w-5 h-5" aria-hidden="true" />
                  </button>
                </ActionForm>
              </div>
              {c.realized_at && !c.last_email_at && <Link prefetch={false} href={todayHref} className="inline-flex min-h-11 items-center rounded-lg text-sm font-bold text-primary-ink hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-ink">Dnes udělat →</Link>}
            </li>
          ))}
        </ul>}
        <div className={`overflow-x-auto ${novaSprava ? 'hidden sm:block' : ''}`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 border-b border-neutral-light">
                <th className="py-3 pr-4">Zákazník</th>
                <th className="py-3 pr-4">Kontakt</th>
                <th className="py-3 pr-4">Velikost</th>
                <th className="py-3 pr-4">Zadáno</th>
                <th className="py-3 pr-4">Realizace</th>
                <th className="py-3 pr-4">Zdroj</th>
                <th className="py-3 pr-4">Poděkování</th>
                <th className="py-3 pl-2 sticky right-0 bg-white"><span className="sr-only">Akce</span></th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((c) => (
                <tr key={c.id} className="border-b border-neutral-light/60 align-top">
                  <td className="py-4 pr-4 font-bold text-neutral-dark">{c.name}</td>
                  <td className="py-4 pr-4 text-neutral-dark/70">
                    {c.email && <div>{c.email}</div>}
                    {c.phone && <div>{c.phone}</div>}
                    {!c.email && !c.phone && '—'}
                  </td>
                  <td className="py-4 pr-4 text-neutral-dark/70 whitespace-nowrap">{c.job_size || '—'}</td>
                  <td className="py-4 pr-4 text-neutral-dark/60 whitespace-nowrap">
                    {fmt(c.created_at)}
                    {c.last_contact_at && c.last_contact_at > c.created_at && (
                      <div className="text-xs text-primary-ink">znovu poptal {fmt(c.last_contact_at)}</div>
                    )}
                  </td>
                  <td className="py-4 pr-4">
                    {/* Datum realizace označí zakázku kontaktu jako hotovou (poděkování pak nabídne Dnes udělat). */}
                    <ActionForm action={updateRealizedAtAction} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={c.id} />
                      <input
                        type="date"
                        name="realized_at"
                        defaultValue={c.realized_at ? c.realized_at.slice(0, 10) : ''}
                        onChange={(e) => e.currentTarget.form?.requestSubmit()}
                        title="Uloží se po změně data"
                        className="border border-neutral-light rounded-lg px-2 py-1 text-xs outline-none focus:border-primary"
                      />
                    </ActionForm>
                  </td>
                  <td className="py-4 pr-4">
                    <span className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40">{c.source}</span>
                  </td>
                  <td className="py-4 pr-4">
                    {c.last_email_at ? (
                      <span
                        className={c.last_email_status === 'sent' ? 'text-green-600 font-bold text-xs' : 'text-red-500 font-bold text-xs'}
                        title={c.last_email_status === 'sent' ? 'Poděkování odesláno' : 'Odeslání selhalo'}
                      >
                        {fmt(c.last_email_at)}
                      </span>
                    ) : c.realized_at ? (
                      <Link prefetch={false}
                        href={todayHref}
                        title="Poděkování se posílá u zakázky v panelu Dnes udělat"
                        className="text-xs font-bold text-primary-ink hover:underline whitespace-nowrap"
                      >
                        Dnes udělat →
                      </Link>
                    ) : (
                      <span className="text-neutral-dark/30 text-xs">—</span>
                    )}
                  </td>
                  {/* Akce zůstávají vidět i při vodorovném posunu tabulky. */}
                  <td className="py-4 pl-2 sticky right-0 bg-white">
                    <div className="flex items-center gap-1 justify-end">
                      <CustomerDetail customer={c} />
                      <ActionForm action={deleteCustomerAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" title="Smazat" aria-label="Smazat" className="p-2 rounded-lg text-neutral-dark/30 hover:text-red-500 hover:bg-red-50 transition-colors"><Icons.Trash className="w-5 h-5" /></button>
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
        <div className={`flex items-center justify-between gap-4 mt-6 pt-4 border-t border-neutral-light ${novaSprava ? 'max-sm:flex-wrap' : ''}`}>
          <span className="text-xs text-neutral-dark/50 font-medium">{rangeFrom}–{rangeTo} z {filtered.length}</span>
          <div className={`flex items-center gap-3 ${novaSprava ? 'max-sm:flex-wrap' : ''}`}>
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
              className={`text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none ${novaSprava ? 'max-sm:min-h-11' : ''}`}
            >
              ← Předchozí
            </button>
            <span className="text-xs font-bold text-neutral-dark/60 whitespace-nowrap">Strana {currentPage} / {totalPages}</span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}
              className={`text-[10px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-neutral-dark/60 hover:text-neutral-dark disabled:opacity-30 disabled:pointer-events-none ${novaSprava ? 'max-sm:min-h-11' : ''}`}
            >
              Další →
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
