'use server';

// Akce společné pro Dnes, Zakázky, detail zakázky, nabídku i zákazníka (JobActions.tsx).

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDB } from '@/lib/db';
import { sendWebMail } from '@/lib/mailer';
import { addNote, attachMessages, defaultJobFor, listUnassigned, moveMessage, type MessageTarget, type UnassignedMessage } from '@/lib/quotes/communication';
import { latestIncoming, replyHeaders, sendNewMessage } from '@/lib/quotes/conversation';
import { markHandled, setNextStep, snoozeJob } from '@/lib/quotes/followup';
import { createJob, logEvent } from '@/lib/quotes/jobs';
import { mergeCustomers, mergeJobs } from '@/lib/quotes/merge';
import { ACTIVE_STAGES, REALIZED_STAGES, jobStage, stageLabel, transitionStage, type JobStage } from '@/lib/quotes/pipeline';
import { confirmRealization } from '@/lib/quotes/reviews';
import { getJobSummary, listJobs } from '@/lib/quotes/timeline';
import { REMIND_STEP, fmtDay, jobLabel, remindAt, type JobSummary } from '@/lib/quotes/jobList';
import { undo } from '@/lib/quotes/undo';
import type { ActionState } from '../ActionForm';
import { queueAttachedFiles, reviewSendAction } from '../nabidky/actions';
import { requireAdmin } from './auth';

type Db = NonNullable<ReturnType<typeof getDB>>;
type Result = { ok: false; message: string } | { ok: true; message: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function run(fn: (db: Db, admin: string) => Promise<string>): Promise<Result> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const message = await fn(db, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
  }
}

function id(value: FormDataEntryValue | null, what = 'zakázka'): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`Neplatný údaj: ${what}.`);
  return n;
}
const optionalId = (value: FormDataEntryValue | null) => (value ? id(value) : null);
const str = (fd: FormData, name: string, max = 500) => String(fd.get(name) ?? '').trim().slice(0, max);

export async function handledAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    await markHandled(db, id(fd.get('job_id')), admin);
    return 'Vyřízeno. Zakázka už na nás nečeká.';
  });
}

export async function noteAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const call = fd.get('kind') === 'hovor';
    await addNote(db, { jobId: optionalId(fd.get('job_id')), customerId: optionalId(fd.get('customer_id')), kind: call ? 'hovor' : 'interni', text: String(fd.get('text') ?? ''), actor: admin });
    return call ? 'Hovor zapsán.' : 'Poznámka uložena.';
  });
}

/** Do vybraného dne zakázka nečeká na nás a v ten den se ukáže v Dnes. Vrací false, když ji připomene termín realizace. */
async function remind(db: Db, jobId: number, at: string, admin: string): Promise<boolean> {
  const job = await getJobSummary(db, jobId);
  if (!job) throw new Error('Zakázka nebyla nalezena.');
  if (job.stage === 'realizace' && job.next_step_at) return false;
  if ((REALIZED_STAGES as readonly string[]).includes(job.stage)) await snoozeJob(db, jobId, at, admin);
  else await setNextStep(db, jobId, job.next_step || REMIND_STEP, at, admin);
  return true;
}

export async function snoozeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const at = remindAt(str(fd, 'remind_at', 10));
    if (!(await remind(db, id(fd.get('job_id')), at, admin))) throw new Error('Zakázka má termín realizace, připomene se v ten den.');
    return `Připomene se ${fmtDay(at, new Date())}.`;
  });
}

export async function lostAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    await transitionStage(db, id(fd.get('job_id')), 'odmitnuto', { actor: admin, reason: str(fd, 'reason', 40) });
    return 'Zakázka i její otevřené nabídky jsou označené jako ztracené.';
  });
}

