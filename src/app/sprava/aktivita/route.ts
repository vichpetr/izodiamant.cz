import { isAllowed, safeAuth } from '@/auth';
import { deviceOf, recordActivity } from '@/lib/adminActivity';
import { getDB } from '@/lib/db';

/** Hlášení z ActivityTracker. Měření je vedlejší: chyba (např. chybějící tabulka) správu neruší. */
export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return new Response(null, { status: 403 });
  const email = (await safeAuth())?.user?.email;
  if (!email || !isAllowed(email)) return new Response(null, { status: 401 });
  const db = getDB();
  if (!db) return new Response(null, { status: 204 });
  try {
    const body = (await request.json()) as { seconds?: unknown; edits?: unknown } | null;
    await recordActivity(db, { email, device: deviceOf(request.headers.get('user-agent')), seconds: body?.seconds, edits: body?.edits });
  } catch (error) {
    console.warn('Aktivita správce se neuložila:', error instanceof Error ? error.message : error);
  }
  return new Response(null, { status: 204 });
}
