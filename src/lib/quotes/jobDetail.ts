import type { FollowUpDb } from './followup';
import { loadTimeline } from './timeline';

export interface JobDetail {
  id: number;
  customer_id: number | null;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  customer_project: string | null;
  maybe_job_id: number | null;
  title: string | null;
  site_address: string | null;
  city: string | null;
  stage: string;
  next_step: string | null;
  next_step_at: string | null;
  lost_reason: string | null;
  realized_at: string | null;
  review_status: string | null;
}

export interface JobQuote {
  id: number;
  number: string | null;
  status: string;
  created_at: string;
}

export interface JobFile {
  r2_key: string;
  filename: string;
  size: number;
  created_at: string;
  source: 'quote' | 'mail';
}

export async function getJobDetail(db: FollowUpDb, jobId: number) {
  const job = await db.prepare(
    `SELECT j.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone, c.project AS customer_project
       FROM jobs j LEFT JOIN customers c ON c.id = j.customer_id WHERE j.id = ?`,
  ).bind(jobId).first<JobDetail>();
  if (!job) return null;
  const [timeline, quotes, files] = await Promise.all([
    loadTimeline(db, jobId),
    db.prepare('SELECT id, number, status, created_at FROM quotes WHERE job_id = ? ORDER BY created_at DESC, id DESC').bind(jobId).all<JobQuote>(),
    db.prepare(
      `WITH job_files AS (
         SELECT r2_key, filename, size, created_at FROM quote_files
          WHERE job_id = ? OR quote_id IN (SELECT id FROM quotes WHERE job_id = ?)
       )
       SELECT r2_key, filename, size, created_at, 'quote' AS source FROM job_files
       UNION ALL
       SELECT a.r2_key, a.filename, a.size, a.created_at, 'mail' AS source FROM mail_attachments a
        JOIN messages m ON m.id = a.message_id
        WHERE m.job_id = ? AND NOT EXISTS (SELECT 1 FROM job_files f WHERE f.r2_key = a.r2_key)
          AND (a.file_id IS NULL OR EXISTS (SELECT 1 FROM quote_files f WHERE f.id = a.file_id))
       ORDER BY created_at, r2_key`,
    ).bind(jobId, jobId, jobId).all<JobFile>(),
  ]);
  return { job, timeline, quotes: quotes.results, files: [...new Map(files.results.map((file) => [file.r2_key, file])).values()] };
}