/** Hromadný úklid ze seznamu. Nic se neodesílá. */
export async function bulkAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const ids = [...new Set(fd.getAll('job_id').map((v) => id(v)))].slice(0, 200);
    if (!ids.length) throw new Error('Nejdřív označte zakázky.');
    const lost = fd.get('op') === 'ztraceno';
    const reason = str(fd, 'reason', 40);
    const at = lost ? '' : remindAt(str(fd, 'remind_at', 10));
    let done = 0;
    for (const jobId of ids) {
      if (!(ACTIVE_STAGES as readonly string[]).includes((await jobStage(db, jobId)) ?? '')) continue;
      if (lost) await transitionStage(db, jobId, 'odmitnuto', { actor: admin, reason });
      else if (!(await remind(db, jobId, at, admin))) continue;
      done += 1;
    }
    const skipped = ids.length - done;
    return `${lost ? 'Označeno jako ztracené' : `Připomene se ${fmtDay(at, new Date())}`}: ${done}${skipped ? ` (${skipped} přeskočeno: ${lost ? 'už nejsou aktivní' : 'nejsou aktivní nebo mají termín realizace'})` : ''}.`;
  });
}

export async function reopenAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const jobId = id(fd.get('job_id'));
    const row = await db
      .prepare(`SELECT json_extract(payload, '$.from') AS stage FROM job_events WHERE job_id = ? AND type = 'stage' AND json_valid(payload) AND json_extract(payload, '$.to') = 'odmitnuto' ORDER BY id DESC LIMIT 1`)
      .bind(jobId)
      .first<{ stage: string | null }>();
    const back = (ACTIVE_STAGES as readonly string[]).includes(row?.stage ?? '') ? (row!.stage as JobStage) : 'poptavka';
    await transitionStage(db, jobId, back, { actor: admin, onlyFrom: ['odmitnuto'], force: true });
    return `Zakázka je znovu otevřená: ${stageLabel(back)}.`;
  });
}

/** Uzavření realizace: datum a co s poděkováním (hned | dnes | ne). */
export async function finishJobAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const thanks = str(fd, 'thanks', 10);
  const res = await run(async (db, admin) => {
    const jobId = id(fd.get('job_id'));
    const date = str(fd, 'realized_at', 10);
    if (!DATE_RE.test(date)) throw new Error('Zadejte datum realizace.');
    if (date > new Date().toISOString().slice(0, 10)) throw new Error('Datum realizace je v budoucnosti.');
    await confirmRealization(db, jobId, date, admin);
    if (thanks === 'ne') await transitionStage(db, jobId, 'uzavreno', { actor: admin });
    return thanks === 'ne' ? 'Realizace potvrzena, zakázka uzavřená bez poděkování.' : 'Realizace potvrzena. Poděkování čeká v Dnes.';
  });
  if (!res.ok || thanks !== 'hned') return res;
  const sent = await reviewSendAction(null, fd);
  return sent?.ok ? { ok: true, message: `Realizace potvrzena. ${sent.message}` } : { ok: false, message: `Realizace je potvrzená, ale poděkování neodešlo: ${sent?.message ?? 'neznámá chyba'}` };
}

/** Poděkování u realizované zakázky: poslat, nechat v Dnes, nebo uzavřít bez něj. */
export async function thanksAction(prev: ActionState, fd: FormData): Promise<ActionState> {
  const thanks = str(fd, 'thanks', 10);
  if (thanks === 'hned') return reviewSendAction(prev, fd);
  return run(async (db, admin) => {
    if (thanks !== 'ne') return 'Zakázka zůstává v Dnes.';
    await transitionStage(db, id(fd.get('job_id')), 'uzavreno', { actor: admin });
    return 'Zakázka uzavřená bez poděkování.';
  });
}

/** Název a místo zakázky. */
export async function editJobAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const jobId = id(fd.get('job_id'));
    await db
      .prepare('UPDATE jobs SET title = ?, site_address = ?, city = ?, updated_at = ? WHERE id = ?')
      .bind(str(fd, 'title', 200) || null, str(fd, 'site_address', 200) || null, str(fd, 'city', 100) || null, new Date().toISOString(), jobId)
      .run();
    await logEvent(db, jobId, 'edit', {}, admin);
    return 'Zakázka uložena.';
  });
}

