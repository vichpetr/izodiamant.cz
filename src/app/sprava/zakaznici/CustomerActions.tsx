'use client';

import { useState } from 'react';
import type { TargetOption } from '../zakazky/crmActions';
import { mergeCustomersManyAction, newJobAction } from '../zakazky/crmActions';
import { Field, NewMailForm, NoteDialog } from '../zakazky/JobActions';
import { AttachDialog } from '../zakazky/MessageTarget';
import CustomerPicker from './CustomerPicker';
import Dialog, { confirmBtn } from '../Dialog';
import { ghostBtn, inputCls, primarySmall } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';

const btn = 'min-h-11 sm:min-h-0';
export interface MergeCandidate { id: number; name: string; contact: string; jobs: number }

export function CustomerActions({ customer }: { customer: { id: number; name: string; email: string | null } }) {
  const [open, setOpen] = useState<'mail' | 'note' | 'job' | 'merge' | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!customer.email} title={customer.email ? undefined : 'Zákazník nemá e-mail'} onClick={() => setOpen('mail')} className={`${primarySmall} ${btn}`}>Napsat e-mail</button>
      <button type="button" onClick={() => setOpen('note')} className={`${ghostBtn} ${btn} !bg-white`}>Zapsat hovor nebo poznámku</button>
      <button type="button" onClick={() => setOpen('job')} className={`${ghostBtn} ${btn} !bg-white`}>Nová zakázka</button>
      <button type="button" onClick={() => setOpen('merge')} className={`${ghostBtn} ${btn} !bg-white`}>Sloučit zákazníka…</button>
      {open === 'mail' && customer.email && <Dialog title="Napsat e-mail" onClose={close} wide><NewMailForm customerId={customer.id} to={customer.email} onDone={close} /></Dialog>}
      {open === 'note' && <NoteDialog customerId={customer.id} onClose={close} />}
      {open === 'job' && <NewJobDialog customerId={customer.id} onClose={close} />}
      {open === 'merge' && <MergeWithDialog customer={customer} onClose={close} />}
    </div>
  );
}

export function AttachButton({ customerId, customerName, jobs }: { customerId: number; customerName: string; jobs: TargetOption['jobs'] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${ghostBtn} ${btn}`}>Přidat nepřiřazenou zprávu…</button>
      {open && <AttachDialog customerId={customerId} customerName={customerName} jobs={jobs} onClose={() => setOpen(false)} />}
    </>
  );
}

function NewJobDialog({ customerId, onClose }: { customerId: number; onClose: () => void }) {
  const [formAction, pending] = useToastAction(newJobAction, onClose);
  return (
    <Dialog title="Nová zakázka" onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        <input type="hidden" name="customer_id" value={customerId} />
        <Field label="Název"><input name="title" required maxLength={200} placeholder="Rodinný dům Hradec" className={inputCls} /></Field>
        <Field label="Místo realizace"><input name="site_address" maxLength={200} className={inputCls} /></Field>
        <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Zakládám…' : 'Založit zakázku'}</button>
      </form>
    </Dialog>
  );
}

function MergeWithDialog({ customer, onClose }: { customer: { id: number; name: string }; onClose: () => void }) {
  const [people, setPeople] = useState<MergeCandidate[] | null>(null);
  if (people) return <MergeCustomersDialog people={people} onClose={onClose} onDone={onClose} />;
  return (
    <Dialog title="Sloučit zákazníka" onClose={onClose}>
      <p>S kým sloučit zákazníka <strong>{customer.name}</strong>?</p>
      <CustomerPicker excludeId={customer.id} onPick={(self, other) => setPeople([self, other])} />
    </Dialog>
  );
}

/** Potvrzení sloučení dvou a více zákazníků: který záznam zůstane. */
export function MergeCustomersDialog({ people, onClose, onDone }: { people: MergeCandidate[]; onClose: () => void; onDone: () => void }) {
  const [formAction, pending] = useToastAction(mergeCustomersManyAction, onDone);
  const best = [...people].sort((a, b) => b.jobs - a.jobs || a.id - b.id)[0];
  return (
    <Dialog title={`Sloučit zákazníky (${people.length})`} onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        {people.map((p) => <input key={p.id} type="hidden" name="customer_id" value={p.id} />)}
        <fieldset className="space-y-2">
          <legend className="mb-2 font-bold">Který záznam zůstane</legend>
          {people.map((p) => (
            <label key={p.id} className="flex cursor-pointer gap-3 rounded-xl border-2 border-neutral-light p-3 has-[:checked]:border-primary">
              <input type="radio" name="keep_id" value={p.id} defaultChecked={p.id === best.id} className="mt-0.5 h-5 w-5 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]"><strong className="block">{p.name}</strong><span className="text-neutral-dark/70">{p.contact || 'bez kontaktu'} · zakázky: {p.jobs}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="text-neutral-dark/70">Zakázky, nabídky a zprávy ostatních se převedou k němu. Chybějící e-mail nebo telefon se doplní. Vrátit to jde v detailu zákazníka.</p>
        <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Slučuji…' : 'Sloučit'}</button>
      </form>
    </Dialog>
  );
}
