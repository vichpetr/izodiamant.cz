'use server';

// Akce přehledu Zákazníci: úprava kontaktu, ruční odhlášení z rozesílek a rozesílka
// (uložení + odeslání po jednom příjemci). Každá nejdřív ověří admina.

import { revalidatePath } from 'next/cache';
import { getDB, updateCustomer } from '@/lib/db';
import { callQuotesWorker, isQuotesWorkerAvailable } from '@/lib/quotesWorker';
import { MAX_ATTACHMENT_BYTES, MAX_RECIPIENTS, createCampaign, sendCampaignRecipient, type CampaignMail } from '@/lib/quotes/campaign';
import { clearOptOut, optOut } from '@/lib/quotes/optout';
import { normalizeSalutation } from '@/lib/quotes/reviews';
import { isValidEmail, isValidPhone } from '@/lib/validators';
import type { ActionState } from '../ActionForm';
import { siteOrigin } from '../siteOrigin';
import { requireAdmin } from '../zakazky/auth';

function fail(err: unknown): ActionState {
  return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
}

const text = (formData: FormData, key: string, max: number) => String(formData.get(key) ?? '').trim().slice(0, max) || null;

export async function updateCustomerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const id = Number(formData.get('id'));
    if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, message: 'Neplatné id.' };
    const name = text(formData, 'name', 120);
    const email = text(formData, 'email', 254);
    const phone = text(formData, 'phone', 40);
    const rawSalutation = text(formData, 'salutation', 80);
    if (!name) return { ok: false, message: 'Jméno je povinné.' };
    if (email && !isValidEmail(email)) return { ok: false, message: 'E-mail nemá platný formát.' };
    if (phone && !isValidPhone(phone)) return { ok: false, message: 'Telefon musí mít 9 číslic, volitelně s předvolbou (např. +420).' };
    const salutation = rawSalutation ? normalizeSalutation(rawSalutation) : null;
    if (rawSalutation && !salutation) return { ok: false, message: 'Oslovení musí začínat „Dobrý den“, např. „Dobrý den, pane Nováku,“.' };
    await updateCustomer(id, {
      name,
      email,
      phone,
      salutation,
      project: text(formData, 'project', 4000),
      jobSize: text(formData, 'job_size', 120),
    });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Údaje zákazníka uloženy.' };
  } catch (err) {
    return fail(err);
  }
}

/** Ruční odhlášení / zrušení odhlášení z rozesílek (např. když klient odpoví „nepřeji si“). */
export async function setOptOutAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const email = String(formData.get('email') ?? '').trim();
    if (!isValidEmail(email)) return { ok: false, message: 'Kontakt nemá platný e-mail.' };
    const on = formData.get('on') === '1';
    if (on) await optOut(db, email, 'rucne');
    else await clearOptOut(db, email, 'rucne');
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: on ? 'Kontakt je odhlášený z rozesílek.' : 'Odhlášení zrušeno, kontakt zase dostane rozesílky.' };
  } catch (err) {
    return fail(err);
  }
}

export interface CampaignDraft {
  name: string;
  subject: string;
  body: string;
  attachment: { name: string; base64: string } | null;
  recipients: { customerId: number | null; email: string; name: string; salutation: string | null }[];
}

export type CreateCampaignResult = { ok: true; id: number; recipients: string[] } | { ok: false; message: string };

export async function createCampaignAction(draft: CampaignDraft): Promise<CreateCampaignResult> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    if (!isQuotesWorkerAvailable()) return { ok: false, message: 'Odesílání pošty není připojené (služba QUOTES).' };
    if (!process.env.AUTH_SECRET) return { ok: false, message: 'Chybí AUTH_SECRET pro odkaz na odhlášení.' };
    const subject = draft.subject.replace(/[\r\n]+/g, ' ').trim();
    const body = draft.body.trim();
    if (!subject || subject.length > 200) return { ok: false, message: 'Vyplňte předmět (nejvýš 200 znaků).' };
    if (!body || body.length > 10_000) return { ok: false, message: 'Vyplňte text e-mailu (nejvýš 10 000 znaků).' };
    const recipients = draft.recipients.filter((r) => isValidEmail(r.email.trim()));
    if (!recipients.length) return { ok: false, message: 'Vyberte aspoň jednoho příjemce s e-mailem.' };
    if (recipients.length > MAX_RECIPIENTS) return { ok: false, message: `Najednou jde poslat nejvýš ${MAX_RECIPIENTS} e-mailů.` };
    let attachmentName: string | null = null;
    let attachmentB64: string | null = null;
    if (draft.attachment) {
      const name = draft.attachment.name.replace(/[\\/:*?"<>|\r\n]/g, '').trim().slice(0, 120);
      const b64 = draft.attachment.base64;
      if (!/\.pdf$/i.test(name) || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return { ok: false, message: 'Příloha musí být PDF.' };
      if ((b64.length * 3) / 4 > MAX_ATTACHMENT_BYTES) return { ok: false, message: 'Příloha je větší než 3 MB.' };
      if (!atob(b64.slice(0, 8)).startsWith('%PDF-')) return { ok: false, message: 'Příloha není platné PDF.' };
      attachmentName = name;
      attachmentB64 = b64;
    }
    const id = await createCampaign(db, {
      name: draft.name.trim().slice(0, 120) || subject,
      subject,
      body,
      attachmentName,
      attachmentB64,
      recipients: recipients.map((r) => ({ customerId: r.customerId, email: r.email, name: r.name, salutation: r.salutation })),
      createdBy: admin,
    });
    const { results } = await db
      .prepare('SELECT email_norm FROM mail_campaign_recipients WHERE campaign_id = ? ORDER BY rowid')
      .bind(id)
      .all<{ email_norm: string }>();
    return { ok: true, id, recipients: results.map((r) => r.email_norm) };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Rozesílku se nepodařilo uložit.' };
  }
}

async function workerMailer(mail: CampaignMail): Promise<{ messageId: string }> {
  return callQuotesWorker<{ messageId: string }>('/mail/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      attachments: mail.attachment ? [mail.attachment] : undefined,
      listUnsubscribe: mail.listUnsubscribe,
      audit: mail.audit,
    }),
  });
}

export async function sendCampaignRecipientAction(campaignId: number, emailNorm: string): Promise<{ status: string; error?: string }> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { status: 'chyba', error: 'Databáze není dostupná.' };
    if (!Number.isSafeInteger(campaignId) || campaignId <= 0) return { status: 'chyba', error: 'Neplatná rozesílka.' };
    const result = await sendCampaignRecipient(db, campaignId, emailNorm, workerMailer, {
      secret: process.env.AUTH_SECRET,
      origin: await siteOrigin(),
      actor: admin,
    });
    return result;
  } catch (err) {
    return { status: 'chyba', error: err instanceof Error ? err.message : 'Odeslání selhalo.' };
  }
}
