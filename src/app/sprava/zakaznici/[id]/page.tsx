import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { customerJobs, internalEmails, listCustomerOverview, segmentOf, SEGMENT_LABELS, type CustomerQuote } from '@/lib/quotes/customers';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';
import { lostReasonLabel, stageLabel } from '@/lib/quotes/pipeline';
import { REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { customerTimeline } from '@/lib/quotes/communication';
import { jobLabel } from '@/lib/quotes/jobList';
import { listJobs } from '@/lib/quotes/timeline';
import { listUndo } from '@/lib/quotes/undo';
import JobActions from '../../zakazky/JobActions';
import { UndoList } from '../../zakazky/MessageTarget';
import Timeline from '../../zakazky/Timeline';
import { AttachButton, CustomerActions } from '../CustomerActions';
import ActionForm from '../../ActionForm';
import SpravaNav from '../../SpravaNav';
import { cardCls, ghostBtn, headingCls, inputCls, labelCls } from '../../nabidky/ui';
import { requireAdmin } from '../../zakazky/auth';
import { setOptOutAction, updateCustomerAction } from '../actions';

export const metadata: Metadata = { title: 'Detail zákazníka', robots: { index: false, follow: false } };

function fmt(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('cs-CZ');
}

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Ručně', kontakt: 'Formulář na webu', kalkulacka: 'Kalkulačka', email: 'E-mail', zednictvi: 'Zednické práce',
};
const CAMPAIGN_STATUS: Record<string, string> = { ceka: 'Čeká', odesila: 'Odesílá se', odeslano: 'Odesláno', chyba: 'Chyba', odhlasen: 'Odhlášen' };

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40">{label}</dt>
      <dd className="text-sm text-neutral-dark/80 whitespace-pre-wrap break-words">{children}</dd>
    </div>
  );
}

function QuoteLine({ q }: { q: CustomerQuote }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Link prefetch={false} href={`/sprava/nabidky?id=${q.id}`} className="font-bold text-primary-ink hover:underline">{q.number ?? `Nabídka #${q.id}`}</Link>
      <span className="text-neutral-dark/70">{QUOTE_STATUSES[q.status as QuoteStatus] ?? q.status}</span>
      {(q.site_name || q.city) && <span className="text-neutral-dark/50">{[q.site_name, q.city].filter(Boolean).join(', ')}</span>}
      <span className="text-xs text-neutral-dark/40">změna {fmt(q.updated_at)}</span>
    </li>
  );
}

