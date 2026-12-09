'use server';

// Server actions sekce Cenové nabídky. Stejně jako ../actions.ts: každá akce
// NEJDŘÍV ověří admina (Google login + ADMIN_EMAILS). Teprve pak sahá na D1
// nebo volá quotes-worker (PDF, AI, schránka).

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { addCustomer, getDB } from '@/lib/db';
import {
  createQuote,
  deleteQuote,
  savePricing,
  saveQuote,
  setEmailVersion,
  setFileIncluded,
  setFileRelevance,
  setQuoteStatus,
  type QuoteFormFields,
} from '@/lib/quotesDb';
import { aiFieldScores, callQuotesWorker, sendAiFeedback } from '@/lib/quotesWorker';
import {
  RELEVANCE_ORDER,
  RELEVANT,
  effectiveRelevance,
  isTechnology,
  MATERIALS,
  QUOTE_STATUSES,
  type QuoteItem,
  type QuoteStatus,
  type Relevance,
} from '@/lib/quotes/model';
import { computeTotals, cutArea, variantsError } from '@/lib/quotes/calc';
import { findContact } from '@/lib/quotes/contact';
import { contactMode, quoteContactValues } from '@/lib/quotes/contactSuggest';
import { markCustomersDistinct } from '@/lib/quotes/merge';
import { FOLLOW_UP_LABELS, markLost, setNextStep, snoozeJob, SNOOZE_DAYS, type FollowUpKind } from '@/lib/quotes/followup';
import { assignInboxMessage } from '@/lib/quotes/matching';
import { isMissingMailAttachments, pendingMailFiles } from '@/lib/quotes/replies';
import { STAGES_WITH_OWN_ACTION, STAGE_LABELS, isStage, transitionStage } from '@/lib/quotes/pipeline';
import { confirmReviewMatch, rejectReviewMatch, type ReviewDecision } from '@/lib/quotes/reviewMatch';
import { REVIEWS_AUTO_KEY, acceptJob, confirmRealization, sendReviewRequest, setReviewStatus, type ReviewStatus } from '@/lib/quotes/reviews';
import { isMailerAvailable, sendWebMail } from '@/lib/mailer';
import { reviewUrls } from '@/lib/thankYouEmail';
import { isRegion, parsePricing, parseTransportCalc } from '@/lib/quotes/pricing';
import { isValidEmail } from '@/lib/validators';
import type { ActionState } from '../ActionForm';
import { siteOrigin } from '../siteOrigin';

const PATH = '/sprava/nabidky';

async function requireAdmin(): Promise<string> {
  const session = await safeAuth();
  const email = session?.user?.email;
  if (!email || !isAllowed(email)) throw new Error('Nemáte oprávnění.');
  return email;
}

function fail(err: unknown): ActionState {
  return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
}

function text(formData: FormData, key: string, max = 300): string | null {
  const v = String(formData.get(key) ?? '').trim();
  return v ? v.slice(0, max) : null;
}

