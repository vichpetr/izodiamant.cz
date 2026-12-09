import { normalizeEmail, phoneKey } from './contact';

export type ContactFields = { name: string; email: string; phone: string };
export type SuggestedContact = { id: number; name: string; email: string | null; phone: string | null };
export type ContactField = keyof ContactFields;
export type ContactChoices = Partial<Record<ContactField, 'keep' | 'take'>>;
export const CONTACT_FIELDS: ContactField[] = ['name', 'email', 'phone'];

function searchKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function phoneSearch(value: string): string {
  return value.replace(/\D/g, '').replace(/^(?:00420|420)(?=\d)/, '');
}

export function filterContacts(contacts: SuggestedContact[], query: string, field?: ContactField): SuggestedContact[] {
  const key = searchKey(query);
  const digits = phoneSearch(query);
  if ((field === 'phone' ? digits.length : key.length) < (field ? 2 : 1)) return [];
  return contacts.filter((contact) => {
    const fields = field ? [field] : CONTACT_FIELDS;
    return fields.some((f) => f === 'phone'
      ? !!digits && phoneSearch(contact.phone ?? '').includes(digits)
      : searchKey(contact[f] ?? '').includes(key));
  }).slice(0, 8);
}

export function sameContactValue(field: ContactField, a: string, b: string): boolean {
  if (field === 'name') return searchKey(a) === searchKey(b);
  if (field === 'email') return (normalizeEmail(a) ?? a.trim().toLowerCase()) === (normalizeEmail(b) ?? b.trim().toLowerCase());
  return (phoneKey(a) ?? a.replace(/\D/g, '')) === (phoneKey(b) ?? b.replace(/\D/g, ''));
}

export function contactConflicts(values: ContactFields, contact: SuggestedContact, selectedField?: ContactField): ContactField[] {
  return CONTACT_FIELDS.filter((field) => field !== selectedField && values[field].trim() && contact[field]?.trim()
    && !sameContactValue(field, values[field], contact[field]!));
}

export function selectContactValues(values: ContactFields, contact: SuggestedContact, selectedField?: ContactField, choices: ContactChoices = {}): ContactFields {
  const next = { ...values };
  for (const field of CONTACT_FIELDS) {
    if (field === selectedField || !values[field].trim() || (contact[field]?.trim() && choices[field] !== 'keep')) {
      next[field] = contact[field] ?? '';
    }
  }
  return next;
}

export function contactMode(values: ContactFields, contact: SuggestedContact): 'link' | 'separate' {
  return values.name.trim() && !sameContactValue('name', values.name, contact.name) ? 'separate' : 'link';
}

export function quoteContactValues(values: ContactFields, contact?: SuggestedContact | null): ContactFields {
  return {
    name: values.name.trim() || contact?.name.trim() || '',
    email: values.email.trim() || contact?.email?.trim() || '',
    phone: values.phone.trim() || contact?.phone?.trim() || '',
  };
}
