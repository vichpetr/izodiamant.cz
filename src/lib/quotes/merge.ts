// Duplicitní kontakty (crm/slouceni-kontaktu): návrhy skupin a sloučení duplikátu do
// hlavního záznamu. Nic se nemaže – duplikát dostane merged_into_id a zmizí ze seznamů,
// jeho nabídky, zakázky a e-maily se přepojí a adresy zůstanou jako další identity kontaktu.
// Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { normalizeEmail, phoneKey } from './contact';

interface Stmt {
  bind(...values: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface MergeDb {
  prepare(query: string): Stmt;
  batch(statements: Stmt[]): Promise<unknown[]>;
}

export type DuplicateReason = 'email' | 'telefon' | 'jmeno' | 'domena';

export interface DuplicateMember {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
  realized_at: string | null;
  quotes: number;
}

export interface DuplicateGroup {
  reasons: DuplicateReason[];
  /** Navržený hlavní záznam: nejvíc nabídek, pak nejstarší. */
  primaryId: number;
  members: DuplicateMember[];
}

/** Domény, kde stejná doména neznamená stejnou firmu. */
const FREEMAIL = new Set([
  'gmail.com', 'seznam.cz', 'email.cz', 'post.cz', 'centrum.cz', 'atlas.cz', 'volny.cz', 'quick.cz', 'tiscali.cz',
  'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'me.com', 'yahoo.com', 'azet.sk', 'zoznam.sk', 'protonmail.com', 'proton.me',
]);

function nameKey(name: string): string | null {
  const s = name.trim().toLowerCase().replace(/\s+/g, ' ');
  // Jen víceslovná jména – samotné „Novák“ nebo „SVJ“ je příliš slabé vodítko.
  return s.includes(' ') ? s : null;
}

/** Skupiny kontaktů, které jsou nejspíš stejný člověk nebo firma. */
export async function findDuplicateGroups(db: MergeDb): Promise<DuplicateGroup[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.name, c.email, c.phone, c.created_at, c.realized_at,
              (SELECT count(*) FROM quotes q WHERE q.customer_id = c.id) AS quotes
         FROM customers c WHERE c.merged_into_id IS NULL ORDER BY c.created_at, c.id`,
    )
    .all<DuplicateMember>();

  let distinct: { a_id: number; b_id: number }[] = [];
  try {
    distinct = (await db.prepare('SELECT a_id, b_id FROM customer_distinct_pairs').all<{ a_id: number; b_id: number }>()).results;
  } catch (err) {
    if (!/no such table.*customer_distinct_pairs/i.test(err instanceof Error ? err.message : String(err))) throw err;
  }

  const activeIds = new Set(results.map((c) => c.id));
  distinct = distinct.filter((pair) => activeIds.has(pair.a_id) && activeIds.has(pair.b_id));
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const reasons = new Map<number, Set<DuplicateReason>>();
  const excluded = new Map<number, Set<number>>();
  for (const c of results) {
    parent.set(c.id, c.id);
    excluded.set(c.id, new Set());
  }
  for (const pair of distinct) {
    excluded.get(pair.a_id)!.add(pair.b_id);
    excluded.get(pair.b_id)!.add(pair.a_id);
  }

  const link = (key: string | null, reason: DuplicateReason, seen: Map<string, number[]>, id: number) => {
    if (!key) return;
    const others = seen.get(key) ?? [];
    seen.set(key, [...others, id]);
    for (const other of others) {
      const a = find(other);
      const b = find(id);
      if (a !== b) {
        // Zákaz platí pro celou skupinu, i když by dvojici propojil třetí kontakt.
        if (excluded.get(a)!.has(b)) continue;
        parent.set(b, a);
        for (const blocked of excluded.get(b)!) {
          excluded.get(a)!.add(blocked);
          excluded.get(blocked)!.delete(b);
          excluded.get(blocked)!.add(a);
        }
        excluded.delete(b);
      }
      for (const x of [other, id]) {
        if (!reasons.has(x)) reasons.set(x, new Set());
        reasons.get(x)!.add(reason);
      }
    }
  };

  const byEmail = new Map<string, number[]>();
  const byPhone = new Map<string, number[]>();
  const byName = new Map<string, number[]>();
  const byDomain = new Map<string, number[]>();
  for (const c of results) {
    const email = normalizeEmail(c.email);
    link(email, 'email', byEmail, c.id);
    link(phoneKey(c.phone), 'telefon', byPhone, c.id);
    link(nameKey(c.name), 'jmeno', byName, c.id);
    const domain = email?.split('@')[1] ?? null;
    link(domain && !FREEMAIL.has(domain) ? domain : null, 'domena', byDomain, c.id);
  }

  const groups = new Map<number, DuplicateMember[]>();
  for (const c of results) {
    const root = find(c.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(c);
  }

  const order: DuplicateReason[] = ['email', 'telefon', 'jmeno', 'domena'];
  return [...groups.values()]
    .filter((members) => members.length > 1)
    .map((members) => {
      const rs = new Set<DuplicateReason>();
      for (const m of members) reasons.get(m.id)?.forEach((r) => rs.add(r));
      const primary = [...members].sort((a, b) => b.quotes - a.quotes || a.created_at.localeCompare(b.created_at) || a.id - b.id)[0];
      return { reasons: order.filter((r) => rs.has(r)), primaryId: primary.id, members };
    })
    .sort((a, b) => order.indexOf(a.reasons[0]) - order.indexOf(b.reasons[0]) || b.members.length - a.members.length);
}

export async function markCustomersDistinct(db: MergeDb, ids: number[], actor: string): Promise<void> {
  const unique = [...new Set(ids)].sort((a, b) => a - b);
  if (unique.length < 2 || unique.some((id) => !Number.isSafeInteger(id) || id <= 0)) throw new Error('Vyberte alespoň dva platné kontakty.');
  for (const id of unique) {
    const row = await db.prepare('SELECT id FROM customers WHERE id = ? AND merged_into_id IS NULL').bind(id).first();
    if (!row) throw new Error('Kontakt nebyl nalezen nebo už je sloučený.');
  }
  const now = new Date().toISOString();
  const statements: Stmt[] = [];
  for (let a = 0; a < unique.length; a++) {
    for (let b = a + 1; b < unique.length; b++) {
      statements.push(db.prepare('INSERT OR IGNORE INTO customer_distinct_pairs (a_id, b_id, created_by, created_at) VALUES (?, ?, ?, ?)')
        .bind(unique[a], unique[b], actor, now));
    }
  }
  await db.batch(statements);
}

interface CustomerRow {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  project: string | null;
  job_size: string | null;
  realized_at: string | null;
  created_at: string;
  last_contact_at: string | null;
  merged_into_id: number | null;
}

/**
 * Sloučí `dupId` do `keepId` v jedné dávce (D1 batch = jedna transakce): přepojí nabídky,
 * zakázky, e-maily a identity, doplní hlavnímu záznamu chybějící údaje a duplikát označí.
 */
export async function mergeCustomers(db: MergeDb, keepId: number, dupId: number, actor: string): Promise<{ keepName: string; dupName: string }> {
  if (keepId === dupId) throw new Error('Nelze sloučit kontakt sám se sebou.');
  const get = (id: number) => db.prepare('SELECT * FROM customers WHERE id = ?').bind(id).first<CustomerRow>();
  const [keep, dup] = [await get(keepId), await get(dupId)];
  if (!keep || !dup) throw new Error('Kontakt nebyl nalezen.');
  if (keep.merged_into_id || dup.merged_into_id) throw new Error('Jeden z kontaktů už je sloučený.');

  const now = new Date().toISOString();
  const lastContact = [keep.last_contact_at, keep.created_at, dup.last_contact_at, dup.created_at]
    .filter((x): x is string => !!x)
    .sort()
    .pop()!;
  const project =
    dup.project?.trim() && !(keep.project ?? '').includes(dup.project.trim())
      ? keep.project?.trim()
        ? `${keep.project}\n\n— Sloučeno z kontaktu „${dup.name}“:\n${dup.project.trim()}`
        : dup.project
      : keep.project;

  const identities: [string, string | null][] = [
    ['email', normalizeEmail(dup.email)],
    ['phone', phoneKey(dup.phone)],
  ];
  const keepEmail = normalizeEmail(keep.email ?? dup.email);
  const keepPhone = phoneKey(keep.phone ?? dup.phone);

  const job = await db.prepare('SELECT id FROM jobs WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1').bind(keepId).first<{ id: number }>();
  const dupJob = await db.prepare('SELECT id FROM jobs WHERE customer_id = ? ORDER BY updated_at DESC LIMIT 1').bind(dupId).first<{ id: number }>();

  await db.batch([
    db.prepare('UPDATE quotes SET customer_id = ? WHERE customer_id = ?').bind(keepId, dupId),
    db.prepare('UPDATE jobs SET customer_id = ? WHERE customer_id = ?').bind(keepId, dupId),
    db.prepare('UPDATE email_log SET customer_id = ? WHERE customer_id = ?').bind(keepId, dupId),
    db.prepare('UPDATE contact_identities SET customer_id = ? WHERE customer_id = ?').bind(keepId, dupId),
    ...identities
      .filter(([kind, v]) => v && v !== (kind === 'email' ? keepEmail : keepPhone))
      .map(([kind, v]) =>
        db
          .prepare(`INSERT OR IGNORE INTO contact_identities (customer_id, kind, value_norm, source, created_at) VALUES (?, ?, ?, 'merge', ?)`)
          .bind(keepId, kind, v, now),
      ),
    db
      .prepare(
        `UPDATE customers SET email = coalesce(email, ?), phone = coalesce(phone, ?), project = ?, job_size = coalesce(job_size, ?),
           realized_at = coalesce(realized_at, ?), last_contact_at = ?, email_norm = ?, phone_norm = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(dup.email, dup.phone, project, dup.job_size, dup.realized_at, lastContact, keepEmail, keepPhone, now, keepId),
    db.prepare('UPDATE customers SET merged_into_id = ?, updated_at = ? WHERE id = ?').bind(keepId, now, dupId),
    db
      .prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(job?.id ?? dupJob?.id ?? null, 'merge', JSON.stringify({ keepId, dupId, dupName: dup.name, dupEmail: dup.email, dupPhone: dup.phone }), actor, now),
  ]);
  return { keepName: keep.name, dupName: dup.name };
}
