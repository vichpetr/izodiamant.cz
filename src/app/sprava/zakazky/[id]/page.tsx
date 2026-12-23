import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDB } from '@/lib/db';
import { isMailerAvailable } from '@/lib/mailer';
import { latestIncoming, replyHeaders } from '@/lib/quotes/conversation';
import { getJobDetail } from '@/lib/quotes/jobDetail';
import { conversationPreview, messageCountLabel } from '@/lib/quotes/mobileDetail';
import { REALIZED_STAGES } from '@/lib/quotes/pipeline';
import { REALIZATION_STEP, REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { getJobSummary, listJobs } from '@/lib/quotes/timeline';
import { fmtDay, jobLabel, jobNote, jobPlace } from '@/lib/quotes/jobList';
import { listUndo, mergedJobTarget } from '@/lib/quotes/undo';
import { reviewUrls } from '@/lib/thankYouEmail';
import { isQuotesWorkerAvailable } from '@/lib/quotesWorker';
import SpravaNav from '../../SpravaNav';
import NextStepCard from '../../nabidky/NextStepCard';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';
import { cardCls, fileUrl, fmtDateTime, ghostBtn, headingCls, linkCls, mutedCls, titleCls } from '../../nabidky/ui';
import { acceptJob, changeStage, createQuoteFromConversation, realizeJob, replyAction, saveNextStep } from '../actions';
import { requireAdmin } from '../auth';
import ReplyForm from '../ReplyForm';
import QuoteFromConversation from '../QuoteFromConversation';
import MobileJobDetail from '../MobileJobDetail';
import Breadcrumb from '../Breadcrumb';
import JobActions from '../JobActions';
import Pills from '../Pills';
import { loadCustomerForm } from '../../zakaznici/customerForm';
import { EditCustomerButton } from '../../zakaznici/CustomerActions';
import JobPager from '../JobPager';
import { EditJobButton, EditRealizedButton, MaybeBanner } from '../JobPanels';
import { UndoList } from '../MessageTarget';
import Timeline from '../Timeline';

export const metadata: Metadata = { title: 'Detail zakázky', robots: { index: false, follow: false } };

export default async function ZakazkaPage({ params }: { params: Promise<{ id: string }> }) {
  const email = await requireAdmin(true);
  const { id } = await params;
  const jobId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(jobId) || jobId <= 0) notFound();
  const db = getDB();
  if (!db) return <main className="min-h-screen bg-neutral-light"><SpravaNav active="/sprava/zakazky" email={email} /><p className="p-6">Databáze není připojená. Zakázku nyní nelze načíst.</p></main>;
  const detail = await getJobDetail(db, jobId);
  if (!detail) {
    // Zakázka zmizela sloučením: starý odkaz vede na tu, která zůstala.
    const merged = await mergedJobTarget(db, jobId);
    if (merged) redirect(`/sprava/zakazky/${merged}`);
    notFound();
  }
  const { job, timeline, quotes, files } = detail;
  const incoming = await latestIncoming(db, jobId);
  const [summary, undos, siblings] = await Promise.all([
    getJobSummary(db, jobId),
    listUndo(db, { jobId }),
    job.customer_id ? listJobs(db, { customerId: job.customer_id }) : [],
  ]);
  const others = siblings.filter((other) => other.id !== jobId);
  const maybe = others.find((other) => other.id === job.maybe_job_id);
  const now = new Date();
  const newestFirst = [...timeline].reverse();
  const customerRow = job.customer_id ? await loadCustomerForm(db, job.customer_id) : null;

  const preview = conversationPreview(timeline);
  const canReply = Boolean(incoming?.from_email && isMailerAvailable());
  const nextStepCard = <NextStepCard jobId={job.id} nextStep={job.next_step} nextStepAt={job.next_step_at} lostReason={job.lost_reason} stage={job.stage} realizedAt={job.realized_at} reviewStatus={job.review_status} action={saveNextStep} acceptAction={acceptJob} realizeAction={realizeJob} stageAction={changeStage} actions={summary && <JobActions job={summary} stay onDetail />} />;
  const reminder = <NextStepCard bare jobId={job.id} nextStep={job.next_step} nextStepAt={job.next_step_at} lostReason={job.lost_reason} stage={job.stage} realizedAt={job.realized_at} reviewStatus={job.review_status} action={saveNextStep} acceptAction={acceptJob} realizeAction={realizeJob} stageAction={changeStage} />;
  const reply = incoming?.from_email && isMailerAvailable() ? <ReplyForm key={incoming.id} jobId={job.id} incomingId={incoming.id} to={incoming.from_email} subject={replyHeaders(incoming).subject} action={replyAction} /> : <p className="text-sm text-neutral-dark/60">{!incoming?.from_email ? 'Pro odpověď je potřeba příchozí zpráva s e-mailem odesílatele.' : 'E-mailová služba nyní není dostupná.'}</p>;
  const offers = <>
    {quotes.length === 0 && <p className={mutedCls}>Zatím není.</p>}
    {quotes.map((quote) => <div key={quote.id}>
      <Link prefetch={false} className={`${ghostBtn} flex items-center justify-center text-center`} href={`/sprava/nabidky?id=${quote.id}`}>Otevřít {quote.number ?? `nabídku č. ${quote.id}`}</Link>
      <p className={`${mutedCls} mt-1`}>{QUOTE_STATUSES[quote.status as QuoteStatus] ?? quote.status} · {fmtDateTime(quote.created_at)}</p>
    </div>)}
    {isQuotesWorkerAvailable() && <QuoteFromConversation jobId={job.id} hasQuotes={quotes.length > 0} action={createQuoteFromConversation} />}
  </>;
  const documents = <>
    {files.length === 0 ? <p className="text-sm">Bez podkladů.</p> : <ul className="space-y-2 text-sm">{files.map((file) => <li key={file.r2_key}><a className="text-primary-ink hover:underline break-words" href={fileUrl(file.r2_key)}>{file.filename}</a><p className="text-xs text-neutral-dark/60">{file.source === 'mail' ? 'Příloha e-mailu' : 'Podklad nabídky'} · {Math.ceil(file.size / 1024)} kB</p></li>)}</ul>}
  </>;
  const crumbs = <Breadcrumb customer={job.customer_id ? { id: job.customer_id, name: job.customer_name ?? 'Zákazník' } : null} job={{ id: job.id, label: jobLabel(job) }} quotes={quotes} current="zakazka" />;
  const maybeBanner = maybe && summary ? <MaybeBanner job={summary} other={{ id: maybe.id, label: jobLabel(maybe) }} stay /> : null;
  const customer = <>
    {job.customer_id ? <div>
      <Link prefetch={false} className={linkCls} href={`/sprava/zakaznici/${job.customer_id}`}>{job.customer_name ?? 'Detail zákazníka'}</Link>
      <p>{job.customer_email ?? <span className="rounded-full bg-amber-100 px-[11px] py-[3px] text-[13px] font-bold text-amber-900">Chybí e-mail</span>}</p>
      <p>{job.customer_phone ? <a className="hover:underline" href={`tel:${job.customer_phone}`}>{job.customer_phone}</a> : 'Bez telefonu'}</p>
    </div> : <p>Bez přiřazeného zákazníka.</p>}
    {job.customer_project && <p className={`${mutedCls} whitespace-pre-wrap line-clamp-6`}>{job.customer_project}</p>}
    {customerRow && <EditCustomerButton customer={customerRow} wide />}
    {job.customer_id && <div>
      <h3 className="text-[15px] font-bold">Jiné zakázky zákazníka</h3>
      <p className={mutedCls}>{others.length ? 'Každá má vlastní stav a nabídku.' : 'Žádné další nemá.'}</p>
      {others.map((other) => <div key={other.id} className="mt-2.5 border-t border-neutral-dark/10 pt-2.5">
        <Link prefetch={false} className={linkCls} href={`/sprava/zakazky/${other.id}`}>{jobLabel(other)}</Link>
        <p className={mutedCls}>{[jobPlace(other), jobNote(other, now)].filter(Boolean).join(' · ')}</p>
        <p className={mutedCls}>Nabídka: {other.quote_id ? <Link prefetch={false} className={linkCls} href={`/sprava/nabidky?id=${other.quote_id}`}>{other.quote_number ?? `č. ${other.quote_id}`}</Link> : 'zatím není'}</p>
        <div className="mt-1"><Pills job={other} /></div>
      </div>)}
    </div>}
  </>;
  const realization = <>
    <p>Termín: {job.next_step === REALIZATION_STEP ? fmtDateTime(job.next_step_at) : 'nenaplánováno'}</p>
    <p>Realizováno: {job.realized_at ? fmtDateTime(job.realized_at) : 'zatím nepotvrzeno'}</p>
    {job.realized_at && <EditRealizedButton jobId={job.id} date={job.realized_at} />}
  </>;
  const reviews = <>
    <p>{REVIEW_STATUS_LABELS[(job.review_status ?? 'nevyzadano') as ReviewStatus] ?? job.review_status}</p>
    <p>Odkazy na hodnocení:</p>
    <ul>{Object.entries(reviewUrls).map(([site, url]) => <li key={site}><a className="text-primary-ink hover:underline" href={url} target="_blank" rel="noopener noreferrer">{site === 'google' ? 'Google' : site === 'firmy' ? 'Firmy.cz' : 'Facebook'}</a></li>)}</ul>
  </>;
  const reviewLabel = REVIEW_STATUS_LABELS[(job.review_status ?? 'nevyzadano') as ReviewStatus] ?? job.review_status;
  const place = jobPlace(job);
  const thanked = job.review_status && job.review_status !== 'nevyzadano';
  const thanks = <>
    <p className={mutedCls}>{!REALIZED_STAGES.some((stage) => stage === job.stage) ? 'Nabídne se po realizaci.'
      : thanked || job.stage !== 'hotovo' ? `Hodnocení: ${reviewLabel}`
        : job.customer_email ? 'Připraveno k odeslání.' : 'Nejde odeslat: klient nemá e-mail.'}</p>
    {job.realized_at && <p className={mutedCls}>Realizováno {fmtDay(job.realized_at, now)} · <EditRealizedButton jobId={job.id} date={job.realized_at} /></p>}
  </>;
  const quickActionCls = 'min-h-16 rounded-2xl bg-white border border-neutral-dark/10 flex items-center justify-center gap-2 text-sm font-bold text-primary-ink';

  return (
    <main data-hide-bottom-nav={true} className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5 py-6 space-y-5 hidden sm:block">
        <JobPager jobId={job.id} />
        {crumbs}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className={titleCls}>{job.title ?? `Zakázka #${job.id}`}</h1>
            <p className={`${mutedCls} mt-1.5`}>{place && <>{place} · </>}<EditJobButton job={job} /></p>
            <div className="mt-2"><Pills job={{ stage: job.stage, waiting: summary?.waiting }} onGray /></div>
          </div>
          {summary && <JobActions job={summary} stay onDetail />}
        </header>
        {maybeBanner}
        <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-5 items-start">
          <section className={`${cardCls} min-w-0 space-y-3.5`}>
            <h2 className={headingCls}>Časová osa</h2>
            <UndoList items={undos} />
            <Timeline items={newestFirst} customerId={job.customer_id} />
          </section>
          <aside className="space-y-3.5 min-w-0">
            <section className={`${cardCls} space-y-3.5`}>
              <h2 className={headingCls}>{quotes.length > 1 ? 'Nabídky' : 'Nabídka'}</h2>
              {offers}
            </section>
            {files.length > 0 && <section className={`${cardCls} space-y-3.5`}>
              <h2 className={headingCls}>Podklady</h2>
              {documents}
            </section>}
            <section className={`${cardCls} space-y-3.5 text-[15px]`}>
              <h2 className={headingCls}>Poděkování a hodnocení</h2>
              {thanks}
            </section>
            <section className={`${cardCls} space-y-3.5 text-[15px] break-words`}>
              <h2 className={headingCls}>Zákazník</h2>
              {customer}
            </section>
            <details className={cardCls} open={Boolean(job.next_step)}>
              <summary className={`${headingCls} cursor-pointer`}>Připomenutí a ruční změna stavu</summary>
              <div className="mt-3.5">{reminder}</div>
            </details>
          </aside>
        </div>
      </div>
      <div className="px-4 pt-4 sm:hidden">
        <div className="mb-4 space-y-3"><JobPager jobId={job.id} />{crumbs}{maybeBanner}</div>
        <MobileJobDetail
          header={<header className="space-y-2">
            <h1 className="text-[26px] font-black uppercase italic leading-tight break-words">{job.customer_name || job.title || `Zakázka #${job.id}`}</h1>
            <p className="text-sm text-neutral-dark/70 break-words">{[job.site_address, job.city].filter(Boolean).join(' · ') || 'Místo neuvedeno'}</p>
            <div className="flex flex-wrap gap-2">
              <Pills job={{ stage: job.stage, waiting: summary?.waiting }} onGray />
              <EditJobButton job={job} />
            </div>
            {summary && <JobActions job={summary} stay onDetail />}
          </header>}
          quickActions={<>
            {job.customer_phone ? <a href={`tel:${job.customer_phone}`} className={quickActionCls}>Zavolat</a> : <button type="button" disabled className={`${quickActionCls} opacity-50`}>Zavolat</button>}
            {job.customer_email ? <a href={`mailto:${job.customer_email}`} className={quickActionCls}>E-mail</a> : <button type="button" disabled className={`${quickActionCls} opacity-50`}>E-mail</button>}
            {quotes[0] ? <Link prefetch={false} href={`/sprava/nabidky?id=${quotes[0].id}&krok=1`} className={quickActionCls}>Nabídka</Link>
              : isQuotesWorkerAvailable() ? <QuoteFromConversation jobId={job.id} hasQuotes={false} action={createQuoteFromConversation} compact />
                : <button type="button" disabled className={`${quickActionCls} opacity-50`}>Nabídka</button>}
          </>}
          nextStep={job.next_step}
          nextStepAt={job.next_step_at ? fmtDateTime(job.next_step_at) : ''}
          nextStepCard={nextStepCard}
          reply={reply}
          canReply={canReply}
          conversation={preview.recent.length ? <Timeline items={preview.recent} customerId={job.customer_id} /> : <p className="text-sm">Zatím žádné zprávy.</p>}
          fullConversation={<><UndoList items={undos} /><Timeline items={timeline} customerId={job.customer_id} /></>}
          conversationSummary={`${messageCountLabel(preview.count)}${preview.lastAt ? ` · poslední ${fmtDateTime(preview.lastAt)}` : ''}`}
          hasMore={preview.hasMore}
          sections={[
            { title: 'Nabídky', summary: quotes[0] ? `${quotes[0].number ?? `Nabídka #${quotes[0].id}`} · ${QUOTE_STATUSES[quotes[0].status as QuoteStatus] ?? quotes[0].status}` : 'Zatím bez nabídky', content: offers },
            { title: 'Podklady', summary: files.length ? `Počet souborů: ${files.length}` : 'Bez podkladů', content: documents },
            { title: 'Klient', summary: [job.customer_email, job.customer_phone].filter(Boolean).join(' · ') || 'Bez kontaktních údajů', content: customer },
            { title: 'Realizace a hodnocení', summary: `${job.realized_at ? `Realizováno ${fmtDateTime(job.realized_at)}` : job.next_step === REALIZATION_STEP ? `Termín ${fmtDateTime(job.next_step_at)}` : 'Nenaplánováno'} · ${reviewLabel}`, content: <>{realization}{reviews}</> },
          ]}
        />
      </div>
    </main>
  );
}
