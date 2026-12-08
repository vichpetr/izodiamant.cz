'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getDB } from '@/lib/db';
import { sendWebMail } from '@/lib/mailer';
import { sendJobReply } from '@/lib/quotes/conversation';
import { callQuotesWorker } from '@/lib/quotesWorker';
import type { ActionState } from '../ActionForm';
import { acceptJobAction, changeStageAction, realizeJobAction, setNextStepAction } from '../nabidky/actions';
import type { Action } from '../nabidky/useToastAction';
import { requireAdmin } from './auth';

function jobId(formData: FormData): number {
  const value = Number(formData.get('job_id'));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Neplatná zakázka.');
  return value;
}

function refresh(id: number) {
  revalidatePath(`/sprava/zakazky/${id}`);
  revalidatePath('/sprava', 'layout');
}

async function updateJob(action: Action, prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const id = jobId(formData);
    const result = await action(prev, formData);
    if (result?.ok) refresh(id);
    return result;
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
  }
}

export async function changeStage(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return updateJob(changeStageAction, _prev, formData);
}

export async function acceptJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return updateJob(acceptJobAction, _prev, formData);
}

export async function realizeJob(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return updateJob(realizeJobAction, _prev, formData);
}

export async function saveNextStep(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return updateJob(setNextStepAction, _prev, formData);
}

export async function createQuoteFromConversation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let quoteId: number;
  try {
    const admin = await requireAdmin();
    const id = jobId(formData);
    const result = await callQuotesWorker<{ quoteId: number }>(`/jobs/${id}/quote`, { method: 'POST', admin });
    quoteId = result.quoteId;
    refresh(id);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? `Nabídku se nepodařilo vytvořit: ${err.message}` : 'Nabídku se nepodařilo vytvořit.' };
  }
  redirect(`/sprava/nabidky?id=${quoteId}&krok=1`);
}

export async function replyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let sent = false;
  try {
    const actor = await requireAdmin();
    const id = jobId(formData);
    const incomingId = Number(formData.get('incoming_id'));
    const body = formData.get('body');
    if (!Number.isSafeInteger(incomingId) || incomingId <= 0 || typeof body !== 'string') throw new Error('Neplatná odpověď.');
    const db = getDB();
    if (!db) throw new Error('Databáze není dostupná.');
    await sendJobReply(db, { jobId: id, incomingId, body, actor }, async (mail) => {
      const result = await sendWebMail(mail);
      sent = true;
      return result;
    });
    refresh(id);
    return { ok: true, message: 'Odpověď odeslána a uložena do konverzace.' };
  } catch (err) {
    return { ok: false, message: sent ? 'E-mail byl odeslán, ale historii se nepodařilo aktualizovat. Neodesílejte jej znovu; zkontrolujte složku Odeslané.' : err instanceof Error ? err.message : 'Odpověď se nepodařilo odeslat.' };
  }
}
