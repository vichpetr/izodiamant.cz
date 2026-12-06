// Hledání existujícího kontaktu v `customers`, ať jeden člověk nevzniká v CRM víckrát.
// Sdílí web (src/lib/db.ts, admin akce) i quotes-worker (import z e-mailu) – proto
// relativní importy a žádné `@/` aliasy.

/** E-mail pro porovnání: bez mezer na krajích, malými písmeny. Prázdný → null. */
export function normalizeEmail(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().toLowerCase();
  return s.includes('@') ? s : null;
}

/** Posledních 9 číslic telefonu (české/slovenské číslo bez předvolby). Kratší → null. */
export function phoneKey(v: string | null | undefined): string | null {
  const digits = (v ?? '').replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : null;
}

// Stejné očištění telefonu v SQL – staré záznamy mají mezery, pomlčky, +420 apod.
const PHONE_SQL = `substr(replace(replace(replace(replace(replace(replace(coalesce(phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '/', ''), -9)`;

interface Db {
  prepare(query: string): { bind(...values: unknown[]): { first<T = Record<string, unknown>>(): Promise<T | null> } };
}

export interface ContactMatch {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  project: string | null;
  job_size: string | null;
  realized_at: string | null;
  matchedBy: 'email' | 'phone';
}

/**
 * Nejnovější zákazník se stejným e-mailem, jinak se stejným telefonem. Nic → null.
 * Hledá i v dalších adresách kontaktu (contact_identities, např. po sloučení) a sloučené
 * duplikáty přeskočí – vrátí hlavní záznam.
 */
export async function findContact(
  db: Db,
  contact: { email?: string | null; phone?: string | null },
): Promise<ContactMatch | null> {
  const cols = 'id, name, email, phone, project, job_size, realized_at';
  const email = normalizeEmail(contact.email);
  if (email) {
    const row = await db
      .prepare(
        `SELECT ${cols} FROM customers WHERE merged_into_id IS NULL AND (lower(trim(email)) = ?
           OR id IN (SELECT customer_id FROM contact_identities WHERE kind = 'email' AND value_norm = ?))
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(email, email)
      .first<Omit<ContactMatch, 'matchedBy'>>();
    if (row) return { ...row, matchedBy: 'email' };
  }
  const phone = phoneKey(contact.phone);
  if (phone) {
    const row = await db
      .prepare(
        `SELECT ${cols} FROM customers WHERE merged_into_id IS NULL AND (${PHONE_SQL} = ?
           OR id IN (SELECT customer_id FROM contact_identities WHERE kind = 'phone' AND value_norm = ?))
         ORDER BY created_at DESC LIMIT 1`,
      )
      .bind(phone, phone)
      .first<Omit<ContactMatch, 'matchedBy'>>();
    if (row) return { ...row, matchedBy: 'phone' };
  }
  return null;
}

/** Text další poptávky připojený k popisu zakázky, ať se původní nepřepíše. */
export function appendInquiry(existing: string | null, added: string | null | undefined, label: string, isoDate: string): string | null {
  const next = (added ?? '').trim();
  if (!next) return existing;
  if (!existing?.trim()) return next;
  if (existing.includes(next)) return existing;
  return `${existing}\n\n— ${label} ${isoDate.slice(0, 10)}:\n${next}`;
}
