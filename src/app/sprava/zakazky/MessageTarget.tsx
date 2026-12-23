'use client';

// Kam zpráva patří: výběr zákazníka a jeho zakázky (přesun ze zakázky i přiřazení ze schránky),
// a naopak přidání nepřiřazených zpráv z detailu zákazníka.

import { useEffect, useMemo, useState } from 'react';
import { matchesText } from '@/lib/quotes/jobList';
import type { UnassignedMessage } from '@/lib/quotes/communication';
import type { UndoRow } from '@/lib/quotes/undo';
import Dialog, { DialogFoot, confirmBtn } from '../Dialog';
import { fmtDateTime, ghostBtn, inputCls, linkCls, primarySmall } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';
import { attachMessagesAction, moveMessageAction, targetOptionsAction, unassignedAction, undoAction, type TargetOption } from './crmActions';
import { Field } from './JobActions';

function JobSelect({ jobs, value, onChange }: { jobs: TargetOption['jobs']; value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Kam ji zařadit">
      <select name="target_job" value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        <option value="">Jen k zákazníkovi, bez zakázky</option>
        {jobs.map((job) => <option key={job.id} value={job.id}>{job.label} · {job.stage}</option>)}
        <option value="nova">Založit novou zakázku</option>
      </select>
    </Field>
  );
}

/** Tlačítko a okno pro jednu zprávu: `messageId` = přesun, `inboxKey` = přiřazení nepřiřazené. */
export function MessageTargetButton({ messageId, inboxKey, customerId, jobId, label, title, primary = false, link = false }: {
  messageId?: number; inboxKey?: string; customerId?: number | null; jobId?: number | null; label: string; title: string; primary?: boolean; link?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={link ? `${linkCls} max-sm:min-h-11` : primary ? primarySmall : ghostBtn}>{label}</button>
      {open && <TargetDialog messageId={messageId} inboxKey={inboxKey} customerId={customerId} jobId={jobId} title={title} onClose={() => setOpen(false)} />}
    </>
  );
}

function TargetDialog({ messageId, inboxKey, customerId, jobId, title, onClose }: { messageId?: number; inboxKey?: string; customerId?: number | null; jobId?: number | null; title: string; onClose: () => void }) {
  const [options, setOptions] = useState<TargetOption[] | null>(null);
  const [q, setQ] = useState('');
  const [customer, setCustomer] = useState<number | null>(customerId ?? null);
  const [job, setJob] = useState('');
  const [formAction, pending] = useToastAction(messageId ? moveMessageAction : attachMessagesAction, onClose);
  useEffect(() => {
    let live = true;
    targetOptionsAction().then((list) => live && setOptions(list), () => live && setOptions([]));
    return () => { live = false; };
  }, []);
  const picked = options?.find((o) => o.id === customer) ?? null;
  const shown = useMemo(() => (options ?? []).filter((o) => matchesText(q, [o.name, o.contact], o.contact)).slice(0, 30), [options, q]);
  const pick = (option: TargetOption) => {
    setCustomer(option.id);
    setJob(option.defaultJob && option.defaultJob !== jobId ? String(option.defaultJob) : '');
  };
  return (
    <Dialog title={title} onClose={onClose}>
      {!options && <p role="status">Načítám…</p>}
      {options && !picked && (
        <>
          <Field label="Zákazník"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jméno, e-mail nebo telefon" className={inputCls} /></Field>
          <ul className="max-h-72 divide-y divide-neutral-light overflow-y-auto">
            {shown.map((o) => (
              <li key={o.id}><button type="button" onClick={() => pick(o)} className="min-h-11 w-full rounded-lg px-2 py-2 text-left hover:bg-neutral-light"><strong className="block">{o.name}</strong><span className="text-neutral-dark/70">{o.contact || 'bez kontaktu'}</span></button></li>
            ))}
            {shown.length === 0 && <li className="py-3">Nikdo neodpovídá hledání.</li>}
          </ul>
        </>
      )}
      {picked && (
        <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
          {messageId && <input type="hidden" name="message_id" value={messageId} />}
          {inboxKey && <input type="hidden" name="message" value={inboxKey} />}
          <input type="hidden" name="target_customer" value={picked.id} />
          <p className="flex flex-wrap items-center gap-3"><strong>{picked.name}</strong><button type="button" onClick={() => setCustomer(null)} className="min-h-11 font-bold text-primary-ink underline">Jiný zákazník</button></p>
          <JobSelect jobs={picked.jobs.filter((j) => j.id !== jobId)} value={job} onChange={setJob} />
          <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Potvrdit'}</button></DialogFoot>
        </form>
      )}
    </Dialog>
  );
}