/** Číslo z formuláře – bere i desetinnou čárku („4,5“). */
function number(formData: FormData, key: string, min: number, max: number, label: string): number | null {
  const raw = String(formData.get(key) ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label}: zadejte číslo mezi ${min} a ${max}.`);
  return n;
}

function quoteId(formData: FormData): number {
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id <= 0) throw new Error('Neplatné id nabídky.');
  return id;
}

// ─── Založení ────────────────────────────────────────────────────────────────

export async function createQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let id: number;
  try {
    const admin = await requireAdmin();
    const rawCustomerId = text(formData, 'customer_id');
    const customerId = rawCustomerId ? Number(rawCustomerId) : null;
    if (customerId !== null && (!Number.isSafeInteger(customerId) || customerId <= 0)) throw new Error('Neplatné id kontaktu.');
    const mode = text(formData, 'contact_mode') ?? 'link';
    if (!['link', 'separate'].includes(mode) || (mode === 'separate' && !customerId)) throw new Error('Neplatná volba kontaktu.');
    const db = getDB();
    const customer = customerId && db
      ? await db.prepare('SELECT id, name, email, phone FROM customers WHERE id = ? AND merged_into_id IS NULL').bind(customerId).first<{ id: number; name: string; email: string | null; phone: string | null }>()
      : null;
    if (customerId && !customer) throw new Error('Zákazník nenalezen.');
    const { name, email, phone } = quoteContactValues({
      name: text(formData, 'client_name', 120) ?? '',
      email: text(formData, 'client_email', 120) ?? '',
      phone: text(formData, 'client_phone', 40) ?? '',
    }, customer);
    if (!name) throw new Error('Vyplňte jméno klienta nebo vyberte zákazníka.');
    if (email && !isValidEmail(email)) throw new Error('E-mail nemá platný formát.');
    let linkedCustomer = customerId;
    if (customer && mode === 'separate') {
      if (contactMode({ name, email, phone }, customer) !== 'separate') throw new Error('Samostatný kontakt musí mít jiné jméno.');
      // Bez schématu pro výjimky nezakládáme kontakt, který by se znovu navrhoval ke sloučení.
      await db!.prepare('SELECT a_id FROM customer_distinct_pairs LIMIT 1').all();
      linkedCustomer = (await addCustomer({ name, email, phone, project: 'Cenová nabídka', createdBy: admin, separate: true })).id;
      await markCustomersDistinct(db!, [customer.id, linkedCustomer], admin);
    } else if (!customer && formData.get('add_to_crm') === 'on') {
      linkedCustomer = (await addCustomer({ name, email, phone, project: 'Cenová nabídka', createdBy: admin })).id;
    }

    if (!linkedCustomer && (email || phone)) {
      linkedCustomer = db ? ((await findContact(db, { email, phone }))?.id ?? null) : null;
    }

    id = await createQuote({ customerId: linkedCustomer, clientName: name, clientEmail: email || null, clientPhone: phone || null, createdBy: admin });
    // Nabídka mohla převzít přílohy, které u zakázky čekaly; nezařazené ukáže krok 1 s tlačítkem „Přečíst“.
    if (db) {
      const queued = await queueMailFiles(db, id, null, admin).catch((err) => ({ files: [], failed: [err instanceof Error ? err.message : String(err)] }));
      if (queued.failed.length) console.warn('Přílohy nové nabídky se nepodařilo zařadit ke čtení:', queued.failed[0]);
    }
    revalidatePath('/sprava', 'layout');
  } catch (err) {
    return fail(err);
  }
  // redirect() vyhazuje řídicí výjimku – musí být mimo try/catch.
  redirect(`${PATH}?id=${id}`);
}

// ─── Uložení formuláře (+ volitelně vygenerování PDF) ────────────────────────

function parseItems(formData: FormData): QuoteItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get('items') ?? '[]'));
  } catch {
    throw new Error('Položky nabídky se nepodařilo přečíst.');
  }
  if (!Array.isArray(raw)) throw new Error('Položky nabídky se nepodařilo přečíst.');
  if (raw.length > 10) throw new Error('Nabídka může mít nejvýš 10 položek.');
  return raw.map((r: Record<string, unknown>, position) => {
    if (!isTechnology(r.technology)) throw new Error(`Položka ${position + 1}: vyberte technologii.`);
    const optional = (v: unknown, min: number, max: number, label: string): number | null => {
      if (v === null || v === undefined || v === '' || v === 0) return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) throw new Error(`Položka ${position + 1}: ${label}`);
      return Math.round(n * 100) / 100;
    };
    const length = optional(r.length_m, 0.1, 5000, 'délka musí být 0,1–5000 m.');
    const thickness = optional(r.thickness_cm, 1, 300, 'tloušťka musí být 1–300 cm.');
    const price = Number(r.price_per_m2);
    if (!Number.isFinite(price) || price < 0 || price > 100_000) throw new Error(`Položka ${position + 1}: cena za m² musí být 0–100 000 Kč.`);
    // Řezná plocha = délka × tloušťka; ručně zadaná m² jen když rozměry chybí.
    const area = cutArea(length, thickness) ?? Number(r.area_m2);
    if (!Number.isFinite(area) || area < 0 || area > 5000) throw new Error(`Položka ${position + 1}: řezná plocha musí být 0–5000 m².`);
    return { position, technology: r.technology, length_m: length, thickness_cm: thickness, area_m2: Math.round(area * 100) / 100, price_per_m2: Math.round(price) };
  });
}

export async function saveQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const id = quoteId(formData);
    const clientName = text(formData, 'client_name', 120);
    if (!clientName) return { ok: false, message: 'Jméno klienta je povinné.' };
    const clientEmail = text(formData, 'client_email', 120);
    if (clientEmail && !isValidEmail(clientEmail)) return { ok: false, message: 'E-mail klienta nemá platný formát.' };
    const material = text(formData, 'material', 20);
    if (material && !MATERIALS.some((m) => m.id === material)) return { ok: false, message: 'Neznámý materiál zdiva.' };
    const conditions = String(formData.get('conditions') ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 12);

    const fields: QuoteFormFields = {
      client_name: clientName,
      client_email: clientEmail,
      client_phone: text(formData, 'client_phone', 40),
      site_name: text(formData, 'site_name', 200),
      site_address: text(formData, 'site_address', 200),
      city: text(formData, 'city', 80),
      material,
      thickness_cm: number(formData, 'thickness_cm', 1, 300, 'Tloušťka zdiva'),
      length_m: number(formData, 'length_m', 0.1, 5000, 'Délka řezu'),
      mode: formData.get('mode') === 'varianty' ? 'varianty' : 'kombinace',
      transport_price: Math.round(number(formData, 'transport_price', 0, 1_000_000, 'Doprava') ?? 0),
      region: isRegion(formData.get('region')) ? String(formData.get('region')) : null,
      distance_km: null,
      transport_calc: null,
      intro: text(formData, 'intro', 1500),
      conditions: JSON.stringify(conditions),
      note: text(formData, 'note', 2000),
    };
    const items = parseItems(formData);
    // Automatická doprava: sazby (snímek z ceníku) přijdou z formuláře, cenu spočítáme
    // tady – uložená transport_price je jen pro přehled nabídek.
    const calc = parseTransportCalc(String(formData.get('transport_calc') ?? ''));
    // U ruční dopravy je vzdálenost skrytá a nepoužívá se: neplatnou hodnotu (třeba částku
    // zapsanou do km) zahodíme, jinak by nabídka nešla uložit ani opravit.
    try {
      fields.distance_km = number(formData, 'distance_km', 0, 3000, 'Vzdálenost');
    } catch (err) {
      if (calc) throw err;
    }
    if (calc) {
      fields.transport_calc = JSON.stringify(calc);
      fields.transport_price = computeTotals(fields, items).transport;
    }
    const variants = variantsError(fields.mode, items);
    if (variants) return { ok: false, message: variants };
    let sources: Record<string, string> | null = null;
    try {
      const raw: unknown = JSON.parse(String(formData.get('field_sources') ?? 'null'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) sources = raw as Record<string, string>;
    } catch {
      /* bez štítků se nic nerozbije */
    }
    const { missing, aiFields } = await saveQuote(id, fields, items, sources);
    // Přepsané údaje od AI hlásíme hned; ponechané až při generování (tehdy je člověk potvrdil).
    const generating = formData.get('intent') === 'generate' && missing.length === 0;
    if (!generating) await sendAiFeedback(aiFieldScores(id, aiFields, false));

    if (formData.get('intent') === 'generate') {
      if (missing.length) {
        revalidatePath('/sprava', 'layout');
        return { ok: false, message: `Uloženo, ale přílohy zatím nejde vygenerovat – doplňte: ${missing.join(', ')}.` };
      }
      const res = await callQuotesWorker<{ number: string; version: number; unchanged: boolean; vykazCount?: number }>(`/quotes/${id}/generate`, {
        method: 'POST',
        admin,
      });
      await sendAiFeedback(aiFieldScores(id, aiFields, true));
      revalidatePath('/sprava', 'layout');
      const what = res.vykazCount ? `PDF + ${res.vykazCount === 1 ? 'vyplněný výkaz' : `${res.vykazCount} vyplněné výkazy`}` : 'PDF';
      return {
        ok: true,
        message: res.unchanged
          ? `Beze změny – platí přílohy verze ${res.version} (${what}).`
          : `Přílohy ${res.number} vygenerovány (verze ${res.version}): ${what}.`,
      };
    }
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: missing.length ? `Uloženo. Ještě chybí: ${missing.join(', ')}.` : 'Nabídka uložena.' };
  } catch (err) {
    revalidatePath('/sprava', 'layout');
    return fail(err);
  }
}

export async function saveEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const id = quoteId(formData);
    await getDB()
      ?.prepare('UPDATE quotes SET email_subject = ?, email_body = ?, updated_at = ? WHERE id = ?')
      .bind(text(formData, 'email_subject', 200), text(formData, 'email_body', 5000), new Date().toISOString(), id)
      .run();
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Text e-mailu uložen.' };
  } catch (err) {
    return fail(err);
  }
}

// ─── Volání workeru ──────────────────────────────────────────────────────────

export async function uploadPlansAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const id = quoteId(formData);
    const files = formData.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);
    if (files.length === 0) return { ok: false, message: 'Vyberte soubor (plánek JPG/PNG/PDF nebo výkaz XLSX).' };
    const body = new FormData();
    files.forEach((f) => body.append('files', f, f.name));
    body.append('hint', text(formData, 'hint', 500) ?? '');
    await callQuotesWorker(`/quotes/${id}/plans`, { method: 'POST', body, admin });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Nahráno – AI soubor na pozadí ohodnotí a relevantní přečte, výsledek se objeví sám.' };
  } catch (err) {
    revalidatePath('/sprava', 'layout');
    return fail(err);
  }
}

/** Příloha do testovací sady v Langfuse – očekávané hodnoty = aktuální údaje nabídky. */
export async function addToDatasetAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const fileId = Number(formData.get('file_id'));
    await callQuotesWorker('/eval/dataset-item', {
      method: 'POST',
      admin,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileId }),
    });
    return { ok: true, message: 'Přidáno do testovací sady – očekávané hodnoty jsou údaje z kroku 2.' };
  } catch (err) {
    return fail(err);
  }
}

export async function reanalyzeFileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const fileId = Number(formData.get('file_id'));
    await callQuotesWorker(`/files/${fileId}/analyze`, {
      method: 'POST',
      admin,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hint: text(formData, 'hint', 500), force: true }),
    });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Zařazeno ke čtení – výsledek se objeví sám.' };
  } catch (err) {
    return fail(err);
  }
}

/** Ruční relevance přílohy. Označení za relevantní rovnou spustí čtení, pokud ještě neproběhlo. */
export async function setRelevanceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const fileId = Number(formData.get('file_id'));
    const raw = String(formData.get('relevance') ?? '');
    const relevance = RELEVANCE_ORDER.includes(raw as Relevance) ? (raw as Relevance) : null;
    const file = await setFileRelevance(fileId, relevance);
    if (!file) return { ok: false, message: 'Soubor nenalezen.' };
    if (file.relevance) {
      // Přehlasování relevance = AI se spletla (0); návrat k hodnocení AI = souhlas (1).
      const agrees = !relevance || relevance === file.relevance;
      await sendAiFeedback([
        {
          id: `soubor-${file.id}-relevance`,
          name: 'ai_relevance_prilohy',
          value: agrees ? 1 : 0,
          quoteId: file.quote_id,
          comment: `AI: ${file.relevance}${relevance ? `, člověk: ${relevance}` : ''} (${file.filename})`,
          metadata: { ai: file.relevance, human: relevance, docKind: file.doc_kind },
        },
      ]);
    }
    const effective = effectiveRelevance(file);
    let message = relevance ? 'Relevance změněna.' : 'Vráceno na hodnocení AI.';
    if (!file.analysis && effective && RELEVANT.includes(effective)) {
      await callQuotesWorker(`/files/${fileId}/analyze`, {
        method: 'POST',
        admin,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      message = 'Označeno jako relevantní – AI soubor čte.';
    }
    revalidatePath('/sprava', 'layout');
    return { ok: true, message };
  } catch (err) {
    return fail(err);
  }
}

export async function setIncludeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const include = formData.get('include') === '1';
    await setFileIncluded(Number(formData.get('file_id')), include);
    revalidatePath('/sprava', 'layout');
    return {
      ok: true,
      message: include ? 'Vyplněný výkaz se přiloží k e-mailu.' : 'Vyplněný výkaz se k e-mailu nepřiloží (vygeneruje se ale dál spolu s PDF).',
    };
  } catch (err) {
    return fail(err);
  }
}

export async function setEmailVersionAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const raw = Number(formData.get('version'));
    const version = Number.isInteger(raw) && raw > 0 ? raw : null;
    await setEmailVersion(quoteId(formData), version);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: version ? `K e-mailu se přiloží verze ${version}.` : 'K e-mailu se přiloží vždy poslední verze.' };
  } catch (err) {
    return fail(err);
  }
}

export async function regenerateEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    await callQuotesWorker(`/quotes/${quoteId(formData)}/email-text`, { method: 'POST', admin });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Navržen nový text e-mailu.' };
  } catch (err) {
    return fail(err);
  }
}

/** Návrh přeformulovaného úvodního odstavce – jen vrací text, do nabídky ho uloží až editor. */
export async function rewriteIntroAction(id: number, draft: string): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  try {
    const admin = await requireAdmin();
    if (!Number.isInteger(id)) return { ok: false, message: 'Neplatná nabídka.' };
    const res = await callQuotesWorker<{ text: string }>(`/quotes/${id}/rewrite-intro`, {
      method: 'POST',
      admin,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: draft }),
    });
    return { ok: true, text: res.text };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
  }
}

export async function draftEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const res = await callQuotesWorker<{ folder: string; attachments?: string[] }>(`/quotes/${quoteId(formData)}/draft`, { method: 'POST', admin });
    revalidatePath('/sprava', 'layout');
    return {
      ok: true,
      message: `Koncept uložen do schránky (složka „${res.folder}“)${res.attachments?.length ? `, přílohy: ${res.attachments.join(', ')}` : ''}.`,
    };
  } catch (err) {
    revalidatePath('/sprava', 'layout');
    return fail(err);
  }
}

export async function sendEmailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    await callQuotesWorker(`/quotes/${quoteId(formData)}/send`, { method: 'POST', admin });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'E-mail s nabídkou odeslán.' };
  } catch (err) {
    revalidatePath('/sprava', 'layout');
    return fail(err);
  }
}

export async function setStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin();
    const status = String(formData.get('status')) as QuoteStatus;
    if (!(status in QUOTE_STATUSES)) return { ok: false, message: 'Neplatný stav.' };
    await setQuoteStatus(quoteId(formData), status);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: `Stav změněn na „${QUOTE_STATUSES[status]}“.` };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteQuoteAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const id = quoteId(formData);
    const before = await getDB()?.prepare('SELECT source, status FROM quotes WHERE id = ?').bind(id).first<{ source: string | null; status: string }>();
    const keys = await deleteQuote(id);
    if (before?.source === 'email' && !['odeslano', 'prijato', 'odmitnuto'].includes(before.status)) {
      // Nabídka z e-mailu smazaná bez odeslání – signál, že třídění pošty poptávku nejspíš vyhodnotilo špatně.
      await sendAiFeedback([
        { id: `nabidka-${id}-smazana`, name: 'ai_poptavka_smazana', value: 1, quoteId: id, comment: `smazáno ve stavu ${before.status}`, metadata: { status: before.status } },
      ]);
    }
    if (keys.length) {
      await callQuotesWorker('/files/delete', {
        method: 'POST',
        admin,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys }),
      }).catch(() => undefined); // soubory v R2 jsou jen úklid – nabídka už je smazaná
    }
    revalidatePath('/sprava', 'layout');
  } catch (err) {
    return fail(err);
  }
  redirect(PATH);
}

export async function pollInboxAction(): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const { result } = await callQuotesWorker<{
      result: { skipped?: string; checked: number; created: number; questions?: number; replies: number; ignored: number; errors: number };
    }>('/inbox/poll', { method: 'POST', admin });
    revalidatePath('/sprava', 'layout');
    if (result.skipped) return { ok: false, message: result.skipped };
    return {
      ok: result.errors === 0,
      message: `Zkontrolováno ${result.checked} nových zpráv: ${result.created} poptávek, ${result.questions ?? 0} dotazů (zůstaly ve schránce), ${result.replies} odpovědí, ${result.ignored} ostatních${result.errors ? `, ${result.errors} chyb` : ''}.`,
    };
  } catch (err) {
    return fail(err);
  }
}

export async function retryInboxAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    await callQuotesWorker(`/inbox/${Number(formData.get('inbox_id'))}/retry`, { method: 'POST', admin });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Zpráva se zpracuje při příští kontrole schránky.' };
  } catch (err) {
    return fail(err);
  }
}

/** Převzaté přílohy e-mailů ohodnotí a přečte fronta quotes-workeru, stejně jako u poptávky. */
async function queueMailFiles(
  db: NonNullable<ReturnType<typeof getDB>>,
  quoteId: number,
  mailKey: string | null,
  admin: string,
): Promise<{ files: number[]; failed: string[] }> {
  const files = await pendingMailFiles(db, quoteId, mailKey);
  const failed: string[] = [];
  for (const fileId of files) {
    try {
      await callQuotesWorker(`/files/${fileId}/analyze`, {
        method: 'POST',
        admin,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: false }),
      });
    } catch (err) {
      failed.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { files, failed };
}

/** Ruční přiřazení zprávy z fronty „K zařazení“ k nabídce (crm/prirazeni-emailu). */
export async function assignInboxAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const inboxId = Number(formData.get('inbox_id'));
    const quoteId = Number(formData.get('quote_id'));
    if (!inboxId || !quoteId) return { ok: false, message: 'Vyberte nabídku.' };
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    let mailKey: string;
    try {
      mailKey = await assignInboxMessage(db, inboxId, quoteId, admin);
    } catch (err) {
      if (isMissingMailAttachments(err)) {
        return { ok: false, message: 'Databáze ještě nemá tabulku příloh (mail_attachments) – nejdřív nasaďte quotes-worker / schéma, pak přiřazení zopakujte. Zpráva zůstává ve frontě.' };
      }
      throw err;
    }
    const { files, failed } = await queueMailFiles(db, quoteId, mailKey, admin);
    revalidatePath('/sprava', 'layout');
    if (failed.length) {
      return { ok: false, message: `Zpráva přiřazena, ale ${failed.length} z ${files.length} příloh se nepodařilo zařadit ke čtení (${failed[0]}). Spusťte „Přečíst“ u přílohy.` };
    }
    return { ok: true, message: files.length ? `Zpráva přiřazena k nabídce, přílohy (${files.length}) jdou ke čtení.` : 'Zpráva přiřazena k nabídce.' };
  } catch (err) {
    return fail(err);
  }
}

// ─── Připomínky a další krok (crm/follow-up) ─────────────────────────────────

const SENDABLE_FOLLOW_UPS: FollowUpKind[] = ['podklady', 'pripominka1', 'pripominka2'];

function followUpKind(value: unknown): FollowUpKind {
  if (typeof value !== 'string' || !(SENDABLE_FOLLOW_UPS as string[]).includes(value)) throw new Error('Neplatný druh připomínky.');
  return value as FollowUpKind;
}

function jobId(formData: FormData): number {
  const id = Number(formData.get('job_id'));
  if (!Number.isInteger(id) || id <= 0) throw new Error('Nabídka nemá zakázku.');
  return id;
}

/** Koncept připomínky od AI – jen vrací text, nic neodesílá. */
export async function followUpDraftAction(
  id: number,
  kind: string,
): Promise<{ ok: true; subject: string; body: string; threaded: boolean } | { ok: false; message: string }> {
  try {
    const admin = await requireAdmin();
    if (!Number.isInteger(id)) return { ok: false, message: 'Neplatná nabídka.' };
    const res = await callQuotesWorker<{ subject: string; body: string; threaded: boolean }>(`/quotes/${id}/followup-draft`, {
      method: 'POST',
      admin,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: followUpKind(kind) }),
    });
    return { ok: true, subject: res.subject, body: res.body, threaded: res.threaded };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Došlo k chybě.' };
  }
}

/** Odeslání (nebo koncept do schránky) připomínky, kterou člověk zkontroloval. */
export async function followUpSendAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const kind = followUpKind(formData.get('kind'));
    const mode = formData.get('mode') === 'draft' ? 'draft' : 'send';
    const res = await callQuotesWorker<{ folder?: string }>(`/quotes/${quoteId(formData)}/followup-send`, {
      method: 'POST',
      admin,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, mode, subject: String(formData.get('subject') ?? ''), body: String(formData.get('body') ?? '') }),
    });
    revalidatePath('/sprava', 'layout');
    return {
      ok: true,
      message: mode === 'draft' ? `${FOLLOW_UP_LABELS[kind]}: koncept uložen do schránky${res.folder ? ` (${res.folder})` : ''}.` : `${FOLLOW_UP_LABELS[kind]} odeslána.`,
    };
  } catch (err) {
    return fail(err);
  }
}

export async function snoozeFollowUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    await snoozeJob(db, jobId(formData), admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: `Odloženo o ${SNOOZE_DAYS} dní.` };
  } catch (err) {
    return fail(err);
  }
}

export async function markLostAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    await markLost(db, quoteId(formData), String(formData.get('reason') ?? ''), admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Označeno jako ztracené.' };
  } catch (err) {
    return fail(err);
  }
}

/** Další krok zakázky + termín (prázdný text = hotovo, krok se smaže). */
export async function setNextStepAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const step = String(formData.get('next_step') ?? '').trim();
    const date = String(formData.get('next_step_at') ?? '').trim();
    if (step && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: 'Zadejte termín dalšího kroku.' };
    // Termín je den (v Praze ráno), uloží se jako ISO čas – panel ho ukáže od toho dne.
    await setNextStep(db, jobId(formData), step || null, step ? new Date(`${date}T06:00:00Z`).toISOString() : null, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: step ? 'Další krok uložen.' : 'Další krok odškrtnut.' };
  } catch (err) {
    return fail(err);
  }
}

/** Ruční změna stavu zakázky; povolené přechody a důvod u Ztraceno hlídá pipeline. */
export async function changeStageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const stage = String(formData.get('stage') ?? '');
    if (!isStage(stage)) return { ok: false, message: 'Vyberte stav.' };
    if (STAGES_WITH_OWN_ACTION.includes(stage)) return { ok: false, message: `Pro stav „${STAGE_LABELS[stage]}“ použijte jeho tlačítko.` };
    await transitionStage(db, jobId(formData), stage, { actor: admin, reason: text(formData, 'lost_reason', 40) });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: `Stav zakázky: ${STAGE_LABELS[stage]}.` };
  } catch (err) {
    return fail(err);
  }
}

// ─── Realizace a hodnocení (crm/realizace-a-hodnoceni) ──────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Klient nabídku přijal; s datem je realizace rovnou naplánovaná (ukáže se v Dnes udělat). */
export async function acceptJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const date = String(formData.get('planned_at') ?? '').trim();
    if (date && !DATE_RE.test(date)) return { ok: false, message: 'Neplatné datum realizace.' };
    await acceptJob(db, jobId(formData), date ? new Date(`${date}T06:00:00Z`).toISOString() : null, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: date ? 'Přijato, realizace naplánovaná.' : 'Zakázka přijata.' };
  } catch (err) {
    return fail(err);
  }
}

export async function realizeJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const date = String(formData.get('realized_at') ?? '').trim() || new Date().toISOString().slice(0, 10);
    if (!DATE_RE.test(date)) return { ok: false, message: 'Neplatné datum realizace.' };
    await confirmRealization(db, jobId(formData), date, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Realizace potvrzena – poděkování s prosbou o hodnocení čeká v Dnes udělat.' };
  } catch (err) {
    return fail(err);
  }
}

/** Oslovení v 5. pádě od AI (quotes-worker, prompt „osloveni“); při chybě null = „Dobrý den,“. */
async function suggestSalutation(name: string): Promise<string | null> {
  try {
    const res = await callQuotesWorker<{ salutation: string | null }>('/ai/salutation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    return res.salutation;
  } catch {
    return null;
  }
}

/** Odešle poděkování / připomínku hodnocení ze schránky, ve vlákně zakázky. */
export async function reviewSendAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    if (!isMailerAvailable()) return { ok: false, message: 'E-mailová služba není připojená (service binding QUOTES).' };
    const request = await sendReviewRequest(db, jobId(formData), (mail) => sendWebMail(mail), admin, reviewUrls, {
      salutation: String(formData.get('salutation') ?? '') || null,
      suggest: suggestSalutation,
      origin: await siteOrigin(),
    });
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: `${request.attempt > 1 ? 'Připomínka hodnocení' : 'Poděkování'} odesláno na ${request.email}.` };
  } catch (err) {
    return fail(err);
  }
}

const REVIEW_STOPS: ReviewStatus[] = ['napsano', 'odmitl', 'reklamace'];

export async function reviewStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const status = String(formData.get('review_status')) as ReviewStatus;
    if (!REVIEW_STOPS.includes(status)) return { ok: false, message: 'Neplatný stav hodnocení.' };
    await setReviewStatus(db, jobId(formData), status, admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: status === 'napsano' ? 'Hodnocení zapsáno – díky!' : 'Prosba o hodnocení zastavena.' };
  } catch (err) {
    return fail(err);
  }
}

/** Recenze z formuláře „Nová recenze – spárovat?“ (data z workeru recenzí). */
function reviewDecision(formData: FormData): ReviewDecision {
  const id = String(formData.get('review_id') ?? '').trim();
  const source = String(formData.get('review_source') ?? '');
  const date = String(formData.get('review_date') ?? '');
  const rating = Number(formData.get('review_rating'));
  if (!id || id.length > 200) throw new Error('Chybí id recenze.');
  if (source !== 'google' && source !== 'firmy') throw new Error('Neznámý zdroj recenze.');
  if (!DATE_RE.test(date)) throw new Error('Neplatné datum recenze.');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error('Neplatné hodnocení recenze.');
  return { id, source, date, rating, author: String(formData.get('review_author') ?? '').trim().slice(0, 200) };
}

export async function confirmReviewMatchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const { closed } = await confirmReviewMatch(db, reviewDecision(formData), jobId(formData), admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: closed ? 'Recenze spárovaná, zakázka uzavřená.' : 'Recenze spárovaná (stav zakázky beze změny).' };
  } catch (err) {
    return fail(err);
  }
}

export async function rejectReviewMatchAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    await rejectReviewMatch(db, reviewDecision(formData), admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Recenze označená jako cizí – už se nenabídne.' };
  } catch (err) {
    return fail(err);
  }
}

/** Přepínač: poděkování odcházejí samy (cron quotes-workeru), nebo jen po kliknutí. */
export async function reviewsAutoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    const db = getDB();
    if (!db) return { ok: false, message: 'Databáze není dostupná.' };
    const on = formData.get('on') === '1';
    await db
      .prepare(
        `INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
      )
      .bind(REVIEWS_AUTO_KEY, on ? '1' : '0', new Date().toISOString(), admin)
      .run();
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: on ? 'Poděkování budou odcházet automaticky (kontrola každých 15 min).' : 'Poděkování jen po potvrzení.' };
  } catch (err) {
    return fail(err);
  }
}

// ─── Ceník ──────────────────────────────────────────────────────────────────

export async function savePricingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireAdmin();
    let raw: unknown;
    try {
      raw = JSON.parse(String(formData.get('pricing') ?? ''));
    } catch {
      return { ok: false, message: 'Neplatná data ceníku.' };
    }
    await savePricing(parsePricing(raw), admin);
    revalidatePath('/sprava', 'layout');
    return { ok: true, message: 'Ceník uložen. Nové ceny a sazby se použijí u nabídek (už vystavené se nemění).' };
  } catch (err) {
    return fail(err);
  }
}
