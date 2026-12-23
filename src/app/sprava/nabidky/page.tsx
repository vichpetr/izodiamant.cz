import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { getDB, isDbAvailable } from '@/lib/db';
import { getPricing, getQuoteBundle, listQuotes } from '@/lib/quotesDb';
import { getWorkerStatus } from '@/lib/quotesWorker';
import { computeTotals, fingerprintHash, formatArea, formatCzk, formatNumber } from '@/lib/quotes/calc';
import {
  RELEVANT,
  effectiveRelevance,
  attachedVykazFiles,
  fillableVykazIds,
  materialLabel,
  parseJsonArray,
  technologyLabel,
  QUOTE_STATUSES,
  versionFilename,
  vykazFilename,
  type Quote,
  type QuoteItem,
} from '@/lib/quotes/model';
import { regionName } from '@/lib/quotes/pricing';
import { listReplies } from '@/lib/quotes/replies';
import { REALIZED_STAGES } from '@/lib/quotes/pipeline';
import SpravaNav from '../SpravaNav';
import {
  deleteQuoteAction,
  acceptJobAction,
  changeStageAction,
  draftEmailAction,
  realizeJobAction,
  setNextStepAction,
  reanalyzeFileAction,
  addToDatasetAction,
  regenerateEmailAction,
  saveEmailAction,
  saveQuoteAction,
  sendEmailAction,
  setEmailVersionAction,
  setIncludeAction,
  setRelevanceAction,
  uploadPlansAction,
} from './actions';
import AttachmentsPanel from './AttachmentsPanel';
import EmailPanel from './EmailPanel';
import RepliesPanel from './RepliesPanel';
import NextStepCard from './NextStepCard';
import Breadcrumb from '../zakazky/Breadcrumb';
import JobActions from '../zakazky/JobActions';
import Pills from '../zakazky/Pills';
import { jobLabel } from '@/lib/quotes/jobList';
import { getJobSummary } from '@/lib/quotes/timeline';
import ReviewLinkCard from './ReviewLinkCard';
import OutputPanel from './OutputPanel';
import QuoteActions from './QuoteActions';
import QuoteEditor from './QuoteEditor';
import QuoteWizard, { NextStepButton, type Step } from './QuoteWizard';
import QuotesTable from './QuotesTable';
import VersionsPanel from './VersionsPanel';
import { StatusBadge, cardCls, fmtDateTime, headingCls, linkCls, mutedCls, titleCls } from './ui';

export const metadata: Metadata = {
  title: 'Nabídky',
  robots: { index: false, follow: false },
};

export default async function NabidkyPage({ searchParams }: { searchParams: Promise<{ id?: string; krok?: string; nastaveni?: string }> }) {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const { id, krok, nastaveni } = await searchParams;
  if (nastaveni) redirect('/sprava/cenik');
  const status = await getWorkerStatus();

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={session.user.email} />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5 py-6 space-y-5">
        {!isDbAvailable() && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-sm text-amber-900">
            <strong>Databáze není připojená.</strong> Chybí binding <code>DB</code> (Cloudflare D1).
          </div>
        )}
        {id ? (
          <QuoteDetail id={Number(id)} step={Number(krok)} status={status} />
        ) : (
          <QuoteList />
        )}
      </div>
    </main>
  );
}

async function QuoteList() {
  const quotes = await listQuotes();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/sprava/zakazky" className="text-[13px] font-bold text-neutral-dark/70 hover:text-neutral-dark">← Zakázky</Link>
          <h1 className="text-[26px] font-black uppercase italic leading-tight mt-1">Všechny nabídky</h1>
        </div>
      </div>
      <QuotesTable quotes={quotes} />
    </>
  );
}

