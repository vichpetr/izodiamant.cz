import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { isMailerAvailable } from '@/lib/mailer';
import { latestIncoming, replyHeaders } from '@/lib/quotes/conversation';
import { getJobDetail } from '@/lib/quotes/jobDetail';
import { conversationPreview, messageCountLabel } from '@/lib/quotes/mobileDetail';
import { stageLabel } from '@/lib/quotes/pipeline';
import { REALIZATION_STEP, REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { waitingForUs, type TimelineItem } from '@/lib/quotes/timeline';
import { reviewUrls } from '@/lib/thankYouEmail';
import { isQuotesWorkerAvailable } from '@/lib/quotesWorker';
import SpravaNav from '../../SpravaNav';
import { uiFlag } from '../../uiFlag';
import NextStepCard from '../../nabidky/NextStepCard';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';
import { cardCls, fileUrl, fmtDateTime, headingCls } from '../../nabidky/ui';
import { acceptJob, changeStage, createQuoteFromConversation, realizeJob, replyAction, saveNextStep } from '../actions';
import { requireAdmin } from '../auth';
import ReplyForm from '../ReplyForm';
import QuoteFromConversation from '../QuoteFromConversation';
import MobileJobDetail from '../MobileJobDetail';

export const metadata: Metadata = { title: 'Detail zakázky', robots: { index: false, follow: false } };

const TYPE_LABELS = { incoming: 'Příchozí', outgoing: 'Odchozí', internal: 'Interní', event: 'Událost' };

function renderTimeline(items: readonly TimelineItem[]) {
  return items.length === 0 ? <p className="text-sm">Zatím žádné zprávy ani události.</p> : <ol className="space-y-4">
    {items.map((item) => (
      <li key={item.key} className={`rounded-2xl border p-4 ${item.type === 'incoming' ? 'border-amber-200 bg-amber-50/50' : 'border-neutral-light'}`}>
        <div className="flex flex-wrap justify-between gap-2 text-xs text-neutral-dark/60"><span>{TYPE_LABELS[item.type]} · {item.label}</span><time dateTime={item.at}>{fmtDateTime(item.at)}</time></div>
        {item.message?.subject && <h3 className="font-bold mt-2 break-words">{item.message.subject}</h3>}
        {item.message && <p className="text-xs text-neutral-dark/60 mt-1 break-words">{item.message.direction === 'in' ? `Od: ${item.message.from_name ?? ''} ${item.message.from_email ?? ''}` : `Komu: ${item.message.to_email ?? '—'}`}</p>}
        <p className="whitespace-pre-wrap break-words text-sm mt-2">{item.text || 'Text zprávy není uložen.'}</p>
        {item.message?.status === 'error' && <p className="text-sm text-red-800 mt-2">Neodesláno / chyba: {item.message.error ?? 'Neznámá chyba'}</p>}
        {item.actor && <p className="text-xs text-neutral-dark/50 mt-2">{item.actor}</p>}
      </li>
    ))}
  </ol>;
}

export default async function ZakazkaPage({ params }: { params: Promise<{ id: string }> }) {
  const email = await requireAdmin(true);
  const { id } = await params;
  const jobId = Number(id);
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(jobId) || jobId <= 0) notFound();
  const db = getDB();
  if (!db) return <main className="min-h-screen bg-neutral-light"><SpravaNav active="/sprava/zakazky" email={email} /><p className="p-6">Databáze není připojená. Zakázku nyní nelze načíst.</p></main>;
  const detail = await getJobDetail(db, jobId);
  if (!detail) notFound();
  const { job, timeline, quotes, files } = detail;
  const [incoming, nova] = await Promise.all([latestIncoming(db, jobId), uiFlag(email, 'novaSprava')]);
  const last = timeline.filter((item) => item.message?.status === 'ok' && item.message.kind !== 'koncept' && ['incoming', 'outgoing'].includes(item.type)).at(-1)?.message ?? null;

  const preview = conversationPreview(timeline);
  const canReply = Boolean(incoming?.from_email && isMailerAvailable());
  const nextStepCard = <NextStepCard jobId={job.id} nextStep={job.next_step} nextStepAt={job.next_step_at} lostReason={job.lost_reason} stage={job.stage} realizedAt={job.realized_at} reviewStatus={job.review_status} action={saveNextStep} acceptAction={acceptJob} realizeAction={realizeJob} stageAction={changeStage} />;
  const reply = incoming?.from_email && isMailerAvailable() ? <ReplyForm key={incoming.id} jobId={job.id} incomingId={incoming.id} to={incoming.from_email} subject={replyHeaders(incoming).subject} action={replyAction} /> : <p className="text-sm text-neutral-dark/60">{!incoming?.from_email ? 'Pro odpověď je potřeba příchozí zpráva s e-mailem odesílatele.' : 'E-mailová služba nyní není dostupná.'}</p>;
  const offers = <>
    {isQuotesWorkerAvailable() && <QuoteFromConversation jobId={job.id} hasQuotes={quotes.length > 0} action={createQuoteFromConversation} />}
    {quotes.length === 0 ? <p className="text-sm">Zakázka zatím nemá nabídku.</p> : <ul className="space-y-2 text-sm">{quotes.map((quote) => <li key={quote.id}><Link prefetch={false} className="text-primary-ink font-bold hover:underline" href={`/sprava/nabidky?id=${quote.id}&krok=1`}>{quote.number ?? `Nabídka #${quote.id}`}</Link><p>{QUOTE_STATUSES[quote.status as QuoteStatus] ?? quote.status} · {fmtDateTime(quote.created_at)}</p></li>)}</ul>}
  </>;
  const documents = <>
    {files.length === 0 ? <p className="text-sm">Bez podkladů.</p> : <ul className="space-y-2 text-sm">{files.map((file) => <li key={file.r2_key}><a className="text-primary-ink hover:underline break-words" href={fileUrl(file.r2_key)}>{file.filename}</a><p className="text-xs text-neutral-dark/60">{file.source === 'mail' ? 'Příloha e-mailu' : 'Podklad nabídky'} · {Math.ceil(file.size / 1024)} kB</p></li>)}</ul>}
  </>;
  const customer = <>
    {job.customer_id ? <Link prefetch={false} className="font-bold text-primary-ink hover:underline" href={`/sprava/zakaznici/${job.customer_id}`}>{job.customer_name ?? 'Detail zákazníka'}</Link> : <p>Bez přiřazeného zákazníka.</p>}
    <p>{job.customer_email ?? 'Bez e-mailu'}</p><p>{job.customer_phone ?? 'Bez telefonu'}</p>
  </>;
  const realization = <>
    <p>Termín: {job.next_step === REALIZATION_STEP ? fmtDateTime(job.next_step_at) : 'nenaplánováno'}</p>
    <p>Realizováno: {job.realized_at ? fmtDateTime(job.realized_at) : 'zatím nepotvrzeno'}</p>
  </>;
  const reviews = <>
    <p>{REVIEW_STATUS_LABELS[(job.review_status ?? 'nevyzadano') as ReviewStatus] ?? job.review_status}</p>
    <p>Odkazy na hodnocení:</p>
    <ul>{Object.entries(reviewUrls).map(([site, url]) => <li key={site}><a className="text-primary-ink hover:underline" href={url} target="_blank" rel="noopener noreferrer">{site === 'google' ? 'Google' : site === 'firmy' ? 'Firmy.cz' : 'Facebook'}</a></li>)}</ul>
  </>;
  const reviewLabel = REVIEW_STATUS_LABELS[(job.review_status ?? 'nevyzadano') as ReviewStatus] ?? job.review_status;
  const quickActionCls = 'min-h-16 rounded-2xl bg-white border border-neutral-dark/10 flex items-center justify-center gap-2 text-sm font-bold text-primary-ink';

  return (
    <main data-hide-bottom-nav={nova ? true : undefined} className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className={`max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-6 ${nova ? 'hidden sm:block' : ''}`}>
        <Link prefetch={false} href={nova ? '/sprava/zakazky' : '/sprava/nabidky'} className="text-sm text-primary-ink hover:underline">{nova ? '← Zakázky' : '← Nabídky'}</Link>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-black uppercase italic">{job.title ?? `Zakázka #${job.id}`}</h1>
          <span className="rounded-full bg-white px-3 py-1 text-sm font-bold">{stageLabel(job.stage)}</span>
          {waitingForUs(last) && <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">Čeká na nás</span>}
          <p className="w-full text-sm">{[job.site_address, job.city].filter(Boolean).join(' · ')}</p>
        </header>
        {nextStepCard}
        <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6 items-start">
          <section className={`${cardCls} min-w-0 space-y-5`}>
            <h2 className={headingCls}>Časová osa konverzace</h2>
            {renderTimeline(timeline)}
            {reply}
          </section>
          <aside className="space-y-6 min-w-0">
            <section className={`${cardCls} space-y-3`}>
              <h2 className={headingCls}>Nabídky</h2>
              {offers}
            </section>
            <section className={`${cardCls} space-y-3`}>
              <h2 className={headingCls}>Podklady</h2>
              {documents}
            </section>
            <section className={`${cardCls} space-y-3 text-sm break-words`}>
              <h2 className={headingCls}>Klient</h2>
              {customer}
            </section>
            <section className={`${cardCls} space-y-3 text-sm`}>
              <h2 className={headingCls}>Realizace</h2>
              {realization}
            </section>
            <section className={`${cardCls} space-y-3 text-sm`}>
              <h2 className={headingCls}>Hodnocení</h2>
              {reviews}
            </section>
          </aside>
        </div>
      </div>
      {nova && <div className="px-4 pt-4 sm:hidden">
        <Link prefetch={false} href="/sprava/zakazky" className="inline-flex min-h-11 items-center mb-4 text-sm text-primary-ink hover:underline">← Zakázky</Link>
        <MobileJobDetail
          header={<header className="space-y-2">
            <h1 className="text-2xl font-black uppercase italic break-words">{job.customer_name || job.title || `Zakázka #${job.id}`}</h1>
            <p className="text-sm text-neutral-dark/70 break-words">{[job.site_address, job.city].filter(Boolean).join(' · ') || 'Místo neuvedeno'}</p>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-full bg-white px-3 py-1 text-sm font-bold">{stageLabel(job.stage)}</span>
              {waitingForUs(last) && <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">Čeká na nás</span>}
            </div>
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
          conversation={preview.recent.length ? renderTimeline(preview.recent) : <p className="text-sm">Zatím žádné zprávy.</p>}
          fullConversation={renderTimeline(timeline)}
          conversationSummary={`${messageCountLabel(preview.count)}${preview.lastAt ? ` · poslední ${fmtDateTime(preview.lastAt)}` : ''}`}
          hasMore={preview.hasMore}
          sections={[
            { title: 'Nabídky', summary: quotes[0] ? `${quotes[0].number ?? `Nabídka #${quotes[0].id}`} · ${QUOTE_STATUSES[quotes[0].status as QuoteStatus] ?? quotes[0].status}` : 'Zatím bez nabídky', content: offers },
            { title: 'Podklady', summary: files.length ? `Počet souborů: ${files.length}` : 'Bez podkladů', content: documents },
            { title: 'Klient', summary: [job.customer_email, job.customer_phone].filter(Boolean).join(' · ') || 'Bez kontaktních údajů', content: customer },
            { title: 'Realizace a hodnocení', summary: `${job.realized_at ? `Realizováno ${fmtDateTime(job.realized_at)}` : job.next_step === REALIZATION_STEP ? `Termín ${fmtDateTime(job.next_step_at)}` : 'Nenaplánováno'} · ${reviewLabel}`, content: <>{realization}{reviews}</> },
          ]}
        />
      </div>}
    </main>
  );
}
