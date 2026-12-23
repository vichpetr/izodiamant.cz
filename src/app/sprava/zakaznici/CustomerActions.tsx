'use client';

import { useState } from 'react';
import type { TargetOption } from '../zakazky/crmActions';
import { mergeCustomersManyAction, newJobAction } from '../zakazky/crmActions';
import { Field, NewMailForm, NoteDialog } from '../zakazky/JobActions';
import { AttachDialog } from '../zakazky/MessageTarget';
import CustomerPicker from './CustomerPicker';
import Dialog, { DialogFoot, confirmBtn, optCls } from '../Dialog';
import { ghostBtn, inputCls, primarySmall } from '../nabidky/ui';
import { updateCustomerAction } from './actions';
import type { CustomerForm } from './customerForm';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';

export interface MergeCandidate { id: number; name: string; contact: string; jobs: number }

export function CustomerActions({ customer }: { customer: { id: number; name: string; email: string | null } }) {
  const [open, setOpen] = useState<'mail' | 'note' | 'job' | 'merge' | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!customer.email} title={customer.email ? undefined : 'Zákazník nemá e-mail'} onClick={() => setOpen('mail')} className={primarySmall}>Napsat e-mail</button>
      <button type="button" onClick={() => setOpen('note')} className={`${ghostBtn} !bg-white`}>Zapsat hovor</button>
      <button type="button" onClick={() => setOpen('job')} className={`${ghostBtn} !bg-white`}>Nová zakázka</button>
      <button type="button" onClick={() => setOpen('merge')} className={`${ghostBtn} !bg-white`}>Sloučit zákazníka…</button>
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
      <button type="button" onClick={() => setOpen(true)} className={primarySmall}>Přidat nepřiřazenou zprávu…</button>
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
        <Field label="Zakázka"><input name="title" required maxLength={200} placeholder="Rodinný dům Hradec" className={inputCls} /></Field>
        <Field label="Místo realizace"><input name="site_address" maxLength={200} className={inputCls} /></Field>
        <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Zakládám…' : 'Založit zakázku'}</button></DialogFoot>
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
            <label key={p.id} className={optCls}>
              <input type="radio" name="keep_id" value={p.id} defaultChecked={p.id === best.id} className="mt-0.5 h-5 w-5 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]"><strong className="block">{p.name}</strong><span className="text-neutral-dark/70">{p.contact || 'bez kontaktu'} · zakázky: {p.jobs}</span></span>
            </label>
          ))}
        </fieldset>
        <p className="text-neutral-dark/70">Zakázky, nabídky a zprávy ostatních se převedou k němu. Chybějící e-mail nebo telefon se doplní. Vrátit to jde v detailu zákazníka.</p>
        <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Slučuji…' : 'Sloučit'}</button></DialogFoot>
      </form>
    </Dialog>
  );
}

export function EditCustomerButton({ customer, wide = false }: { customer: CustomerForm; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  const [formAction, pending] = useToastAction(updateCustomerAction, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${wide ? ghostBtn : primarySmall} w-full`}>{customer.email ? 'Upravit údaje' : 'Doplnit e-mail a údaje'}</button>
      {open && (
        <Dialog title="Údaje zákazníka" onClose={() => setOpen(false)}>
          <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
            <input type="hidden" name="id" value={customer.id} />
            <Field label="Jméno"><input name="name" required maxLength={120} defaultValue={customer.name} className={inputCls} /></Field>
            <Field label="E-mail"><input name="email" type="email" maxLength={254} defaultValue={customer.email ?? ''} className={inputCls} /></Field>
            <Field label="Telefon"><input name="phone" type="tel" maxLength={40} defaultValue={customer.phone ?? ''} className={inputCls} /></Field>
            <Field label="Oslovení v e-mailu"><input name="salutation" maxLength={80} defaultValue={customer.salutation ?? ''} placeholder="Dobrý den, pane Nováku," className={inputCls} /></Field>
            <Field label="Velikost / hodnota"><input name="job_size" maxLength={120} defaultValue={customer.job_size ?? ''} className={inputCls} /></Field>
            <Field label="Poznámka"><textarea name="project" rows={4} maxLength={4000} defaultValue={customer.project ?? ''} className={inputCls} /></Field>
            <p className="text-sm text-neutral-dark/70">Změna platí pro všechny zakázky zákazníka.</p>
            <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button></DialogFoot>
          </form>
        </Dialog>
      )}
    </>
  );
}
