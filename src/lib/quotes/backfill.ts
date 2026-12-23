// Přenos historie ze starých tabulek do modelu zakázky (crm/backfill-zakazek).
// Jde pustit opakovaně: co už v novém modelu je, přeskočí. Pořadí kroků je důležité –
// zprávy hledají zakázku přes quotes.job_id, které nastaví krok „nabídky“.
// Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { createJob, recordMessage, type JobStage, type MessageKind } from './jobs';
import { transitionStage } from './pipeline';

export interface BackfillDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<{ meta: { last_row_id?: number | null } }>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

export interface BackfillCounts {
  /** false = došel rozpočet dotazů, je potřeba pustit znovu (pokračuje, kde skončil). */
  hotovo?: boolean;
  kontaktyNormalizace: number;
  zakazkyKNabidkam: number;
  zakazkyBezNabidky: number;
  realizovaneZakazky: number;
  prijateEmaily: number;
  zpravyKNabidkam: number;
  podekovani: number;
  podkladyKZakazce: number;
  aktivitaZakazek: number;
}

/**
 * Skutečná poslední aktivita zakázky: vznik, poslední zpráva, změna nabídky, realizace.
 * Přenos historie dřív psal do updated_at čas běhu, takže staré zakázky vypadaly 90 dní
 * jako živé a nové poptávky téhož člověka se k nim připojovaly.
 */
const ACTIVITY_SQL = `max(jobs.created_at,
  coalesce((SELECT max(m.created_at) FROM messages m WHERE m.job_id = jobs.id AND m.status = 'ok'), jobs.created_at),
  coalesce((SELECT max(q.updated_at) FROM quotes q WHERE q.job_id = jobs.id), jobs.created_at),
  coalesce(jobs.realized_at, jobs.created_at))`;

const DIGITS_SQL = `replace(replace(replace(replace(replace(replace(coalesce(phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '/', '')`;

/** Stav nabídky → stav zakázky. */
export function stageOfQuote(status: string | null | undefined): JobStage {
  switch (status) {
    case 'odeslano':
      return 'odeslano';
    case 'prijato':
      return 'prijato';
    case 'odmitnuto':
      return 'odmitnuto';
    default:
      return 'nabidka';
  }
}

/** Kolik dotazů smí jeden běh udělat (D1 dovolí 1000 na vyvolání workeru, necháváme rezervu). */
export const QUERY_BUDGET = 400;

class BudgetExceeded extends Error {}

/**
 * Obal nad DB, který počítá dotazy. Běh se ukončí jen mezi položkami (checkpoint),
 * nikdy uprostřed – jinak by vznikla zakázka bez vazby na nabídku.
 */
function withBudget(db: BackfillDb, budget: number): { db: BackfillDb; checkpoint: () => void } {
  let used = 0;
  const RESERVE = 20; // nejvíc dotazů na jednu položku
  return {
    db: {
      prepare(query: string) {
        used++;
        return db.prepare(query);
      },
    } as BackfillDb,
    checkpoint() {
      if (used > budget - RESERVE) throw new BudgetExceeded();
    },
  };
}

const INBOX_KIND: Record<string, MessageKind> = { nabidka: 'poptavka', dotaz: 'dotaz', odpoved: 'odpoved' };
const QUOTE_MESSAGE_KIND: Record<string, MessageKind> = { draft: 'koncept', sent: 'nabidka', reply: 'odpoved', pripominka: 'pripominka' };

async function all<T>(db: BackfillDb, sql: string, ...values: unknown[]): Promise<T[]> {
  return (await db.prepare(sql).bind(...values).all<T>()).results ?? [];
}

async function count(db: BackfillDb, sql: string, ...values: unknown[]): Promise<number> {
  const row = await db.prepare(sql).bind(...values).first<{ n: number }>();
  return Number(row?.n ?? 0);
}

/**
 * Je už zpráva v novém modelu? Podle Message-ID, a když chybí (chyba odeslání,
 * koncept), podle druhu, předmětu a času ±10 s – dual write ji mohl zapsat sám.
 */
