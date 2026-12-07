import type { D1Database } from '../db';
import type { JobsDb } from './jobs';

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

export function reviewLink(token: string): string {
  return `https://izodiamant.cz/hodnoceni/${token}`;
}

export async function ensureReviewToken(db: JobsDb, jobId: number): Promise<string> {
  const job = await db.prepare('SELECT review_token FROM jobs WHERE id = ?').bind(jobId).first<{ review_token: string | null }>();
  if (!job) throw new Error('Zakázka nenalezena.');
  if (job.review_token) return job.review_token;
  await db.prepare('UPDATE jobs SET review_token = ? WHERE id = ? AND review_token IS NULL').bind(createReviewToken(), jobId).run();
  // Souběžné odeslání a vytvoření odkazu v administraci musí vrátit tentýž uložený token.
  const saved = await db.prepare('SELECT review_token FROM jobs WHERE id = ?').bind(jobId).first<{ review_token: string | null }>();
  if (!saved?.review_token) throw new Error('Odkaz na hodnocení se nepodařilo uložit.');
  return saved.review_token;
}

export async function reviewJob(db: JobsDb, token: string): Promise<{ id: number } | null> {
  if (!isReviewToken(token)) return null;
  return db.prepare('SELECT id FROM jobs WHERE review_token = ?').bind(token).first<{ id: number }>();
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