/** Oprava data realizace (třeba po hromadném úklidu). */
export async function editRealizedAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const date = str(fd, 'realized_at', 10);
    if (!DATE_RE.test(date)) throw new Error('Zadejte datum realizace.');
    await confirmRealization(db, id(fd.get('job_id')), date, admin);
    return 'Datum realizace uloženo.';
  });
}

export async function newJobAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let jobId = 0;
  const res = await run(async (db, admin) => {
    const customerId = id(fd.get('customer_id'), 'zákazník');
    jobId = await createJob(db, { customerId, title: str(fd, 'title', 200) || null, siteAddress: str(fd, 'site_address', 200) || null, stage: 'poptavka', source: 'manual', createdBy: admin });
    return 'Zakázka založena.';
  });
  if (!res.ok) return res;
  redirect(`/sprava/zakazky/${jobId}`);
}

// ─── E-mail ────────────────────────────────────────────────────────────────

export type MailContext =
  | { ok: true; to: string; subject: string; incoming: { id: number; from: string; at: string; text: string } | null }
  | { ok: false; message: string };

/** Komu a na co se odpovídá; bez příchozí zprávy nový e-mail na adresu zákazníka. */
export async function mailContextAction(jobId: number, reply: boolean): Promise<MailContext> {
  try {
    await requireAdmin();
    const db = getDB();
    const job = db && (await getJobSummary(db, jobId));
    if (!db || !job) return { ok: false, message: 'Zakázka nebyla nalezena.' };
    const incoming = reply ? await latestIncoming(db, jobId) : null;
    if (incoming?.from_email) {
      return {
        ok: true, to: incoming.from_email, subject: replyHeaders(incoming).subject,
        incoming: { id: incoming.id, from: incoming.from_name || incoming.from_email, at: incoming.created_at, text: (incoming.body_text ?? '').slice(0, 4000) },
      };
    }
    if (!job.customer_email) return { ok: false, message: 'Zákazník nemá e-mail. Doplňte ho v jeho údajích, nebo zavolejte.' };
    return { ok: true, to: job.customer_email, subject: job.title ? `Zakázka ${job.title}` : '', incoming: null };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
  }
}

export async function newMailAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const jobId = optionalId(fd.get('job_id'));
    const customer = jobId
      ? await db.prepare('SELECT c.id, c.email FROM jobs j JOIN customers c ON c.id = j.customer_id WHERE j.id = ?').bind(jobId).first<{ id: number; email: string | null }>()
      : await db.prepare('SELECT id, email FROM customers WHERE id = ? AND merged_into_id IS NULL').bind(id(fd.get('customer_id'), 'zákazník')).first<{ id: number; email: string | null }>();
    if (!customer) throw new Error('Zákazník nebyl nalezen.');
    await sendNewMessage(db, { jobId, customerId: customer.id, to: customer.email ?? '', subject: str(fd, 'subject', 200), body: String(fd.get('body') ?? ''), actor: admin }, (mail) => sendWebMail(mail));
    return `E-mail odeslán na ${customer.email}.`;
  });
}

// ─── Sloučení, přesun a vrácení ────────────────────────────────────────────

export async function siblingJobsAction(jobId: number): Promise<{ id: number; label: string; stage: string }[]> {
  await requireAdmin();
  const db = getDB();
  const job = db && (await getJobSummary(db, jobId));
  if (!db || !job?.customer_id) return [];
  return (await listJobs(db, { customerId: job.customer_id })).filter((j) => j.id !== jobId).map((j) => ({ id: j.id, label: jobLabel(j), stage: stageLabel(j.stage) }));
}

export async function mergeJobsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let keep = 0;
  let from = 0;
  const res = await run(async (db, admin) => {
    const jobId = id(fd.get('job_id'));
    const other = id(fd.get('other_id'), 'druhá zakázka');
    const keepOther = fd.get('keep') === 'other';
    keep = keepOther ? other : jobId;
    from = jobId;
    await mergeJobs(db, keep, keepOther ? jobId : other, admin);
    return 'Zakázky sloučeny. Vrátit to jde v historii zakázky.';
  });
  // Detail zakázky, která sloučením zmizela, pokračuje na té, co zůstala.
  if (res.ok && fd.get('stay') === '1' && keep !== from) redirect(`/sprava/zakazky/${keep}`);
  return res;
}

