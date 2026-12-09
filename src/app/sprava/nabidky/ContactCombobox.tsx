'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { filterContacts, type ContactField, type SuggestedContact } from '@/lib/quotes/contactSuggest';
import { inputCls, labelCls } from './ui';

export default function ContactCombobox({ label, value, onChange, onSelect, customers, field, placeholder, required = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (contact: SuggestedContact) => void;
  customers: SuggestedContact[];
  field?: ContactField;
  placeholder?: string;
  required?: boolean;
}) {
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const matches = filterContacts(customers, value, field);
  const expanded = open && matches.length > 0;
  useEffect(() => {
    if (expanded && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [expanded, active]);
  function select(contact: SuggestedContact) {
    setOpen(false);
    setActive(-1);
    onSelect(contact);
  }
  return (
    <div className="relative min-w-0 flex flex-col gap-1">
      <label htmlFor={id} className={`${labelCls} !text-neutral-dark/70`}>{label}</label>
      <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={`${id}-list`} aria-activedescendant={expanded && active >= 0 && active < matches.length ? `${id}-option-${active}` : undefined}
        name={field ? `client_${field}` : undefined} type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
        value={value} required={required} placeholder={placeholder} autoComplete="off"
        maxLength={field === 'phone' ? 40 : field ? 120 : undefined}
        className={`${inputCls} min-h-11 placeholder:text-neutral-dark/60 ${!field ? 'min-h-14 text-lg' : ''}`}
        onChange={(event) => { onChange(event.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); setOpen(false); return; }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
            event.preventDefault(); setOpen(true);
            setActive((previous) => event.key === 'ArrowDown' ? (previous + 1) % matches.length : (previous <= 0 ? matches.length - 1 : previous - 1));
          }
          if (event.key === 'Enter' && expanded) { event.preventDefault(); select(matches[active >= 0 ? active : 0]); }
        }} />
      {expanded && (
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={label}
          className="absolute top-full left-0 z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border-2 border-neutral-light bg-white shadow-lg">
          {matches.map((contact, index) => (
            <li key={contact.id} id={`${id}-option-${index}`} role="option" aria-selected={active === index}
              onPointerDown={(event) => event.preventDefault()} onClick={() => select(contact)}
              className={`min-h-14 cursor-pointer px-4 py-3 break-words hover:bg-primary/10 ${active === index ? 'bg-primary/15' : ''}`}>
              <span className="block text-sm font-bold">{contact.name}</span>
              <span className="block text-xs text-neutral-dark/70">{[contact.email, contact.phone].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
