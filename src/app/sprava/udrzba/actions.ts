'use server';

// Jednorázový přenos historie do modelu zakázky (crm/backfill-zakazek). Jde pustit
// opakovaně; jeden běh udělá nejvýš QUERY_BUDGET dotazů a UI ho volá, dokud není hotovo.

import { revalidatePath } from 'next/cache';
import { safeAuth, isAllowed } from '@/auth';
import { getDB } from '@/lib/db';
import { runBackfill, type BackfillCounts, type BackfillDb } from '@/lib/quotes/backfill';

export type BackfillResult = { ok: true; counts: BackfillCounts } | { ok: false; message: string };

export async function runBackfillAction(): Promise<BackfillResult> {
  const session = await safeAuth();
  const email = session?.user?.email;
  if (!email || !isAllowed(email)) return { ok: false, message: 'Nemáte oprávnění.' };
  const db = getDB();
  if (!db) return { ok: false, message: 'Databáze není dostupná.' };
  try {
    const counts = await runBackfill(db as unknown as BackfillDb, email);
    revalidatePath('/sprava/udrzba');
    return { ok: true, counts };
  } catch (err) {
    console.error('backfill zakázek:', err);
    return { ok: false, message: err instanceof Error ? err.message : 'Přenos selhal.' };
  }
}
