'use server';

// Server actions pro admin sekci /sprava. Každá NEJDŘÍV ověří přihlášení a to,
// že e-mail je v allowlistu (auth() + isAllowed) – to je skutečná bezpečnostní
// hranice, ne middleware. Teprve pak sáhne na D1 / e-mail.
//
// Akce vracejí { ok, message } (pro useActionState + toast v UI). Chyby se
// nevyhazují, ale vracejí jako { ok:false, message }.

import { revalidatePath } from 'next/cache';
import { safeAuth, isAllowed } from '@/auth';
import { addCustomer, deleteCustomer, getDB, updateRealizedAt } from '@/lib/db';
import { markCustomersDistinct, mergeCustomers, type MergeDb } from '@/lib/quotes/merge';
import { confirmRealization, realizationJobFor } from '@/lib/quotes/reviews';
import type { JobsDb } from '@/lib/quotes/jobs';
import { UI_FLAGS, setUiFlag, type UiFlagDef } from '@/lib/uiFlags';
import { isValidEmail, isValidPhone, isValidDate } from '@/lib/validators';
import type { ActionState } from './ActionForm';

async function requireAdmin(): Promise<string> {
  const session = await safeAuth();
  const email = session?.user?.email;
  if (!email || !isAllowed(email)) throw new Error('Nemáte oprávnění.');
  return email;
}

function fail(err: unknown): ActionState {
  return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
}

export async function addCustomerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const name = String(formData.get('name') || '').trim();
    const email = String(formData.get('email') || '').trim();
    const phone = String(formData.get('phone') || '').trim();
    const realized = String(formData.get('realized_at') || '').trim();

    // Povinná pole
    if (!name) return { ok: false, message: 'Jméno a příjmení je povinné.' };
    if (!email) return { ok: false, message: 'E-mail je povinný.' };
    if (!phone) return { ok: false, message: 'Telefon je povinný.' };
    // Formáty
    if (!isValidEmail(email)) return { ok: false, message: 'E-mail nemá platný formát.' };
    if (!isValidPhone(phone)) return { ok: false, message: 'Telefon musí mít 9 číslic, volitelně s předvolbou (např. +420).' };
    if (realized && !isValidDate(realized)) return { ok: false, message: 'Datum realizace nemá platný formát.' };

    const { id, existing } = await addCustomer({
      name,
      email,
      phone,
      project: String(formData.get('project') || '').trim() || null,
      jobSize: String(formData.get('job_size') || '').trim() || null,
      realized_at: realized || null,
      createdBy: admin,
    });
    const db = getDB();
    if (realized && db) {
      const jdb = db as unknown as JobsDb;
      await confirmRealization(jdb, await realizationJobFor(jdb, id, admin), realized, admin);
    }
    revalidatePath('/sprava', 'layout');
    if (existing) {
      const by = existing.matchedBy === 'email' ? 'stejný e-mail' : 'stejný telefon';
      return { ok: true, message: `„${existing.name}" už v evidenci je (${by}), doplnil jsem chybějící údaje.` };
    }
    return { ok: true, message: `Zákazník „${name}" uložen.` };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteCustomerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const id = Number(formData.get('id'));
    if (!Number.isFinite(id)) return { ok: false, message: 'Neplatné id.' };
    await deleteCustomer(id);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Záznam smazán.' };
  } catch (err) {
    return fail(err);
  }
}

/** Doplnění/změna data realizace u existujícího zákazníka (lze i dodatečně). */
export async function updateRealizedAtAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const id = Number(formData.get('id'));
    if (!Number.isFinite(id)) return { ok: false, message: 'Neplatné id.' };
    const realized = String(formData.get('realized_at') || '').trim();
    if (realized && !isValidDate(realized)) return { ok: false, message: 'Datum realizace nemá platný formát.' };
    const db = getDB();
    if (realized && db) {
      // Realizace patří zakázce: ta se označí jako hotová a poděkování nabídne panel Dnes udělat.
      const jdb = db as unknown as JobsDb;
      await confirmRealization(jdb, await realizationJobFor(jdb, id, admin), realized, admin);
    } else {
      await updateRealizedAt(id, realized || null);
    }
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: realized ? 'Realizace uložena, poděkování najdete v panelu Dnes udělat.' : 'Datum realizace smazáno.' };
  } catch (err) {
    return fail(err);
  }
}

export async function mergeCustomersAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const keepId = Number(formData.get('keep_id'));
    const dupId = Number(formData.get('dup_id'));
    if (!Number.isInteger(keepId) || !Number.isInteger(dupId)) return { ok: false, message: 'Chybí kontakty ke sloučení.' };
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const { keepName, dupName } = await mergeCustomers(db as unknown as MergeDb, keepId, dupId, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: `„${dupName}" sloučen do „${keepName}".` };
  } catch (err) {
    return fail(err);
  }
}

export async function markCustomersDistinctAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const ids = formData.getAll('customer_id').map(Number);
    if (ids.length > 500) throw new Error('Příliš mnoho kontaktů.');
    const db = getDB();
    if (!db) throw new Error('Databáze není dostupná.');
    await markCustomersDistinct(db, ids, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Kontakty označeny jako samostatné.' };
  } catch (err) {
    return fail(err);
  }
}

export async function setUiFlagAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const flag = String(formData.get('flag') ?? '');
    const on = formData.get('on') === '1';
    await setUiFlag(db, admin, flag, on, new Date().toISOString());
    revalidatePath('/sprava', 'layout');
    const label = (UI_FLAGS as Record<string, UiFlagDef>)[flag]?.label ?? 'Přepínač';
    return { ok: true, message: `${label}: ${on ? 'zapnuto' : 'vypnuto'}.` };
  } catch (err) {
    return fail(err);
  }
}
