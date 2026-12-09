'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  CONTACT_FIELDS, contactConflicts, contactMode, selectContactValues,
  type ContactChoices, type ContactField, type ContactFields, type SuggestedContact,
} from '@/lib/quotes/contactSuggest';
import ActionForm, { type ActionState } from '../ActionForm';
import ContactCombobox from './ContactCombobox';

const FIELD_LABELS: Record<ContactField, string> = { name: 'Jméno', email: 'E-mail', phone: 'Telefon' };
type PendingSelection = { contact: SuggestedContact; field?: ContactField; conflicts: ContactField[] };
type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function CreateQuoteButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={disabled || pending} className="btn-primary min-h-11 px-6 py-3 uppercase tracking-widest disabled:opacity-50">{pending ? 'Zakládám…' : 'Založit'}</button>;
}

function QuoteDialog({ customers, action, onClose }: { customers: SuggestedContact[]; action: Action; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const conflictHeading = useRef<HTMLHeadingElement>(null);
  const selectionInput = useRef<HTMLElement | null>(null);
  const [values, setValues] = useState<ContactFields>({ name: '', email: '', phone: '' });
  const [query, setQuery] = useState('');
  const [linked, setLinked] = useState<SuggestedContact | null>(null);
  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [choices, setChoices] = useState<ContactChoices>({});
  const [targetId, setTargetId] = useState<number | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    dialog.current?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus();
  }, []);
  useEffect(() => {
    if (pending) conflictHeading.current?.focus();
    else if (selectionInput.current) {
      selectionInput.current.focus();
      selectionInput.current = null;
    }
  }, [pending]);

  function select(contact: SuggestedContact, field?: ContactField) {
    const conflicts = contactConflicts(values, contact, field);
    selectionInput.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (conflicts.length || (linked && linked.id !== contact.id)) {
      setChoices({});
      setTargetId(contact.id);
      setPending({ contact, field, conflicts });
      return;
    }
    setValues(selectContactValues(values, contact, field));
    setLinked(contact);
    setQuery('');
  }

  function cancelSelection() {
    if (pending?.field) setValues((current) => ({ ...current, [pending.field!]: '' }));
    setQuery('');
    setLinked(null);
    setPending(null);
  }

  const preview = pending ? selectContactValues(values, pending.contact, pending.field, choices) : values;
  const target = pending ? (linked?.id === targetId ? linked : pending.contact) : linked;
  const mode = target ? contactMode(preview, target) : 'link';
  const explanation = target && (mode === 'separate'
    ? `Založí se nový samostatný kontakt ${preview.name} se stejným e-mailem/telefonem.`
    : `Nabídka se připojí ke kontaktu ${target.name}.`);

  return (
    <dialog ref={dialog} aria-labelledby="new-quote-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-3xl bg-white p-5 text-neutral-dark shadow-2xl backdrop:bg-black/50 sm:p-8"
      onCancel={(event) => { event.preventDefault(); if (pending) cancelSelection(); else onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 id="new-quote-title" className="text-lg font-black uppercase italic">Nová cenová nabídka</h2>
        <button type="button" onClick={onClose} aria-label="Zavřít" className="flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-neutral-light">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
      </div>
      <ActionForm action={action} className="flex flex-col gap-4">
        <fieldset disabled={!!pending} className="min-w-0 space-y-4">
          <ContactCombobox label="Najít klienta v evidenci" value={query} onChange={setQuery} onSelect={(contact) => select(contact)}
            customers={customers} placeholder="Začněte psát jméno, e-mail nebo telefon…" />
          <p className="text-sm text-neutral-dark/70">Nebo vyplňte nového klienta níže.</p>
          {linked && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-xl bg-primary/10 px-3 text-sm">
              <span className="min-w-0 break-words py-2">Propojeno s kontaktem: <strong>{linked.name}</strong></span>
              <button type="button" onClick={() => setLinked(null)} className="min-h-11 font-bold underline underline-offset-4">Zrušit propojení</button>
            </div>
          )}
          {CONTACT_FIELDS.map((field) => (
            <ContactCombobox key={field} field={field} label={field === 'name' ? 'Klient (jméno / firma / SVJ) *' : FIELD_LABELS[field]}
              value={values[field]} onChange={(value) => setValues((current) => ({ ...current, [field]: value }))}
              onSelect={(contact) => select(contact, field)} customers={customers} required={field === 'name'} />
          ))}
          <input type="hidden" name="customer_id" value={linked?.id ?? ''} />
          <input type="hidden" name="contact_mode" value={linked ? contactMode(values, linked) : 'link'} />
          {!linked && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-neutral-dark/80">
              <input type="checkbox" name="add_to_crm" defaultChecked className="h-5 w-5 shrink-0 accent-primary" />
              Přidat klienta i do evidence zákazníků
            </label>
          )}
          {linked && !pending && <p className="text-sm text-neutral-dark/80" aria-live="polite">{explanation}</p>}
        </fieldset>
        {pending && (
          <section aria-labelledby="contact-conflict-title" className="space-y-4 border-t-2 border-neutral-light pt-4">
            <h3 ref={conflictHeading} tabIndex={-1} id="contact-conflict-title" className="font-bold">Kontakt v evidenci má jiné údaje</h3>
            {pending.conflicts.map((field) => (
              <fieldset key={field} className="min-w-0">
                <legend className="text-sm font-bold">{FIELD_LABELS[field]}</legend>
                {(['keep', 'take'] as const).map((choice) => (
                  <label key={choice} className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm">
                    <input type="radio" name={`conflict-${field}`} value={choice} checked={(choices[field] ?? 'take') === choice}
                      onChange={() => setChoices((current) => ({ ...current, [field]: choice }))} className="h-5 w-5 shrink-0 accent-primary" />
                    <span className="min-w-0 break-words">{choice === 'keep' ? `Ponechat zadané: ${values[field]}` : `Převzít z evidence: ${pending.contact[field]}`}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            {linked && linked.id !== pending.contact.id && (
              <fieldset className="min-w-0">
                <legend className="text-sm font-bold">Ke kterému kontaktu nabídku připojit?</legend>
                {[linked, pending.contact].map((contact) => (
                  <label key={contact.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-sm">
                    <input type="radio" name="conflict-target" checked={targetId === contact.id} onChange={() => setTargetId(contact.id)} className="h-5 w-5 shrink-0 accent-primary" />
                    <span className="min-w-0 break-words">{contact.name}<span className="block text-xs text-neutral-dark/70">{[contact.email, contact.phone].filter(Boolean).join(' · ')}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            <p className="text-sm" aria-live="polite">{explanation}</p>
            <div className="flex flex-wrap justify-end gap-3">
              <button type="button" onClick={cancelSelection} className="min-h-11 px-3 text-sm font-bold">Zrušit výběr</button>
              <button type="button" className="btn-primary min-h-11 px-6" onClick={() => {
                setValues(preview); setLinked(target); setPending(null); setQuery('');
              }}>Použít</button>
            </div>
          </section>
        )}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="min-h-11 px-4 text-xs font-black uppercase tracking-widest text-neutral-dark/70">Zrušit</button>
          <CreateQuoteButton disabled={!!pending} />
        </div>
      </ActionForm>
    </dialog>
  );
}

export default function NewQuoteModal({ customers, action, mobileFloating = false }: { customers: SuggestedContact[]; action: Action; mobileFloating?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={mobileFloating ? 'Nová nabídka' : undefined}
        className={`btn-primary py-3 px-8 uppercase tracking-widest ${mobileFloating ? 'max-sm:fixed max-sm:right-4 max-sm:bottom-[calc(80px+env(safe-area-inset-bottom))] max-sm:z-40 max-sm:h-14 max-sm:w-14 max-sm:rounded-2xl max-sm:p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink' : ''}`}>
        {mobileFloating && <svg className="h-6 w-6 sm:hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>}
        <span className={mobileFloating ? 'hidden sm:inline' : undefined}>+ Nová nabídka</span>
      </button>
      {open && <QuoteDialog customers={customers} action={action} onClose={() => setOpen(false)} />}
    </>
  );
}