async function messageExists(db: BackfillDb, m: { messageId: string | null; kind: MessageKind; subject: string | null; at: string }): Promise<boolean> {
  if (m.messageId) {
    return (await count(db, 'SELECT count(*) AS n FROM messages WHERE message_id = ?', m.messageId)) > 0;
  }
  return (
    (await count(
      db,
      `SELECT count(*) AS n FROM messages WHERE kind = ? AND coalesce(subject, '') = coalesce(?, '')
         AND datetime(created_at) BETWEEN datetime(?, '-10 seconds') AND datetime(?, '+10 seconds')`,
      m.kind,
      m.subject,
      m.at,
      m.at,
    )) > 0
  );
}

/** Kolik toho backfill udělá – jen čte. */
export async function backfillPreview(db: BackfillDb): Promise<BackfillCounts> {
  return {
    kontaktyNormalizace: await count(
      db,
      `SELECT count(*) AS n FROM customers WHERE (email_norm IS NULL AND email LIKE '%@%') OR (phone_norm IS NULL AND length(${DIGITS_SQL}) >= 9)`,
    ),
    zakazkyKNabidkam: await count(db, 'SELECT count(*) AS n FROM quotes WHERE job_id IS NULL'),
    zakazkyBezNabidky: await count(
      db,
      `SELECT count(*) AS n FROM customers c WHERE c.merged_into_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.customer_id = c.id)
         AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.customer_id = c.id)`,
    ),
    realizovaneZakazky: await count(
      db,
      `SELECT count(*) AS n FROM customers c WHERE c.realized_at IS NOT NULL AND c.merged_into_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.customer_id = c.id AND j.realized_at IS NOT NULL)`,
    ),
    prijateEmaily: await count(db, `SELECT count(*) AS n FROM inbox_messages WHERE msg_id IS NULL AND status IN ('nabidka', 'dotaz', 'odpoved')`),
    zpravyKNabidkam: await count(db, 'SELECT count(*) AS n FROM quote_messages'),
    podekovani: await count(db, "SELECT count(*) AS n FROM email_log WHERE kind IS NULL OR kind = 'podekovani'"),
    podkladyKZakazce: await count(
      db,
      'SELECT count(*) AS n FROM quote_files f JOIN quotes q ON q.id = f.quote_id WHERE f.job_id IS NULL',
    ),
    aktivitaZakazek: await count(db, `SELECT count(*) AS n FROM jobs WHERE updated_at > ${ACTIVITY_SQL}`),
  };
}

/**
 * Přenese historii. `zpravyKNabidkam` a `podekovani` počítají jen nově zapsané zprávy
 * (náhled ukazuje všechny řádky, které se kontrolují).
 */
export async function runBackfill(rawDb: BackfillDb, actor: string, budget = QUERY_BUDGET): Promise<BackfillCounts> {
  const { db, checkpoint } = withBudget(rawDb, budget);
  const out: BackfillCounts = {
    hotovo: false,
    kontaktyNormalizace: 0,
    zakazkyKNabidkam: 0,
    zakazkyBezNabidky: 0,
    realizovaneZakazky: 0,
    prijateEmaily: 0,
    zpravyKNabidkam: 0,
    podekovani: 0,
    podkladyKZakazce: 0,
    aktivitaZakazek: 0,
  };
  try {
    await steps(db, actor, out, checkpoint);
    out.hotovo = true;
  } catch (err) {
    if (!(err instanceof BudgetExceeded)) throw err;
  }
  return out;
}