async function QuoteDetail({ id, step, status }: { id: number; step: number; status: Awaited<ReturnType<typeof getWorkerStatus>> }) {
  const [bundle, pricing] = await Promise.all([Number.isInteger(id) ? getQuoteBundle(id) : null, getPricing()]);
  if (!bundle) {
    return (
      <div className={cardCls}>
        Nabídka nenalezena. <Link href="/sprava/nabidky" className="font-bold text-primary-ink">Zpět na seznam</Link>
      </div>
    );
  }
  const { quote, items, files, messages, versions, source } = bundle;
  const job = quote.job_id
    ? await getDB()
        ?.prepare('SELECT stage, realized_at, review_status, next_step, next_step_at, lost_reason FROM jobs WHERE id = ?')
        .bind(quote.job_id)
        .first<{ stage: string; realized_at: string | null; review_status: string | null; next_step: string | null; next_step_at: string | null; lost_reason: string | null }>()
        .catch(() => null)
    : null;
  const db = getDB();
  const summary = quote.job_id && db ? await getJobSummary(db, quote.job_id).catch(() => null) : null;
  const replies = quote.job_id && db ? await listReplies(db, quote.job_id).catch(() => []) : [];
  const missing = parseJsonArray(quote.missing);
  const latest = versions[0] ?? null;
  // Změnily se údaje od poslední verze? (Verze 1 převzatá z doby před verzováním nemá otisk.)
  const stale = latest
    ? latest.input_hash
      ? latest.input_hash !== (await fingerprintHash(quote, items, fillableVykazIds(files)))
      : quote.status === 'koncept'
    : false;
  const emailVersion = versions.find((v) => v.version === quote.email_version) ?? latest;
  const attachments = emailVersion
    ? [
        versionFilename(quote.number ?? '', emailVersion.version),
        ...attachedVykazFiles(emailVersion, files).map((f) => vykazFilename(quote.number ?? '', emailVersion.version, f.technology)),
      ]
    : quote.pdf_key && quote.number
      ? [`${quote.number}.pdf`]
      : [];

  // Výchozí krok: hotové PDF → odeslání; poptávka z e-mailu nebo přílohy → podklady; jinak formulář.
  const initialStep: Step =
    step === 1 || step === 2 || step === 3 ? step : versions.length || quote.pdf_key ? 3 : source || files.length ? 1 : 2;
  const relevantCount = files.filter((f) => {
    const r = effectiveRelevance(f);
    return r === null || RELEVANT.includes(r);
  }).length;

  return (
    <>
      <Link href={summary ? `/sprava/zakazky/${summary.id}` : '/sprava/nabidky'} prefetch={false} className={`${linkCls} inline-flex min-h-10 items-center text-sm`}>← {summary ? `Zakázka: ${jobLabel(summary)}` : 'Všechny nabídky'}</Link>
      <Breadcrumb
        customer={summary?.customer_id ? { id: summary.customer_id, name: summary.customer_name ?? quote.client_name } : quote.customer_id ? { id: quote.customer_id, name: quote.client_name } : null}
        job={summary ? { id: summary.id, label: jobLabel(summary) } : null}
        quotes={[{ id: quote.id, number: quote.number }]}
        current={quote.id}
      />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className={titleCls}>{quote.number ?? `Nabídka č. ${quote.id}`}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-1">{summary ? <Pills job={summary} onGray /> : <StatusBadge status={quote.status} />}</div>
          <p className={`${mutedCls} mt-1.5`}>
            Nabídka: {(QUOTE_STATUSES[quote.status] ?? quote.status).toLowerCase()} · založeno {fmtDateTime(quote.created_at)} {quote.created_by === 'system' ? 'automaticky z e-mailu' : quote.created_by ? `· ${quote.created_by}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {summary && <JobActions job={summary} onDetail skip={['nabidka']} />}
          <QuoteActions id={quote.id} deleteAction={deleteQuoteAction} />
        </div>
      </header>

      {latest?.note && !latest.sent_at ? (
        <div role="status" className="bg-violet-50 border border-violet-200 rounded-2xl p-4 text-sm text-violet-900 break-words">
          <strong>Verze {latest.version} vznikla podle odpovědi klienta:</strong> {latest.note.replace(/[.!?]$/, '')}. Zkontrolujte ji a odešlete.
        </div>
      ) : quote.status === 'pripraveno' && (
        <div className="bg-violet-50 border border-violet-200 rounded-2xl p-4 text-sm text-violet-900">
          <strong>Připraveno k odeslání.</strong> Nabídku i PDF připravila AI z e-mailu – zkontrolujte údaje a ceny, pak ji v kroku 3 odešlete.
        </div>
      )}
      {!status && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm text-amber-900">
          Služba nabídek (quotes-worker) není připojená – formulář lze ukládat, ale PDF, čtení příloh a e-maily nepůjdou.
        </div>
      )}

      {quote.job_id && (
        <details className={cardCls} open={Boolean(job?.next_step)}>
        <summary className={`${headingCls} cursor-pointer`}>Připomenutí a ruční změna stavu</summary>
        <div className="mt-3.5"><NextStepCard
          bare
          jobId={quote.job_id}
          nextStep={job?.next_step ?? null}
          nextStepAt={job?.next_step_at ?? null}
          lostReason={job?.lost_reason ?? null}
          action={setNextStepAction}
          stage={job?.stage ?? null}
          realizedAt={job?.realized_at ?? null}
          reviewStatus={job?.review_status ?? null}
          acceptAction={acceptJobAction}
          stageAction={changeStageAction}
          realizeAction={realizeJobAction}
        /></div>
        </details>
      )}

      {quote.job_id && REALIZED_STAGES.some((stage) => stage === job?.stage) && <ReviewLinkCard jobId={quote.job_id} />}

      <QuoteWizard
        initialStep={initialStep}
        top={
          quote.job_id && (
            <RepliesPanel jobId={quote.job_id} stage={job?.stage ?? null} replies={replies} acceptAction={acceptJobAction} stageAction={changeStageAction} />
          )
        }
        hints={{
          1: `${source ? 'e-mail · ' : ''}${plural(files.length, 'příloha', 'přílohy', 'příloh')}`,
          2: items.length ? `${plural(items.length, 'položka', 'položky', 'položek')}${missing.length ? ` · chybí ${missing.length}` : ''}` : 'bez položek',
          3: latest ? `verze ${latest.version}${stale ? ' · zastaralá' : ''}` : 'PDF zatím není',
        }}
        step1={
          <>
            {source && <EmailPanel source={source} />}
            <AttachmentsPanel
              quoteId={quote.id}
              files={files}
              uploadAction={uploadPlansAction}
              reanalyzeAction={reanalyzeFileAction}
              datasetAction={addToDatasetAction}
              relevanceAction={setRelevanceAction}
              includeAction={setIncludeAction}
            />
            <NextStepButton to={2}>Pokračovat na údaje a ceny →</NextStepButton>
            {relevantCount === 0 && files.length > 0 && (
              <p className="text-right text-xs text-neutral-dark/40">Žádná příloha nevypadá užitečně – rozměry doplňte ručně v kroku 2.</p>
            )}
          </>
        }
        step2={<QuoteEditor key={quote.id} quote={quote} items={items} files={files} pricing={pricing} saveAction={saveQuoteAction} />}
        step3={
          <div className="grid lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              <VersionsPanel quote={quote} versions={versions} stale={stale} setVersionAction={setEmailVersionAction} />
              <OutputPanel
                key={quote.updated_at}
                quote={quote}
                attachments={attachments}
                versionCount={versions.length}
                mailbox={status?.mailbox ?? null}
                mailboxReady={Boolean(status?.mailboxConfigured)}
                sendEnabled={Boolean(status?.sendEnabled)}
                lastSent={
                  messages
                    .filter((m) => m.kind === 'sent' && m.status === 'ok')
                    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
                }
                saveEmailAction={saveEmailAction}
                regenerateEmailAction={regenerateEmailAction}
                draftEmailAction={draftEmailAction}
                sendEmailAction={sendEmailAction}
              />
            </div>
            <div className="space-y-6">
              <QuoteSummary quote={quote} items={items} />
              <section className={cardCls}>
                <h2 className={`${headingCls} mb-3`}>Historie e-mailů</h2>
                {messages.length === 0 ? (
                  <p className="text-sm text-neutral-dark/50">Zatím nic.</p>
                ) : (
                  <ul className="space-y-3 text-sm">
                    {messages.map((m) => (
                      <li key={m.id}>
                        <div className="text-[13px] font-bold text-neutral-dark/70">
                          {fmtDateTime(m.created_at)} · {m.kind === 'draft' ? 'koncept do schránky' : m.kind === 'sent' ? 'odesláno' : m.kind === 'pripominka' ? 'připomínka' : 'odpověď klienta'}
                        </div>
                        <div className={m.status === 'error' ? 'text-red-700' : ''}>
                          {m.subject}
                          {m.status === 'error' && ` – ${m.error}`}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        }
      />
    </>
  );
}

/** „1 příloha“, „3 přílohy“, „5 příloh“. */
function plural(n: number, one: string, few: string, many: string): string {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

/** Krok 3: rekapitulace uložené nabídky – co přesně klient dostane. */
function QuoteSummary({ quote, items }: { quote: Quote; items: QuoteItem[] }) {
  const totals = computeTotals(quote, items);
  const place = [quote.site_name, quote.site_address, quote.city].filter(Boolean).join(', ');
  return (
    <section className={`${cardCls} text-sm`}>
      <h2 className={`${headingCls} mb-3`}>Souhrn nabídky</h2>
      <p className="font-bold">{quote.client_name}</p>
      <p className="text-neutral-dark/60">{[quote.client_email, quote.client_phone].filter(Boolean).join(' · ') || 'bez kontaktu'}</p>
      {place && <p className="text-neutral-dark/60 mt-1">{place}</p>}
      <p className="text-neutral-dark/60">Ceník: {regionName(quote.region)}</p>
      {(quote.material || quote.thickness_cm || quote.length_m) && (
        <p className="text-neutral-dark/60 mt-1">
          {[materialLabel(quote.material), quote.thickness_cm ? `${quote.thickness_cm} cm` : null, quote.length_m ? `${quote.length_m} m` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <dl className="mt-3 space-y-1">
        {totals.lines.map((l, i) => (
          <div key={i} className="flex justify-between gap-2">
            <dt className="text-neutral-dark/60">
              {technologyLabel(l.technology)} (
              {l.length_m && l.thickness_cm ? `${formatNumber(l.length_m)} m × ${formatNumber(l.thickness_cm)} cm = ` : ''}
              {formatArea(l.area_m2)} × {formatCzk(l.price_per_m2)})
            </dt>
            <dd className="whitespace-nowrap">{formatCzk(quote.mode === 'varianty' ? totals.variantTotals[i] : l.workPrice)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-2">
          <dt className="text-neutral-dark/60">
            Doprava{quote.mode === 'varianty' ? ' (v každé variantě)' : ''}
            {totals.transportDetail ? ` · ${totals.transportDetail.days} dní, ${formatNumber(quote.distance_km ?? 0)} km` : ''}
          </dt>
          <dd className="whitespace-nowrap">
            {quote.mode === 'varianty' ? [...new Set(totals.variantTransports)].map((t) => formatCzk(t)).join(' / ') : formatCzk(totals.transport)}
          </dd>
        </div>
        {quote.mode === 'kombinace' && (
          <div className="flex justify-between gap-2 pt-2 mt-1 border-t border-neutral-light font-black">
            <dt>Celkem</dt>
            <dd className="whitespace-nowrap">{formatCzk(totals.total)}</dd>
          </div>
        )}
      </dl>
      <p className="text-[11px] text-neutral-dark/40 mt-2">Ze stavu po posledním uložení. Úpravy v kroku 2.</p>
    </section>
  );
}
