import type { FollowUpDb } from './followup';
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
}

export interface TimelineEvent {
  id: number;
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
  actor?: string | null;
}

const MESSAGE_LABELS: Record<string, string> = {
  poptavka: 'Poptávka', odpoved: 'Odpověď', dotaz: 'Dotaz', nabidka: 'Nabídka',
  koncept: 'Koncept', podekovani: 'Poděkování', pripominka: 'Připomínka',
};

function eventText(event: TimelineEvent): string {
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
      return payload.snooze ? `Odloženo do ${value('at') ?? '—'}` : value('step') ? `Další krok: ${value('step')}${value('at') ? ` · ${value('at')}` : ''}` : 'Další krok dokončen';
    case 'quote_revision':
      return `Upravená nabídka${typeof payload.version === 'number' ? ` · verze ${payload.version}` : ''}${value('summary') ? `: ${value('summary')}` : ''}`;
    case 'quote_version':
      return `Verze nabídky${typeof payload.version === 'number' ? ` ${payload.version}` : ''}`;
    case 'merge':
      return 'Sloučení kontaktů';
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
  }));
  items.push(...events.map((event): TimelineItem => ({ key: `event-${event.id}`, at: event.created_at, type: 'event', label: 'Systémová událost', text: eventText(event), actor: event.actor })));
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

export interface JobSummary {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  title: string | null;
  site_address: string | null;
  stage: string;
  next_step: string | null;
  next_step_at: string | null;
  updated_at: string;
  last_message_at: string | null;
  last_direction: 'in' | 'out' | null;
  waiting: number;
}

export const JOB_LIST_LIMIT = 200;

export const JOB_FILTERS = {
  aktivni: 'Aktivní',
  ceka: 'Čeká na nás',
  odeslane: 'Odeslané nabídky',
  realizovane: 'Realizované',
  ztracene: 'Ztracené',
  vse: 'Vše',
} as const;
export type JobFilter = keyof typeof JOB_FILTERS;

export function jobFilter(value?: string): JobFilter {
  return value && Object.prototype.hasOwnProperty.call(JOB_FILTERS, value) ? value as JobFilter : 'aktivni';
}

const JOB_SUMMARY_SQL = `WITH job_summary AS (
     SELECT j.id, j.customer_id, c.name AS customer_name, j.title, j.site_address, j.stage,
            j.next_step, j.next_step_at, j.updated_at, m.created_at AS last_message_at,
            m.direction AS last_direction, CASE WHEN m.direction = 'in' THEN 1 ELSE 0 END AS waiting
       FROM jobs j LEFT JOIN customers c ON c.id = j.customer_id
       LEFT JOIN messages m ON m.id = (
         SELECT id FROM messages WHERE job_id = j.id AND status = 'ok'
           AND direction IN ('in', 'out') AND kind <> 'koncept'
         ORDER BY julianday(created_at) DESC, id DESC LIMIT 1
       )
      WHERE ? = '' OR instr(lower(coalesce(c.name, '')), lower(?)) > 0
         OR instr(lower(coalesce(j.title, '')), lower(?)) > 0
         OR instr(lower(coalesce(j.site_address, '')), lower(?)) > 0
    )`;

export async function listJobs(db: FollowUpDb, options: { filter?: JobFilter; q?: string } = {}): Promise<JobSummary[]> {
  const filter = jobFilter(options.filter);
  const q = options.q?.trim() ?? '';
  const stages = filter === 'aktivni' ? ACTIVE_STAGES : filter === 'odeslane' ? ['odeslano', 'jednani']
    : filter === 'realizovane' ? REALIZED_STAGES : filter === 'ztracene' ? ['odmitnuto'] : null;
  const { results } = await db.prepare(`${JOB_SUMMARY_SQL}
     SELECT * FROM job_summary
      WHERE (? IS NULL OR stage IN (SELECT value FROM json_each(?)))
        AND (? = 0 OR waiting = 1)
      ORDER BY waiting DESC, julianday(coalesce(last_message_at, updated_at)) DESC, id DESC LIMIT ?`)
    .bind(q, q, q, q, stages ? JSON.stringify(stages) : null, stages ? JSON.stringify(stages) : null, filter === 'ceka' ? 1 : 0, JOB_LIST_LIMIT)
    .all<JobSummary>();
  return results;
}

export async function countJobs(db: FollowUpDb, search = ''): Promise<Record<JobFilter, number>> {
  const q = search.trim();
  const { results } = await db.prepare(`${JOB_SUMMARY_SQL}
     SELECT stage, waiting, count(*) AS total FROM job_summary GROUP BY stage, waiting`)
    .bind(q, q, q, q).all<{ stage: string; waiting: number; total: number }>();
  const counts: Record<JobFilter, number> = { aktivni: 0, ceka: 0, odeslane: 0, realizovane: 0, ztracene: 0, vse: 0 };
  for (const row of results) {
    counts.vse += row.total;
    if (ACTIVE_STAGES.some((stage) => stage === row.stage)) counts.aktivni += row.total;
    if (row.waiting === 1) counts.ceka += row.total;
    if (row.stage === 'odeslano' || row.stage === 'jednani') counts.odeslane += row.total;
    if (REALIZED_STAGES.some((stage) => stage === row.stage)) counts.realizovane += row.total;
    if (row.stage === 'odmitnuto') counts.ztracene += row.total;
  }
  return counts;
}
