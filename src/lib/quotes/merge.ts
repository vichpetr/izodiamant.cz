// Duplicitní kontakty (crm/slouceni-kontaktu): návrhy skupin a sloučení duplikátu do
// hlavního záznamu. Nic se nemaže – duplikát dostane merged_into_id a zmizí ze seznamů,
// jeho nabídky, zakázky a e-maily se přepojí a adresy zůstanou jako další identity kontaktu.
// Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { normalizeEmail, phoneKey } from './contact';
import { STAGES } from './pipeline';
import { Reversible, type BatchDb, type BatchStmt } from './undo';

export type MergeDb = BatchDb;
type Stmt = BatchStmt;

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
  [col: string]: unknown;
}

/**
 * Sloučí `dupId` do `keepId` v jedné dávce (D1 batch = jedna transakce): přepojí nabídky,
 * zakázky, zprávy, e-maily a identity, doplní hlavnímu záznamu chybějící údaje a duplikát
 * označí. Jde vrátit (undo.ts).
 */
export async function mergeCustomers(db: MergeDb, keepId: number, dupId: number, actor: string): Promise<{ keepName: string; dupName: string; undoId: string }> {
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

  const change = new Reversible(db);
  change.requires('customers', keepId);
  for (const name of ['quotes', 'jobs', 'messages', 'email_log', 'contact_identities']) await change.relink(name, 'customer_id', dupId, keepId);
  for (const [kind, value] of identities) {
    if (!value || value === (kind === 'email' ? keepEmail : keepPhone)) continue;
    const known = await db.prepare('SELECT id FROM contact_identities WHERE kind = ? AND value_norm = ?').bind(kind, value).first();
    if (known) continue;
    const row = { customer_id: keepId, kind, value_norm: value, source: 'merge', created_at: now };
    change.add('contact_identities', row, { kind, value_norm: value, source: 'merge' });
  }
  change.update('customers', keep, {
    email: keep.email ?? dup.email,
    phone: keep.phone ?? dup.phone,
    project,
    job_size: keep.job_size ?? dup.job_size,
    realized_at: keep.realized_at ?? dup.realized_at,
    last_contact_at: lastContact,
    email_norm: keepEmail,
    phone_norm: keepPhone,
  });
  change.update('customers', dup, { merged_into_id: keepId });
  change.log(db.prepare('UPDATE customers SET updated_at = ? WHERE id IN (?, ?)').bind(now, keepId, dupId));
  change.log(
    db
      .prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(job?.id ?? dupJob?.id ?? null, 'merge', JSON.stringify({ keepId, dupId, dupName: dup.name, dupEmail: dup.email, dupPhone: dup.phone }), actor, now),
  );
  const undoId = await change.commit({ kind: 'merge_customers', label: `Sloučení se zákazníkem „${dup.name}“`, customerId: keepId, actor, at: now });
  return { keepName: keep.name, dupName: dup.name, undoId };
}

/** Pořadí stavů pro sloučení zakázek: zůstane ten, který je dál. */
const STAGE_ORDER: readonly string[] = ['odmitnuto', 'dotaz', ...STAGES.filter((s) => s !== 'odmitnuto' && s !== 'dotaz')];

type JobRow = Record<string, unknown> & { id: number; stage: string; title: string | null; customer_id: number | null; updated_at: string };

/**
 * Sloučí zakázku `dupId` do `keepId`: nabídky, zprávy, soubory i historie se přepojí,
 * chybějící údaje se doplní a prázdná zakázka zmizí (její řádek drží crm_undo).
 */
export async function mergeJobs(db: MergeDb, keepId: number, dupId: number, actor: string): Promise<{ undoId: string }> {
  if (keepId === dupId) throw new Error('Nelze sloučit zakázku samu se sebou.');
  const get = (id: number) => db.prepare('SELECT * FROM jobs WHERE id = ?').bind(id).first<JobRow>();
  const [keep, dup] = [await get(keepId), await get(dupId)];
  if (!keep || !dup) throw new Error('Zakázka nebyla nalezena.');
  if (keep.customer_id && dup.customer_id && keep.customer_id !== dup.customer_id) throw new Error('Zakázky patří různým zákazníkům. Nejdřív slučte zákazníky.');

  const now = new Date().toISOString();
  const change = new Reversible(db);
  change.requires('jobs', keepId);
  for (const name of ['quotes', 'quote_files', 'threads', 'messages', 'job_events', 'email_log']) await change.relink(name, 'job_id', dupId, keepId);
  const matches = await db.prepare('SELECT * FROM review_matches WHERE job_id = ?').bind(dupId).all<Record<string, unknown>>();
  for (const row of matches.results) {
    change.remove('review_matches', row, 'review_id');
    change.add('review_matches', { ...row, job_id: keepId }, { review_id: row.review_id });
  }
  const link = await db.prepare('SELECT * FROM review_links WHERE job_id = ?').bind(dupId).first<Record<string, unknown>>();
  if (link) {
    const own = await db.prepare('SELECT token FROM review_links WHERE job_id = ?').bind(keepId).first();
    change.remove('review_links', link, 'token');
    if (!own) change.add('review_links', { ...link, job_id: keepId }, { token: link.token });
  }
  const { results: hints } = await db.prepare('SELECT id FROM jobs WHERE maybe_job_id = ?').bind(dupId).all<{ id: number }>();
  change.change('jobs', hints.map((h) => h.id).filter((id) => id !== keepId), 'maybe_job_id', dupId, keepId);

  const filled = Object.fromEntries(
    ['customer_id', 'organization_id', 'title', 'site_address', 'city', 'region', 'value_czk', 'review_status', 'utm_source', 'utm_medium', 'utm_campaign', 'gclid', 'landing_page']
      .map((col) => [col, keep[col] ?? dup[col] ?? null]),
  );
  const further = STAGE_ORDER.indexOf(dup.stage) > STAGE_ORDER.indexOf(keep.stage);
  const lead = further ? dup : keep;
  change.update('jobs', keep, {
    ...filled,
    stage: lead.stage,
    lost_reason: lead.lost_reason,
    realized_at: lead.realized_at ?? keep.realized_at ?? dup.realized_at,
    next_step: lead.next_step ?? null,
    next_step_at: lead.next_step_at ?? null,
    handled_at: [keep.handled_at, dup.handled_at].filter(Boolean).sort().pop() ?? null,
    maybe_job_id: keep.maybe_job_id === dupId ? null : keep.maybe_job_id,
    updated_at: keep.updated_at > dup.updated_at ? keep.updated_at : dup.updated_at,
  });
  change.remove('jobs', dup);
  const undoId = await change.commit({
    kind: 'merge_jobs',
    label: `Sloučení se zakázkou „${dup.title || `č. ${dupId}`}“`,
    customerId: keep.customer_id ?? dup.customer_id,
    jobId: keepId,
    actor,
    at: now,
  });
  await db
    .prepare(`INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, 'merge_jobs', ?, ?, ?)`)
    .bind(keepId, JSON.stringify({ dupId, dupTitle: dup.title, undoId }), actor, now)
    .run();
  return { undoId };
}
