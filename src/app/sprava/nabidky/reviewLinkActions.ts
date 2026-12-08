'use server';

import { revalidatePath } from 'next/cache';
import { safeAuth, isAllowed } from '@/auth';
import { getDB } from '@/lib/db';
import { ensureReviewToken } from '@/lib/quotes/reviewLink';
import type { ActionState } from '../ActionForm';

export async function createReviewLinkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) return { ok: false, message: 'Nemáte oprávnění.' };
  const db = getDB();
  if (!db) return { ok: false, message: 'Databáze není dostupná.' };
  const id = Number(formData.get('job_id'));
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, message: 'Neplatné id zakázky.' };
  try {
    await ensureReviewToken(db, id);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Odkaz na hodnocení připraven.' };
  } catch {
    return { ok: false, message: 'Odkaz na hodnocení se nepodařilo připravit.' };
  }
}
