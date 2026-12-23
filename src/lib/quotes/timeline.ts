import type { FollowUpDb } from './followup';
import type { JobSummary } from './jobList';
import { ACTIVE_STAGES, REALIZED_STAGES, lostReasonLabel, stageLabel } from './pipeline';
import { REPLY_LABEL_TEXT, parseReplyLabel } from './replies';
import { REVIEW_STATUS_LABELS, type ReviewStatus } from './reviews';

export interface TimelineMessage {
  id: number;
  direction: 'in' | 'out' | 'internal';
  kind: string;
  message_id: string | null;
  in_reply_to: string | null;
  references_ids: string | null;
  from_email: string | null;
  from_name: string | null;
  to_email: string | null;
  subject: string | null;
  body_text: string | null;
  ai_label: string | null;
  status: string;
  error: string | null;
  created_at: string;
  created_by?: string | null;
  job_id?: number | null;
}

export interface TimelineEvent {
  id: number;
  job_id?: number | null;
  type: string;
  payload: string | null;
  actor: string | null;
  created_at: string;
}

export interface TimelineItem {
  key: string;
  at: string;
  type: 'incoming' | 'outgoing' | 'internal' | 'event';
  label: string;
  text: string;
  message?: TimelineMessage;
  jobId?: number | null;
  actor?: string | null;
}

export const MESSAGE_LABELS: Record<string, string> = {
  poptavka: 'Poptávka', odpoved: 'Odpověď', dotaz: 'Dotaz', nabidka: 'Nabídka',
  koncept: 'Koncept', podekovani: 'Poděkování', pripominka: 'Připomínka',
  zprava: 'E-mail', interni: 'Poznámka', hovor: 'Hovor',
};

/** Datum v události; starší záznamy mají celý ISO čas. */
function eventDay(value: string | null): string {
  const d = new Date(value ?? '');
  return isNaN(d.getTime()) ? value ?? '' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'Europe/Prague' });
}

export function eventText(event: TimelineEvent): string {
  let payload: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(event.payload ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>;
  } catch {}
  const value = (key: string) => typeof payload[key] === 'string' ? payload[key] as string : null;
  switch (event.type) {
    case 'stage':
      return `${value('from') ? `${stageLabel(value('from'))} → ` : ''}${stageLabel(value('to'))}${value('reason') ? ` · ${lostReasonLabel(value('reason'))}` : ''}`;
    case 'review':
      return `Hodnocení: ${REVIEW_STATUS_LABELS[value('status') as ReviewStatus] ?? value('status') ?? 'změna'}${typeof payload.attempt === 'number' ? ` · ${payload.attempt}. odeslání` : ''}`;
    case 'review_click':
    case 'click':
      return `Proklik${value('site') ? ` · ${value('site')}` : ''}`;
    case 'next_step':
      return payload.snooze ? `Připomenout ${eventDay(value('at')) || '—'}` : value('step') ? `Připomenout${value('at') ? ` ${eventDay(value('at'))}` : ''}: ${value('step')}` : 'Další krok dokončen';
    case 'quote_revision':
      return `Upravená nabídka${typeof payload.version === 'number' ? ` · verze ${payload.version}` : ''}${value('summary') ? `: ${value('summary')}` : ''}`;
    case 'quote_version':
      return `Verze nabídky${typeof payload.version === 'number' ? ` ${payload.version}` : ''}`;
    case 'merge':
      return 'Sloučení kontaktů';
    case 'merge_jobs':
      return `Sloučeno se zakázkou „${value('dupTitle') ?? `č. ${payload.dupId}`}“`;
    case 'message_move':
      return value('text') ?? 'Přesun zprávy';
    case 'undo':
      return `Vráceno: ${value('label') ?? 'úprava'}`;
    case 'edit':
      return 'Upravený název nebo místo zakázky';
    case 'handled':
      return 'Vyřízeno, odpověď není potřeba';
    case 'note':
      return value('text') ?? value('note') ?? event.payload ?? 'Poznámka';
    default:
      return [event.type, event.payload].filter(Boolean).join(' · ');
  }
}

export function buildTimeline(messages: readonly TimelineMessage[], events: readonly TimelineEvent[]): TimelineItem[] {
  const items: TimelineItem[] = messages.map((message) => ({
    key: `message-${message.id}`,
    at: message.created_at,
    type: message.direction === 'in' ? 'incoming' : message.direction === 'out' ? 'outgoing' : 'internal',
    label: `${MESSAGE_LABELS[message.kind] ?? message.kind}${message.ai_label ? ` · ${REPLY_LABEL_TEXT[parseReplyLabel(message.ai_label)]}` : ''}`,
    text: message.body_text ?? '',
    message,
    jobId: message.job_id ?? null,
    ...(message.direction === 'internal' ? { actor: message.created_by } : {}),
  }));
  items.push(...events.map((event): TimelineItem => ({ key: `event-${event.id}`, at: event.created_at, type: 'event', label: 'Systémová událost', text: eventText(event), jobId: event.job_id ?? null, actor: event.actor })));
  return items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.key.localeCompare(b.key, 'en', { numeric: true }));
}

export async function loadTimeline(db: FollowUpDb, jobId: number): Promise<TimelineItem[]> {
  const [messages, events] = await Promise.all([
    db.prepare('SELECT * FROM messages WHERE job_id = ? ORDER BY created_at, id').bind(jobId).all<TimelineMessage>(),
    db.prepare('SELECT * FROM job_events WHERE job_id = ? ORDER BY created_at, id').bind(jobId).all<TimelineEvent>(),
  ]);
  return buildTimeline(messages.results, events.results);
}