/** Přidání nepřiřazených zpráv k zákazníkovi. */
export function AttachDialog({ customerId, customerName, jobs, onClose }: { customerId: number; customerName: string; jobs: TargetOption['jobs']; onClose: () => void }) {
  const [data, setData] = useState<{ messages: UnassignedMessage[] } | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [job, setJob] = useState('');
  const [formAction, pending] = useToastAction(attachMessagesAction, onClose);
  useEffect(() => {
    let live = true;
    unassignedAction(customerId).then((res) => {
      if (!live) return;
      setData(res);
      setJob(res.defaultJob ? String(res.defaultJob) : '');
    }, () => live && setData({ messages: [] }));
    return () => { live = false; };
  }, [customerId]);
  const shown = (data?.messages ?? []).filter((m) => selected.has(m.key) || matchesText(q, [m.from_name, m.from_email, m.subject, m.preview]));
  return (
    <Dialog title="Přidat nepřiřazenou zprávu" onClose={onClose} wide>
      <p>Zprávy ze schránky, které zatím nepatří žádnému zákazníkovi. Přidají se k zákazníkovi <strong>{customerName}</strong>.</p>
      {!data && <p role="status">Načítám…</p>}
      {data?.messages.length === 0 && <p>Žádná nepřiřazená zpráva teď není.</p>}
      {data && data.messages.length > 0 && (
        <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
          <input type="hidden" name="target_customer" value={customerId} />
          <Field label="Hledat"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Odesílatel nebo předmět" className={inputCls} /></Field>
          <ul className="max-h-80 divide-y divide-neutral-light overflow-y-auto">
            {shown.map((m) => (
              <li key={m.key}>
                <label className="flex cursor-pointer items-start gap-3 py-3">
                  <input type="checkbox" name="message" value={m.key} checked={selected.has(m.key)} className="mt-0.5 h-5 w-5 shrink-0"
                    onChange={() => setSelected((prev) => { const next = new Set(prev); if (!next.delete(m.key)) next.add(m.key); return next; })} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <strong className="block">{m.subject || 'Bez předmětu'}</strong>
                    <span className="block text-neutral-dark/70">{m.from_name || m.from_email || 'Neznámý odesílatel'} · {fmtDateTime(m.at)}</span>
                    {m.preview && <span className="mt-1 block text-neutral-dark/70 line-clamp-2">{m.preview}</span>}
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="py-3">Hledání nic nenašlo.</li>}
          </ul>
          <JobSelect jobs={jobs} value={job} onChange={setJob} />
          <DialogFoot><button type="submit" disabled={pending || selected.size === 0} className={confirmBtn}>{pending ? 'Přidávám…' : selected.size > 1 ? `Přidat zprávy (${selected.size})` : 'Přidat zprávu'}</button></DialogFoot>
        </form>
      )}
    </Dialog>
  );
}

/** Nedávná sloučení a přesuny, které jdou vrátit. */
export function UndoList({ items }: { items: UndoRow[] }) {
  const [formAction, pending] = useToastAction(undoAction);
  if (!items.length) return null;
  return (
    <ul className="space-y-2" aria-label="Úpravy, které jdou vrátit">
      {items.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-neutral-dark/10 px-3.5 py-2 text-sm">
          <span className="min-w-0 [overflow-wrap:anywhere]">{item.label} <span className="text-neutral-dark/70">· {fmtDateTime(item.created_at)}</span></span>
          <form onSubmit={submitWithoutReset(formAction)}>
            <input type="hidden" name="undo_id" value={item.id} />
            <button type="submit" disabled={pending} className={linkCls}>Vrátit</button>
          </form>
        </li>
      ))}
    </ul>
  );
}
