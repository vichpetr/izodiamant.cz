// Odhlášení z obchodních sdělení: rozesílky (PF, přání), připomínky nabídek i poděkování
// s prosbou o hodnocení. Vyžádané nabídky a odpovědi psané ručně jdou dál. Kdo se znovu ozve s poptávkou (web, e-mail),
// ze seznamu vypadne. Sdílí web i quotes-worker – relativní importy, žádné `@/` aliasy.

import { normalizeEmail } from './contact';

export interface OptOutDb {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
  };
}

export type OptOutSource = 'odkaz' | 'hlavicka' | 'rucne';
export type OptOutClearReason = 'poptavka-web' | 'poptavka-email' | 'rucne';

const encoder = new TextEncoder();

function toB64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const bin = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function signature(secret: string, email: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`optout:${email}`)));
  return mac.slice(0, 16);
}

/** Token do odkazu „Odhlásit“: e-mail + podpis, nic se kvůli němu neukládá. Bez tajemství null. */
export async function optOutToken(email: string | null | undefined, secret: string | null | undefined): Promise<string | null> {
  const norm = normalizeEmail(email);
  if (!norm || !secret) return null;
  return `${toB64url(encoder.encode(norm))}.${toB64url(await signature(secret, norm))}`;
}

/** E-mail z platného tokenu, jinak null. */
export async function verifyOptOutToken(token: string, secret: string | null | undefined): Promise<string | null> {
  if (!secret || token.length > 400) return null;
  const [emailPart, sigPart, extra] = token.split('.');
  if (!emailPart || !sigPart || extra !== undefined) return null;
  const emailBytes = fromB64url(emailPart);
  const sig = fromB64url(sigPart);
  if (!emailBytes || !sig || sig.length !== 16) return null;
  const email = normalizeEmail(new TextDecoder().decode(emailBytes));
  if (!email) return null;
  const expected = await signature(secret, email);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= expected[i] ^ sig[i];
  return diff === 0 ? email : null;
}

/** Stránka s tlačítkem (odkaz v těle e-mailu). */
export function optOutPageUrl(token: string, origin: string): string {
  return `${origin}/odhlasit/${token}`;
}

/** One-click odhlášení z hlavičky List-Unsubscribe (RFC 8058, POST bez potvrzení). */
export function optOutOneClickUrl(token: string, origin: string): string {
  return `${origin}/api/odhlasit/${token}`;
}

export async function optOut(db: OptOutDb, email: string, source: OptOutSource, at = new Date().toISOString()): Promise<boolean> {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  const customer = await db
    .prepare('SELECT id FROM customers WHERE lower(trim(email)) = ? AND merged_into_id IS NULL ORDER BY id DESC LIMIT 1')
    .bind(norm)
    .first<{ id: number }>();
  await db
    .prepare(
      `INSERT INTO email_optouts (email_norm, customer_id, source, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(email_norm) DO UPDATE SET
         source = CASE WHEN email_optouts.removed_at IS NULL THEN email_optouts.source ELSE excluded.source END,
         created_at = CASE WHEN email_optouts.removed_at IS NULL THEN email_optouts.created_at ELSE excluded.created_at END,
         customer_id = coalesce(excluded.customer_id, email_optouts.customer_id),
         removed_at = NULL, removed_reason = NULL`,
    )
    .bind(norm, customer?.id ?? null, source, at)
    .run();
  return true;
}

/** Znovu se ozval (nebo ruční zrušení): e-mail zase smí dostat rozesílku. */
export async function clearOptOut(db: OptOutDb, email: string | null | undefined, reason: OptOutClearReason, at = new Date().toISOString()): Promise<void> {
  const norm = normalizeEmail(email);
  if (!norm) return;
  await db
    .prepare('UPDATE email_optouts SET removed_at = ?, removed_reason = ? WHERE email_norm = ? AND removed_at IS NULL')
    .bind(at, reason, norm)
    .run();
}

export async function isOptedOut(db: OptOutDb, email: string | null | undefined): Promise<boolean> {
  const norm = normalizeEmail(email);
  if (!norm) return false;
  const row = await db.prepare('SELECT 1 AS x FROM email_optouts WHERE email_norm = ? AND removed_at IS NULL').bind(norm).first();
  return row !== null;
}
