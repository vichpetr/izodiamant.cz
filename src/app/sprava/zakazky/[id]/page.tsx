import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDB } from '@/lib/db';
import { isMailerAvailable } from '@/lib/mailer';
import { latestIncoming, replyHeaders } from '@/lib/quotes/conversation';
import { getJobDetail } from '@/lib/quotes/jobDetail';
import { stageLabel } from '@/lib/quotes/pipeline';
import { REALIZATION_STEP, REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { waitingForUs } from '@/lib/quotes/timeline';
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

export const metadata: Metadata = { title: 'Detail zakázky', robots: { index: false, follow: false } };

const TYPE_LABELS = { incoming: 'Příchozí', outgoing: 'Odchozí', internal: 'Interní', event: 'Událost' };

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
  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/zakazky" email={email} />
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <Link href={nova ? '/sprava/zakazky' : '/sprava/nabidky'} className="text-sm text-primary-ink hover:underline">{nova ? '← Zakázky' : '← Nabídky'}</Link>
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-black uppercase italic">{job.title ?? `Zakázka #${job.id}`}</h1>
          <span className="rounded-full bg-white px-3 py-1 text-sm font-bold">{stageLabel(job.stage)}</span>
          {waitingForUs(last) && <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900">Čeká na nás</span>}
          <p className="w-full text-sm">{[job.site_address, job.city].filter(Boolean).join(' · ')}</p>
        </header>
        <NextStepCard jobId={job.id} nextStep={job.next_step} nextStepAt={job.next_step_at} lostReason={job.lost_reason} stage={job.stage} realizedAt={job.realized_at} reviewStatus={job.review_status} action={saveNextStep} acceptAction={acceptJob} realizeAction={realizeJob} stageAction={changeStage} />
        <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-6 items-start">
          <section className={`${cardCls} min-w-0 space-y-5`}>
            <h2 className={headingCls}>Časová osa konverzace</h2>
            {timeline.length === 0 ? <p className="text-sm">Zatím žádné zprávy ani události.</p> : <ol className="space-y-4">
              {timeline.map((item) => (
                <li key={item.key} className={`rounded-2xl border p-4 ${item.type === 'incoming' ? 'border-amber-200 bg-amber-50/50' : 'border-neutral-light'}`}>
                  <div className="flex flex-wrap justify-between gap-2 text-xs text-neutral-dark/60"><span>{TYPE_LABELS[item.type]} · {item.label}</span><time dateTime={item.at}>{fmtDateTime(item.at)}</time></div>
                  {item.message?.subject && <h3 className="font-bold mt-2 break-words">{item.message.subject}</h3>}
                  {item.message && <p className="text-xs text-neutral-dark/60 mt-1 break-words">{item.message.direction === 'in' ? `Od: ${item.message.from_name ?? ''} ${item.message.from_email ?? ''}` : `Komu: ${item.message.to_email ?? '—'}`}</p>}
                  <p className="whitespace-pre-wrap break-words text-sm mt-2">{item.text || 'Text zprávy není uložen.'}</p>
                  {item.message?.status === 'error' && <p className="text-sm text-red-800 mt-2">Neodesláno / chyba: {item.message.error ?? 'Neznámá chyba'}</p>}
                  {item.actor && <p className="text-xs text-neutral-dark/50 mt-2">{item.actor}</p>}
                </li>
              ))}
            </ol>}
            {incoming?.from_email && isMailerAvailable() ? <ReplyForm key={incoming.id} jobId={job.id} incomingId={incoming.id} to={incoming.from_email} subject={replyHeaders(incoming).subject} action={replyAction} /> : <p className="text-sm text-neutral-dark/60">{!incoming?.from_email ? 'Pro odpověď je potřeba příchozí zpráva s e-mailem odesílatele.' : 'E-mailová služba nyní není dostupná.'}</p>}
          </section>
          <aside className="space-y-6 min-w-0">
            <section className={`${cardCls} space-y-3`}>
              <h2 className={headingCls}>Nabídky</h2>
              {isQuotesWorkerAvailable() && <QuoteFromConversation jobId={job.id} hasQuotes={quotes.length > 0} action={createQuoteFromConversation} />}
              {quotes.length === 0 ? <p className="text-sm">Zakázka zatím nemá nabídku.</p> : <ul className="space-y-2 text-sm">{quotes.map((quote) => <li key={quote.id}><Link prefetch={false} className="text-primary-ink font-bold hover:underline" href={`/sprava/nabidky?id=${quote.id}&krok=1`}>{quote.number ?? `Nabídka #${quote.id}`}</Link><p>{QUOTE_STATUSES[quote.status as QuoteStatus] ?? quote.status} · {fmtDateTime(quote.created_at)}</p></li>)}</ul>}
            </section>
            <section className={`${cardCls} space-y-3`}>
              <h2 className={headingCls}>Podklady</h2>
              {files.length === 0 ? <p className="text-sm">Bez podkladů.</p> : <ul className="space-y-2 text-sm">{files.map((file) => <li key={file.r2_key}><a className="text-primary-ink hover:underline break-words" href={fileUrl(file.r2_key)}>{file.filename}</a><p className="text-xs text-neutral-dark/60">{file.source === 'mail' ? 'Příloha e-mailu' : 'Podklad nabídky'} · {Math.ceil(file.size / 1024)} kB</p></li>)}</ul>}
            </section>
            <section className={`${cardCls} space-y-3 text-sm break-words`}>
              <h2 className={headingCls}>Klient</h2>
              {job.customer_id ? <Link className="font-bold text-primary-ink hover:underline" href={`/sprava/zakaznici/${job.customer_id}`}>{job.customer_name ?? 'Detail zákazníka'}</Link> : <p>Bez přiřazeného zákazníka.</p>}
              <p>{job.customer_email ?? 'Bez e-mailu'}</p><p>{job.customer_phone ?? 'Bez telefonu'}</p>
            </section>
            <section className={`${cardCls} space-y-3 text-sm`}>
              <h2 className={headingCls}>Realizace</h2>
              <p>Termín: {job.next_step === REALIZATION_STEP ? fmtDateTime(job.next_step_at) : 'nenaplánováno'}</p>
              <p>Realizováno: {job.realized_at ? fmtDateTime(job.realized_at) : 'zatím nepotvrzeno'}</p>
            </section>
            <section className={`${cardCls} space-y-3 text-sm`}>
              <h2 className={headingCls}>Hodnocení</h2>
              <p>{REVIEW_STATUS_LABELS[(job.review_status ?? 'nevyzadano') as ReviewStatus] ?? job.review_status}</p>
              <p>Odkazy na hodnocení:</p>
              <ul>{Object.entries(reviewUrls).map(([site, url]) => <li key={site}><a className="text-primary-ink hover:underline" href={url} target="_blank" rel="noopener noreferrer">{site === 'google' ? 'Google' : site === 'firmy' ? 'Firmy.cz' : 'Facebook'}</a></li>)}</ul>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