async function steps(db: BackfillDb, actor: string, out: BackfillCounts, checkpoint: () => void): Promise<void> {
  const now = new Date().toISOString();

  // 1) Normalizované kontakty (stejná pravidla jako contact.ts).
  out.kontaktyNormalizace = await count(
    db,
    `SELECT count(*) AS n FROM customers WHERE (email_norm IS NULL AND email LIKE '%@%') OR (phone_norm IS NULL AND length(${DIGITS_SQL}) >= 9)`,
  );
  await db.prepare(`UPDATE customers SET email_norm = lower(trim(email)) WHERE email_norm IS NULL AND email LIKE '%@%'`).bind().run();
  await db
    .prepare(`UPDATE customers SET phone_norm = substr(${DIGITS_SQL}, -9) WHERE phone_norm IS NULL AND length(${DIGITS_SQL}) >= 9`)
    .bind()
    .run();

  // 2) Zakázka ke každé nabídce (jedna nabídka = jedna zakázka, čas vzniku z nabídky).
  const quotes = await all<{
    id: number;
    customer_id: number | null;
    site_name: string | null;
    site_address: string | null;
    city: string | null;
    region: string | null;
    status: string | null;
    source: string;
    created_at: string;
    created_by: string | null;
  }>(db, 'SELECT id, customer_id, site_name, site_address, city, region, status, source, created_at, created_by FROM quotes WHERE job_id IS NULL ORDER BY created_at, id');
  for (const q of quotes) {
    checkpoint();
    const jobId = await createJob(db, {
      customerId: q.customer_id,
      title: q.site_name,
      siteAddress: q.site_address,
      city: q.city,
      region: q.region,
      stage: stageOfQuote(q.status),
      source: q.source === 'email' ? 'email' : 'manual',
      createdBy: q.created_by ?? actor,
      at: q.created_at,
    });
    await db.prepare('UPDATE quotes SET job_id = ? WHERE id = ? AND job_id IS NULL').bind(jobId, q.id).run();
    out.zakazkyKNabidkam++;
  }

  // 3) Kontakty bez nabídky i bez zakázky: poptávka, nebo hotová zakázka podle realized_at.
  const customers = await all<{
    id: number;
    project: string | null;
    source: string;
    realized_at: string | null;
    created_at: string;
    created_by: string | null;
  }>(
    db,
    `SELECT id, project, source, realized_at, created_at, created_by FROM customers c WHERE c.merged_into_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.customer_id = c.id)
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.customer_id = c.id)
     ORDER BY created_at, id`,
  );
  for (const c of customers) {
    checkpoint();
    await createJob(db, {
      customerId: c.id,
      title: c.project ? c.project.split('\n')[0].slice(0, 120) : null,
      stage: c.realized_at ? 'hotovo' : 'poptavka',
      source: c.source || 'manual',
      realizedAt: c.realized_at,
      createdBy: c.created_by ?? actor,
      at: c.created_at,
    });
    out.zakazkyBezNabidky++;
  }

  // 4) Realizace u kontaktů s nabídkou: označí nejnovější zakázku jako hotovou.
  const realized = await all<{ id: number; realized_at: string }>(
    db,
    `SELECT id, realized_at FROM customers c WHERE c.realized_at IS NOT NULL AND c.merged_into_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.customer_id = c.id AND j.realized_at IS NOT NULL)`,
  );
  for (const c of realized) {
    checkpoint();
    const job = await db
      .prepare('SELECT id, updated_at FROM jobs WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
      .bind(c.id)
      .first<{ id: number; updated_at: string }>();
    if (!job) continue;
    await transitionStage(db, job.id, 'hotovo', { actor, at: now, force: true, event: { source: 'backfill' } });
    await db
      .prepare('UPDATE jobs SET realized_at = ?, updated_at = max(?, ?) WHERE id = ?')
      .bind(c.realized_at, job.updated_at, c.realized_at, job.id)
      .run();
    out.realizovaneZakazky++;
  }

  // 5) Přijaté e-maily (bez reklam a chyb). Bez nabídky skončí ve frontě „Čeká na přiřazení“.
  const inbox = await all<{
    id: number;
    message_id: string;
    from_email: string | null;
    from_name: string | null;
    subject: string | null;
    body_text: string | null;
    status: string;
    received_at: string | null;
    processed_at: string;
    job_id: number | null;
  }>(
    db,
    `SELECT i.id, i.message_id, i.from_email, i.from_name, i.subject, i.body_text, i.status, i.received_at, i.processed_at, q.job_id
       FROM inbox_messages i LEFT JOIN quotes q ON q.id = i.quote_id
      WHERE i.msg_id IS NULL AND i.status IN ('nabidka', 'dotaz', 'odpoved')
      ORDER BY coalesce(i.received_at, i.processed_at), i.id`,
  );
  for (const m of inbox) {
    checkpoint();
    const msgId = await recordMessage(db, {
      jobId: m.job_id,
      direction: 'in',
      kind: INBOX_KIND[m.status],
      messageId: m.message_id,
      fromEmail: m.from_email,
      fromName: m.from_name,
      subject: m.subject,
      bodyText: m.body_text,
      matchRule: m.status === 'nabidka' ? 'nova_poptavka' : m.job_id ? 'nabidka' : null,
      createdBy: 'system',
      at: m.received_at || m.processed_at,
    });
    await db.prepare('UPDATE inbox_messages SET msg_id = ? WHERE id = ? AND msg_id IS NULL').bind(msgId, m.id).run();
    out.prijateEmaily++;
  }

  // 6) Zprávy k nabídkám (koncepty, odeslané nabídky, odpovědi).
  const qm = await all<{
    direction: string;
    kind: string;
    subject: string | null;
    counterpart: string | null;
    message_id: string | null;
    status: string;
    error: string | null;
    created_at: string;
    created_by: string | null;
    job_id: number | null;
  }>(
    db,
    `SELECT m.direction, m.kind, m.subject, m.counterpart, m.message_id, m.status, m.error, m.created_at, m.created_by, q.job_id
       FROM quote_messages m JOIN quotes q ON q.id = m.quote_id ORDER BY m.created_at, m.id`,
  );
  for (const m of qm) {
    checkpoint();
    const kind = QUOTE_MESSAGE_KIND[m.kind] ?? 'odpoved';
    if (await messageExists(db, { messageId: m.message_id, kind, subject: m.subject, at: m.created_at })) continue;
    const inbound = m.direction === 'in';
    await recordMessage(db, {
      jobId: m.job_id,
      direction: inbound ? 'in' : 'out',
      kind,
      messageId: m.message_id,
      fromEmail: inbound ? m.counterpart : null,
      toEmail: inbound ? null : m.counterpart,
      subject: m.subject,
      matchRule: 'nabidka',
      status: m.status === 'error' ? 'error' : 'ok',
      error: m.error,
      createdBy: m.created_by,
      at: m.created_at,
    });
    out.zpravyKNabidkam++;
  }

  // 7) Poděkování po realizaci (email_log) k nejnovější zakázce zákazníka.
  const thanks = await all<{
    customer_id: number | null;
    to_email: string;
    subject: string;
    status: string;
    resend_id: string | null;
    error: string | null;
    sent_by: string;
    sent_at: string;
  }>(db, "SELECT customer_id, to_email, subject, status, resend_id, error, sent_by, sent_at FROM email_log WHERE kind IS NULL OR kind = 'podekovani' ORDER BY sent_at, id");
  for (const e of thanks) {
    checkpoint();
    if (await messageExists(db, { messageId: e.resend_id, kind: 'podekovani', subject: e.subject, at: e.sent_at })) continue;
    const job = e.customer_id
      ? await db.prepare('SELECT id FROM jobs WHERE customer_id = ? ORDER BY created_at DESC, id DESC LIMIT 1').bind(e.customer_id).first<{ id: number }>()
      : null;
    await recordMessage(db, {
      jobId: job?.id ?? null,
      direction: 'out',
      kind: 'podekovani',
      messageId: e.resend_id,
      toEmail: e.to_email,
      subject: e.subject,
      status: e.status === 'sent' ? 'ok' : 'error',
      error: e.error,
      createdBy: e.sent_by,
      at: e.sent_at,
    });
    out.podekovani++;
  }

  // 8) Podklady (plánky, přílohy) k zakázce své nabídky.
  out.podkladyKZakazce = await count(db, 'SELECT count(*) AS n FROM quote_files f JOIN quotes q ON q.id = f.quote_id WHERE f.job_id IS NULL AND q.job_id IS NOT NULL');
  await db
    .prepare('UPDATE quote_files SET job_id = (SELECT job_id FROM quotes q WHERE q.id = quote_files.quote_id) WHERE job_id IS NULL')
    .bind()
    .run();

  // 9) Poslední aktivita zakázky podle skutečných zpráv a nabídek (jen snižuje).
  out.aktivitaZakazek = await count(db, `SELECT count(*) AS n FROM jobs WHERE updated_at > ${ACTIVITY_SQL}`);
  await db.prepare(`UPDATE jobs SET updated_at = ${ACTIVITY_SQL} WHERE updated_at > ${ACTIVITY_SQL}`).bind().run();
}
