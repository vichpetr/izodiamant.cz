// Přihlášení a čas ve správě (crm/aktivita-spravcu): kdo, kdy, na čem a jak dlouho pracoval.
// Neukládá se, co si správce prohlížel ani psal. Čas hlásí prohlížeč (ActivityTracker) jen
// za chvíle, kdy je okno vidět a správce v něm něco dělá; tady se hlídá, aby se nezdvojil.

export interface ActivityDb {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
  };
}

export type Device = 'pocitac' | 'mobil';

export interface AdminVisit {
  id: number;
  email: string;
  device: Device;
  started_at: string;
  last_seen_at: string;
  active_seconds: number;
  edits: number;
}

export interface AdminSummary {
  email: string;
  last_seen_at: string | null;
  visits: number;
  active_seconds: number;
  edits: number;
}

/** Po takové pauze začíná nová návštěva. */
export const VISIT_GAP_MINUTES = 30;
/** Bez pohybu myší, klávesnice či dotyku se po této době čas přestane počítat. */
export const IDLE_MINUTES = 5;
/** Nejdelší úsek v jednom hlášení; prohlížeč posílá zhruba po minutě. */
const MAX_REPORT_SECONDS = 180;
export const KEEP_MONTHS = 12;
export const SUMMARY_DAYS = 30;

const bounded = (value: unknown, max: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
};

export function deviceOf(userAgent: string | null | undefined): Device {
  return /Mobi|Android|iPhone|iPad/i.test(userAgent ?? '') ? 'mobil' : 'pocitac';
}

export async function recordActivity(
  db: ActivityDb,
  report: { email: string; device: Device; seconds: unknown; edits: unknown },
  now = new Date(),
): Promise<void> {
  const at = now.toISOString();
  const email = report.email.trim().toLowerCase();
  const seconds = bounded(report.seconds, MAX_REPORT_SECONDS);
  const edits = bounded(report.edits, 100);
  const since = new Date(now.getTime() - VISIT_GAP_MINUTES * 60_000).toISOString();
  const open = await db
    .prepare('SELECT id, last_seen_at FROM admin_visits WHERE email = ? AND device = ? AND last_seen_at >= ? ORDER BY last_seen_at DESC LIMIT 1')
    .bind(email, report.device, since)
    .first<{ id: number; last_seen_at: string }>();
  if (open) {
    // Dvě okna vedle sebe hlásí tentýž čas: přičte se nejvýš to, co od posledního hlášení uplynulo.
    const elapsed = Math.max(0, Math.round((now.getTime() - Date.parse(open.last_seen_at)) / 1000));
    await db
      .prepare('UPDATE admin_visits SET last_seen_at = ?, active_seconds = active_seconds + ?, edits = edits + ? WHERE id = ?')
      .bind(at, Math.min(seconds, elapsed), edits, open.id)
      .run();
    return;
  }
  const startedAt = new Date(now.getTime() - seconds * 1000).toISOString();
  await db
    .prepare(
      // Dvě okna otevřená najednou nesmí založit dvě návštěvy.
      `INSERT INTO admin_visits (email, device, started_at, last_seen_at, active_seconds, edits)
       SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM admin_visits WHERE email = ? AND device = ? AND last_seen_at >= ?)`,
    )
    .bind(email, report.device, startedAt, at, seconds, edits, email, report.device, since)
    .run();
  const expired = new Date(now);
  expired.setUTCMonth(expired.getUTCMonth() - KEEP_MONTHS);
  await db.prepare('DELETE FROM admin_visits WHERE last_seen_at < ?').bind(expired.toISOString()).run();
}

/** Přehled za posledních 30 dní; správce bez návštěvy v něm zůstane s nulami. */
export async function loadActivity(
  db: ActivityDb,
  admins: string[],
  now = new Date(),
): Promise<{ summary: AdminSummary[]; visits: AdminVisit[] }> {
  const since = new Date(now.getTime() - SUMMARY_DAYS * 86_400_000).toISOString();
  const [sums, visits] = await Promise.all([
    db
      .prepare(
        `SELECT email, max(last_seen_at) AS last_seen_at, sum(started_at >= ?) AS visits,
                sum(CASE WHEN started_at >= ? THEN active_seconds ELSE 0 END) AS active_seconds,
                sum(CASE WHEN started_at >= ? THEN edits ELSE 0 END) AS edits
           FROM admin_visits GROUP BY email`,
      )
      .bind(since, since, since)
      .all<AdminSummary>(),
    db.prepare('SELECT * FROM admin_visits WHERE started_at >= ? ORDER BY started_at DESC, id DESC LIMIT 500').bind(since).all<AdminVisit>(),
  ]);
  const byEmail = new Map(sums.results.map((row) => [row.email, row]));
  for (const email of admins) if (!byEmail.has(email)) byEmail.set(email, { email, last_seen_at: null, visits: 0, active_seconds: 0, edits: 0 });
  return {
    summary: [...byEmail.values()].sort((a, b) => (b.last_seen_at ?? '').localeCompare(a.last_seen_at ?? '') || a.email.localeCompare(b.email)),
    visits: visits.results,
  };
}

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0 min';
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'do 1 min';
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}