export default async function ZakaznikPage({ params }: { params: Promise<{ id: string }> }) {
  const email = await requireAdmin(true);
  const { id } = await params;
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) notFound();
  const db = getDB();
  if (!db) return <main className="min-h-screen bg-neutral-light"><SpravaNav active="/sprava/zakaznici" email={email} /><p className="p-6">Databáze není připojená. Zákazníka nyní nelze načíst.</p></main>;

  const customerId = Number(id);
  const raw = await db.prepare('SELECT * FROM customers WHERE id = ?').bind(customerId).first<{ merged_into_id: number | null }>();
  if (!raw) notFound();
  const overview = (await listCustomerOverview(db)).find((c) => c.id === customerId);
  if (!overview) {
    // Sloučený duplikát: detail patří hlavnímu záznamu.
    if (raw.merged_into_id) return <main className="min-h-screen bg-neutral-light"><SpravaNav active="/sprava/zakaznici" email={email} /><p className="p-6">Kontakt byl sloučen. <Link className="underline" href={`/sprava/zakaznici/${raw.merged_into_id}`}>Otevřít hlavní záznam</Link></p></main>;
    notFound();
  }
  const c = overview;
  const segment = segmentOf(c, new Date(), internalEmails(process.env.ADMIN_EMAILS));
  const [{ jobs, quotes }, summaries, timeline, undos] = await Promise.all([
    customerJobs(db, customerId), listJobs(db, { customerId }), customerTimeline(db, customerId), listUndo(db, { customerId }),
  ]);
  const talks = timeline.filter((item) => item.type !== 'event').length;
  const jobOptions = summaries.map((j) => ({ id: j.id, label: jobLabel(j), stage: stageLabel(j.stage) }));
  const { results: campaigns } = await db
    .prepare(
      `SELECT mc.name, r.status, r.sent_at, r.error FROM mail_campaign_recipients r JOIN mail_campaigns mc ON mc.id = r.campaign_id
        WHERE r.customer_id = ? ORDER BY mc.created_at DESC LIMIT 20`,
    )
    .bind(customerId)
    .all<{ name: string; status: string; sent_at: string | null; error: string | null }>()
    .catch(() => ({ results: [] as { name: string; status: string; sent_at: string | null; error: string | null }[] }));
  const failedCampaigns = campaigns.filter((r) => r.status !== 'odeslano');
  const looseQuotes = quotes.filter((q) => !q.job_id || !jobs.some((j) => j.id === q.job_id));

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakaznici" email={email} />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link href="/sprava/zakaznici" className="text-sm text-primary-ink hover:underline">← Zákazníci</Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black uppercase italic">{c.name}</h1>
            <p className="mt-1 text-sm text-neutral-dark/60">
              Zakázky {c.jobs_total} poptané / {c.jobs_won} vyhrané · poslední komunikace {fmt(c.last_activity_at)}
              {segment && <> · {SEGMENT_LABELS[segment]}</>}
              {c.review_requested_at && <> · žádost o hodnocení {fmt(c.review_requested_at)}</>}
            </p>
          </div>
          {c.email && (
            <ActionForm action={setOptOutAction} className="flex items-center gap-3">
              <input type="hidden" name="email" value={c.email} />
              <input type="hidden" name="on" value={c.opted_out ? '0' : '1'} />
              {c.opted_out && <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-black uppercase tracking-wider text-red-700">Odhlášen z rozesílek</span>}
              <button type="submit" className={ghostBtn}>{c.opted_out ? 'Zrušit odhlášení' : 'Odhlásit z rozesílek'}</button>
            </ActionForm>
          )}
        </div>

        <CustomerActions customer={{ id: c.id, name: c.name, email: c.email }} />

        <section className={cardCls} aria-labelledby="udaje">
          <h2 id="udaje" className={`${headingCls} mb-4`}>Údaje</h2>
          <ActionForm action={updateCustomerAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="id" value={c.id} />
            <label className="flex flex-col gap-1"><span className={labelCls}>Jméno *</span>
              <input name="name" required maxLength={120} defaultValue={c.name} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Oslovení v e-mailu</span>
              <input name="salutation" maxLength={80} defaultValue={c.salutation ?? ''} placeholder="Dobrý den, pane Nováku," className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>E-mail</span>
              <input name="email" type="email" maxLength={254} defaultValue={c.email ?? ''} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Telefon</span>
              <input name="phone" type="tel" maxLength={40} defaultValue={c.phone ?? ''} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Velikost / hodnota</span>
              <input name="job_size" maxLength={120} defaultValue={c.job_size ?? ''} className={inputCls} /></label>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <Info label="Zdroj">{SOURCE_LABELS[c.source] ?? c.source}</Info>
              <Info label="Zadáno">{fmt(c.created_at)}{c.created_by && c.created_by !== 'system' ? ` · ${c.created_by}` : ''}</Info>
            </div>
            <label className="flex flex-col gap-1 sm:col-span-2"><span className={labelCls}>Poznámka / popis poptávky</span>
              <textarea name="project" rows={4} maxLength={4000} defaultValue={c.project ?? ''} className={inputCls} /></label>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-xl bg-neutral-dark px-5 py-2.5 text-[11px] font-black uppercase tracking-widest text-primary hover:opacity-90">Uložit údaje</button>
            </div>
          </ActionForm>
        </section>

        <section className={cardCls} aria-labelledby="zakazky">
          <h2 id="zakazky" className={`${headingCls} mb-4`}>Zakázky ({jobs.length})</h2>
          {jobs.length === 0 ? <p className="text-sm text-neutral-dark/50">Kontakt zatím nemá žádnou zakázku.</p> : (
            <ul className="space-y-4">
              {jobs.map((j) => {
                const jobQuotes = quotes.filter((q) => q.job_id === j.id);
                const lost = lostReasonLabel(j.lost_reason);
                const summary = summaries.find((item) => item.id === j.id);
                return (
                  <li key={j.id} className="rounded-2xl border border-neutral-dark/10 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <Link prefetch={false} href={`/sprava/zakazky/${j.id}`} className="font-bold text-neutral-dark hover:text-primary-ink hover:underline">
                          {j.title || 'Zakázka'} <span className="text-neutral-dark/40">#{j.id}</span>
                        </Link>
                        {(j.site_address || j.city) && <p className="text-sm text-neutral-dark/60">{[j.site_address, j.city].filter(Boolean).join(', ')}</p>}
                      </div>
                      <span className="flex flex-wrap gap-2 text-xs font-bold">
                        {summary?.waiting === 1 && <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">Čeká na nás</span>}
                        <span className="rounded-full bg-neutral-light px-3 py-1">{stageLabel(j.stage)}</span>
                      </span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Info label="Založeno">{fmt(j.created_at)} · {SOURCE_LABELS[j.source] ?? j.source}</Info>
                      <Info label="Komunikace">{j.messages ? `${j.messages}× · naposledy ${fmt(j.last_message_at)}` : '—'}</Info>
                      <Info label="Realizace">{fmt(j.realized_at)}</Info>
                      <Info label="Hodnota">{j.value_czk ? `${j.value_czk.toLocaleString('cs-CZ')} Kč` : '—'}</Info>
                      {j.next_step && <Info label="Další krok">{j.next_step}{j.next_step_at ? ` · ${fmt(j.next_step_at)}` : ''}</Info>}
                      {j.review_status && <Info label="Hodnocení">{REVIEW_STATUS_LABELS[j.review_status as ReviewStatus] ?? j.review_status}</Info>}
                      {lost && <Info label="Důvod ztráty">{lost}</Info>}
                    </dl>
                    {summary && <div className="mt-3"><JobActions job={summary} onDetail /></div>}
                    {jobQuotes.length > 0 && (
                      <div className="mt-3 border-t border-neutral-light pt-3">
                        <p className={labelCls}>Nabídky</p>
                        <ul className="mt-1 space-y-1">{jobQuotes.map((q) => <QuoteLine key={q.id} q={q} />)}</ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {looseQuotes.length > 0 && (
            <div className="mt-4">
              <p className={labelCls}>Nabídky bez zakázky</p>
              <ul className="mt-1 space-y-1">{looseQuotes.map((q) => <QuoteLine key={q.id} q={q} />)}</ul>
            </div>
          )}
        </section>

        <section className={cardCls} aria-labelledby="komunikace">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="komunikace" className={headingCls}>Komunikace ({talks})</h2>
            <AttachButton customerId={c.id} customerName={c.name} jobs={jobOptions} />
          </div>
          <div className="space-y-4">
            <UndoList items={undos} />
            <Timeline items={timeline} customerId={c.id} jobs={Object.fromEntries(summaries.map((j) => [j.id, jobLabel(j)]))} />
            {failedCampaigns.length > 0 && (
              <ul className="space-y-2 text-sm text-neutral-dark/70">
                {failedCampaigns.map((r, i) => <li key={i}>{fmt(r.sent_at)} · Rozesílka {r.name}: {CAMPAIGN_STATUS[r.status] ?? r.status}{r.error ? ` – ${r.error}` : ''}</li>)}
              </ul>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
