'use server';

import { getDB } from '@/lib/db';
import { optOut, verifyOptOutToken } from '@/lib/quotes/optout';

export type OptOutState = { done: boolean; error: string | null };

/** Odhlášení tlačítkem na stránce (bez přihlášení – oprávnění dává podepsaný token). */
export async function optOutAction(_prev: OptOutState, formData: FormData): Promise<OptOutState> {
  const email = await verifyOptOutToken(String(formData.get('token') ?? ''), process.env.AUTH_SECRET);
  const db = getDB();
  if (!email || !db) return { done: false, error: 'Odkaz je neplatný. Napište nám prosím na info@izodiamant.cz a odhlásíme vás ručně.' };
  await optOut(db, email, 'odkaz');
  return { done: true, error: null };
}
