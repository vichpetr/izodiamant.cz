import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { customerJobs, internalEmails, listCustomerOverview, segmentOf, SEGMENT_LABELS, type CustomerQuote } from '@/lib/quotes/customers';
import { stageLabel } from '@/lib/quotes/pipeline';
import { customerTimeline } from '@/lib/quotes/communication';
import { jobLabel, jobNote, jobPlace } from '@/lib/quotes/jobList';
import { listJobs } from '@/lib/quotes/timeline';
import { listUndo } from '@/lib/quotes/undo';
import JobActions from '../../zakazky/JobActions';
import Pills from '../../zakazky/Pills';
import { UndoList } from '../../zakazky/MessageTarget';
import Timeline from '../../zakazky/Timeline';
import { AttachButton, CustomerActions, EditCustomerButton } from '../CustomerActions';
import ActionForm from '../../ActionForm';
import SpravaNav from '../../SpravaNav';
import { cardCls, ghostBtn, headingCls, linkCls, mutedCls, titleCls } from '../../nabidky/ui';
import { requireAdmin } from '../../zakazky/auth';
import { setOptOutAction } from '../actions';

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

function QuoteLink({ q }: { q: CustomerQuote }) {
  return <Link prefetch={false} href={`/sprava/nabidky?id=${q.id}`} className={linkCls}>{q.number ?? `č. ${q.id}`}</Link>;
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
  const now = new Date();
  const segment = segmentOf(c, now, internalEmails(process.env.ADMIN_EMAILS));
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
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5 py-6 space-y-5">
        <Link href="/sprava/zakaznici" className={`${linkCls} inline-flex min-h-10 items-center text-sm`}>← Zákazníci</Link>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className={titleCls}>{c.name}</h1>
            <p className={`${mutedCls} mt-1.5`}>Zakázky {c.jobs_total} poptané / {c.jobs_won} vyhrané</p>
          </div>
          <CustomerActions customer={{ id: c.id, name: c.name, email: c.email }} />
        </header>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <section className={cardCls} aria-labelledby="zakazky">
              <h2 id="zakazky" className={`${headingCls} mb-3`}>Zakázky ({summaries.length})</h2>
              {summaries.length === 0 && <p className={mutedCls}>Zákazník zatím nemá žádnou zakázku.</p>}
              <ul>
                {summaries.map((job) => {
                  const own = quotes.filter((q) => q.job_id === job.id);
                  return (
                    <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-dark/10 px-1 py-[13px]">
                      <div className="min-w-0 flex-1 basis-60 space-y-1 [overflow-wrap:anywhere]">
                        <Link prefetch={false} href={`/sprava/zakazky/${job.id}`} className={linkCls}>{jobLabel(job)}</Link>
                        <p className={mutedCls}>{[jobPlace(job), jobNote(job, now)].filter(Boolean).join(' · ')}</p>
                        <Pills job={job} />
                        <p className={mutedCls}>{own.length ? <>{own.length > 1 ? 'Nabídky' : 'Nabídka'} {own.map((q, n) => <span key={q.id}>{n > 0 && ', '}<QuoteLink q={q} /></span>)}</> : 'Nabídka zatím není'}</p>
                      </div>
                      <JobActions job={job} />
                    </li>
                  );
                })}
              </ul>
              {looseQuotes.length > 0 && <p className={`${mutedCls} border-t border-neutral-dark/10 pt-3`}>Nabídky bez zakázky: {looseQuotes.map((q, n) => <span key={q.id}>{n > 0 && ', '}<QuoteLink q={q} /></span>)}</p>}
            </section>

            <section className={`${cardCls} space-y-3.5`} aria-labelledby="komunikace">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="komunikace" className={headingCls}>Komunikace ({talks})</h2>
                <AttachButton customerId={c.id} customerName={c.name} jobs={jobOptions} />
              </div>
              <UndoList items={undos} />
              <Timeline items={timeline} customerId={c.id} jobs={Object.fromEntries(summaries.map((j) => [j.id, jobLabel(j)]))} />
              {failedCampaigns.length > 0 && (
                <ul className={`${mutedCls} space-y-2`}>
                  {failedCampaigns.map((r, i) => <li key={i}>{fmt(r.sent_at)} · Rozesílka {r.name}: {CAMPAIGN_STATUS[r.status] ?? r.status}{r.error ? ` – ${r.error}` : ''}</li>)}
                </ul>
              )}
            </section>
          </div>

          <aside className="min-w-0 space-y-3.5">
            <section className={`${cardCls} space-y-3.5 text-[15px] [overflow-wrap:anywhere]`} aria-labelledby="udaje">
              <h2 id="udaje" className={headingCls}>Údaje</h2>
              <div>
                <p>{c.email ?? <span className="rounded-full bg-amber-100 px-[11px] py-[3px] text-[13px] font-bold text-amber-900">Chybí e-mail</span>}</p>
                <p>{c.phone ? <a href={`tel:${c.phone}`} className="hover:underline">{c.phone}</a> : 'Bez telefonu'}</p>
              </div>
              {!c.email && <p className={mutedCls}>Bez e-mailu nejde poslat nabídka ani poděkování.</p>}
              {c.salutation && <div><p className={mutedCls}>Oslovení v e-mailu</p><p>{c.salutation}</p></div>}
              {c.job_size && <div><p className={mutedCls}>Velikost / hodnota</p><p>{c.job_size}</p></div>}
              <div><p className={mutedCls}>Poznámka</p><p className="whitespace-pre-wrap">{c.project || 'Zatím žádná'}</p></div>
              <p className={mutedCls}>{SOURCE_LABELS[c.source] ?? c.source}, zadáno {fmt(c.created_at)}{c.created_by && c.created_by !== 'system' ? ` (${c.created_by})` : ''}</p>
              <EditCustomerButton customer={{ id: c.id, name: c.name, email: c.email, phone: c.phone, salutation: c.salutation, project: c.project, job_size: c.job_size }} />
            </section>
            {c.email && (
              <section className={`${cardCls} space-y-3.5`}>
                <h2 className={headingCls}>Rozesílky</h2>
                <p className={mutedCls}>{c.opted_out ? 'Zákazník se odhlásil. Rozesílky, připomínky ani prosby o hodnocení mu neposíláme.' : 'Zákazník dostává rozesílky.'}{segment && ` Skupina: ${SEGMENT_LABELS[segment]}.`}</p>
                <ActionForm action={setOptOutAction}>
                  <input type="hidden" name="email" value={c.email} />
                  <input type="hidden" name="on" value={c.opted_out ? '0' : '1'} />
                  <button type="submit" className={`${ghostBtn} w-full`}>{c.opted_out ? 'Zrušit odhlášení' : 'Odhlásit z rozesílek'}</button>
                </ActionForm>
              </section>
            )}
          </aside>
        </div>
      </div>
    </main>
  );
}
