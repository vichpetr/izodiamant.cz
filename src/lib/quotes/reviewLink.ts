import type { D1Database } from '../db';
import type { JobsDb } from './jobs';
import { mergedReviewJob } from './undo';

export type ReviewPlatform = 'google' | 'firmy' | 'facebook';

export function isReviewPlatform(value: string): value is ReviewPlatform {
  return value === 'google' || value === 'firmy' || value === 'facebook';
}

export function isReviewToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function createReviewToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const PRODUCTION_ORIGIN = 'https://izodiamant.cz';

export function reviewLink(token: string, origin: string = PRODUCTION_ORIGIN): string {
  return `${origin}/hodnoceni/${token}`;
}

export async function ensureReviewToken(db: JobsDb, jobId: number): Promise<string> {
  const job = await db.prepare('SELECT r.token FROM jobs j LEFT JOIN review_links r ON r.job_id = j.id WHERE j.id = ?').bind(jobId).first<{ token: string | null }>();
  if (!job) throw new Error('Zakázka nenalezena.');
  if (job.token) return job.token;
  await db.prepare('INSERT INTO review_links (token, job_id, created_at) VALUES (?, ?, ?) ON CONFLICT(job_id) DO NOTHING')
    .bind(createReviewToken(), jobId, new Date().toISOString()).run();
  // Souběžné odeslání a vytvoření odkazu v administraci musí vrátit tentýž uložený token.
  const saved = await db.prepare('SELECT token FROM review_links WHERE job_id = ?').bind(jobId).first<{ token: string }>();
  if (!saved?.token) throw new Error('Odkaz na hodnocení se nepodařilo uložit.');
  return saved.token;
}

export async function reviewJob(db: JobsDb, token: string): Promise<{ id: number } | null> {
  if (!isReviewToken(token)) return null;
  const link = await db.prepare('SELECT job_id AS id FROM review_links WHERE token = ?').bind(token).first<{ id: number }>();
  if (link) return link;
  const id = await mergedReviewJob(db, token);
  return id ? { id } : null;
}

export async function recordReviewClick(db: D1Database, token: string, platform: string, now = new Date()): Promise<boolean> {
  if (!isReviewPlatform(platform)) return false;
  const job = await reviewJob(db, token);
  if (!job) return false;
  const at = now.toISOString();
  await db.batch([
    db.prepare('INSERT INTO job_events (job_id, type, payload, actor, created_at) VALUES (?, ?, ?, NULL, ?)')
      .bind(job.id, 'review_click', JSON.stringify({ platform }), at),
    db.prepare("UPDATE jobs SET review_status = 'kliknuto', updated_at = ? WHERE id = ? AND review_status IN ('nevyzadano', 'vyzadano')")
      .bind(at, job.id),
  ]);
  return true;
}