export function waitingForUs(last: Pick<TimelineMessage, 'direction' | 'status' | 'kind'> | null): boolean {
  return last?.direction === 'in' && last.status === 'ok' && last.kind !== 'koncept';
}

export const JOB_LIST_LIMIT = 2000;

const sqlList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

// Čeká na nás: živá zakázka (nebo dotaz), kde poslední zpráva je od klienta, případně nová
// poptávka úplně bez zprávy. U uzavřené jen reklamace, nebo dotaz či souhlas,
// který přišel až po uzavření. „Vyřízeno“ (handled_at) čekání
// ukončí, dokud nepřijde další zpráva. Připomenutí na pozdější den ho odloží do toho dne. Stejně tak zadaný termín realizace: do něj není co řešit.
const WAITING_SQL = `CASE
    WHEN julianday(j.next_step_at) > julianday('now') AND julianday(coalesce(m.created_at, j.created_at)) <=
      (SELECT max(julianday(e.created_at)) FROM job_events e WHERE e.job_id = j.id AND e.type = 'next_step'
         AND json_valid(e.payload) AND json_extract(e.payload, '$.at') IS NOT NULL) THEN 0
    WHEN m.id IS NULL THEN j.stage = 'poptavka' AND j.handled_at IS NULL
    WHEN m.direction <> 'in' THEN 0
    WHEN j.handled_at IS NOT NULL AND julianday(m.created_at) <= julianday(j.handled_at) THEN 0
    WHEN j.stage = 'realizace' AND j.next_step_at IS NOT NULL AND julianday(m.created_at) <=
      (SELECT max(julianday(e.created_at)) FROM job_events e WHERE e.job_id = j.id AND e.type = 'stage') THEN 0
    WHEN j.stage IN (${sqlList([...ACTIVE_STAGES, 'dotaz'])}) THEN 1
    WHEN j.stage IN (${sqlList(REALIZED_STAGES)}) AND coalesce(m.ai_label, '') = 'reklamace' THEN 1
    ELSE coalesce(m.ai_label IN ('dotaz', 'souhlas', 'reklamace') AND julianday(m.created_at) >
      (SELECT max(julianday(e.created_at)) FROM job_events e WHERE e.job_id = j.id AND e.type = 'stage'), 0) END`;

/** Nadpis poznámky, jak ji k poptávce z kalkulačky ukládá /api/send. */
const REQUEST_NOTE = 'Poznámka zákazníka:';

const JOB_SUMMARY_SQL = `SELECT j.id, j.customer_id, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.salutation AS customer_salutation,
       j.title, j.site_address, j.city, j.stage, j.next_step, j.next_step_at, j.realized_at, j.lost_reason, j.maybe_job_id, j.created_at, j.updated_at,
       m.created_at AS last_message_at, m.direction AS last_direction, ${WAITING_SQL} AS waiting,
       q.id AS quote_id, q.number AS quote_number, q.status AS quote_status, q.site_address AS quote_site_address, q.city AS quote_city,
       CASE WHEN j.source = 'kalkulacka' AND instr(c.project, j.title || char(10)) = 1 AND instr(c.project, '${REQUEST_NOTE}') > 0
         THEN substr(c.project, instr(c.project, '${REQUEST_NOTE}') + length('${REQUEST_NOTE}'), 120) END AS request_note,
       min(j.created_at, coalesce((SELECT min(created_at) FROM messages WHERE job_id = j.id AND direction = 'in' AND status = 'ok'), j.created_at)) AS asked_at,
       (SELECT group_concat(coalesce(number, '') || ' ' || coalesce(client_name, '') || ' ' || coalesce(client_email, '') || ' ' || coalesce(site_name, '') || ' ' || coalesce(site_address, '') || ' ' || coalesce(city, ''), ' ')
          FROM quotes WHERE job_id = j.id) AS quote_text,
       CASE WHEN j.customer_id IS NULL THEN 1 ELSE (SELECT count(*) FROM jobs o WHERE o.customer_id = j.customer_id) END AS customer_jobs
  FROM jobs j LEFT JOIN customers c ON c.id = j.customer_id
  LEFT JOIN messages m ON m.id = (
    SELECT id FROM messages WHERE job_id = j.id AND status = 'ok' AND direction IN ('in', 'out') AND kind <> 'koncept'
    ORDER BY julianday(created_at) DESC, id DESC LIMIT 1)
  LEFT JOIN quotes q ON q.id = (
    SELECT id FROM quotes WHERE job_id = j.id ORDER BY status = 'odmitnuto', created_at DESC, id DESC LIMIT 1)`;

/** Celý seznam zakázek; filtr a hledání dělá jobList.ts v prohlížeči. */
export async function listJobs(db: FollowUpDb, where: { jobId?: number; customerId?: number } = {}): Promise<JobSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (${JOB_SUMMARY_SQL} WHERE (? IS NULL OR j.id = ?) AND (? IS NULL OR j.customer_id = ?))
        ORDER BY waiting DESC, julianday(coalesce(last_message_at, updated_at)) DESC, id DESC LIMIT ?`,
    )
    .bind(where.jobId ?? null, where.jobId ?? null, where.customerId ?? null, where.customerId ?? null, JOB_LIST_LIMIT)
    .all<JobSummary>();
  return results;
}

export async function getJobSummary(db: FollowUpDb, jobId: number): Promise<JobSummary | null> {
  return (await listJobs(db, { jobId }))[0] ?? null;
}