/** „Nechat zvlášť“: e-mail k navržené zakázce nepatří. */
export async function keepSeparateAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db) => {
    await db.prepare('UPDATE jobs SET maybe_job_id = NULL WHERE id = ?').bind(id(fd.get('job_id'))).run();
    return 'Zakázka zůstává samostatná.';
  });
}

/** Sloučí vybrané zákazníky do jednoho. */
export async function mergeCustomersManyAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const keep = id(fd.get('keep_id'), 'zákazník');
    const others = [...new Set(fd.getAll('customer_id').map((v) => id(v, 'zákazník')))].filter((v) => v !== keep);
    if (!others.length || others.length > 10) throw new Error('Vyberte dva až jedenáct zákazníků.');
    let name = '';
    for (const other of others) name = (await mergeCustomers(db, keep, other, admin)).keepName;
    return `Sloučeno do záznamu „${name}“. Vrátit to jde v detailu zákazníka.`;
  });
}

export async function undoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => `Vráceno: ${(await undo(db, str(fd, 'undo_id', 60), admin)).label}.`);
}

function target(fd: FormData): MessageTarget {
  const job = fd.get('target_job');
  return { customerId: id(fd.get('target_customer'), 'zákazník'), jobId: job === 'nova' ? 'nova' : optionalId(job) };
}

export async function moveMessageAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const res = await moveMessage(db, id(fd.get('message_id'), 'zpráva'), target(fd), admin);
    await queueAttachedFiles(res.quoteId, res.mailKeys);
    return res.jobId ? 'Zpráva přesunuta. Vrátit to jde v historii.' : 'Zpráva je teď jen u zákazníka.';
  });
}

export async function attachMessagesAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  return run(async (db, admin) => {
    const res = await attachMessages(db, fd.getAll('message').map(String), target(fd), admin);
    await queueAttachedFiles(res.quoteId, res.mailKeys);
    return `${res.count === 1 ? 'Zpráva přiřazena' : `Přiřazeno zpráv: ${res.count}`} ${res.jobId ? 'k zakázce' : 'k zákazníkovi'}.`;
  });
}

export interface TargetOption {
  id: number;
  name: string;
  contact: string;
  defaultJob: number | null;
  jobs: { id: number; label: string; stage: string }[];
}

/** Zákazníci s jejich zakázkami pro výběr, kam zpráva patří. */
export async function targetOptionsAction(): Promise<TargetOption[]> {
  await requireAdmin();
  const db = getDB();
  if (!db) return [];
  const [{ results: customers }, jobs] = await Promise.all([
    db.prepare('SELECT id, name, email, phone FROM customers WHERE merged_into_id IS NULL ORDER BY name COLLATE NOCASE').bind().all<{ id: number; name: string; email: string | null; phone: string | null }>(),
    listJobs(db),
  ]);
  const byCustomer = new Map<number, JobSummary[]>();
  for (const job of jobs) if (job.customer_id) byCustomer.set(job.customer_id, [...(byCustomer.get(job.customer_id) ?? []), job]);
  return customers.map((c) => {
    const own = byCustomer.get(c.id) ?? [];
    const active = own.filter((j) => (ACTIVE_STAGES as readonly string[]).includes(j.stage));
    return {
      id: c.id, name: c.name, contact: [c.email, c.phone].filter(Boolean).join(' · '), defaultJob: active.length === 1 ? active[0].id : null,
      jobs: own.map((j) => ({ id: j.id, label: jobLabel(j), stage: stageLabel(j.stage) })),
    };
  });
}

export async function unassignedAction(customerId: number): Promise<{ messages: UnassignedMessage[]; defaultJob: number | null }> {
  await requireAdmin();
  const db = getDB();
  if (!db) return { messages: [], defaultJob: null };
  const [messages, defaultJob] = await Promise.all([listUnassigned(db), defaultJobFor(db, customerId)]);
  return { messages, defaultJob };
}
