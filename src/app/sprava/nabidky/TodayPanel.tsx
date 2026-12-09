'use client';

// „Dnes udělat“ (crm/follow-up): komu se ozvat, ruční další kroky s dnešním termínem
// a zprávy čekající na zařazení. Koncept připomínky napíše AI, odešle ho až člověk.

import Link from 'next/link';
import { useState, useTransition, type ReactNode } from 'react';
import { FOLLOW_UP_LABELS, type FollowUp, type NextStep } from '@/lib/quotes/followup';
import { LOST_REASONS } from '@/lib/quotes/pipeline';
import type { FunnelWarning } from '@/lib/quotes/funnel';
import { REVIEW_SOURCE_LABELS, type PendingReviewMatch } from '@/lib/quotes/reviewMatch';
import { DEFAULT_SALUTATION, REALIZATION_STEP, REVIEW_SITES, REVIEW_URLS, normalizeSalutation, reviewEmail, shortUrl, type ReviewRequest } from '@/lib/quotes/reviews';
import { groupTodayItems } from '@/lib/quotes/today';
import { toast } from '../toast';
import { cardCls, fmtDateTime, ghostBtn, headingCls, inputCls, primarySmall } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

type DraftAction = (id: number, kind: string) => Promise<{ ok: true; subject: string; body: string; threaded: boolean } | { ok: false; message: string }>;

const SHOWN = 8;
const taskCardCls = 'rounded-3xl border border-neutral-dark/5 bg-white p-4 space-y-3';
const mobilePrimary = `${primarySmall} !bg-primary !text-neutral-dark flex-1`;

export default function TodayPanel({
  followUps,
  nextSteps,
  toSort,
  sendEnabled,
  draftAction,
  sendAction,
  snoozeAction,
  lostAction,
  nextStepAction,
  reviews,
  reviewsAuto,
  reviewActions,
  funnelWarning,
  reviewMatches,
  matchJobs,
  matchActions,
  mobileQueue = false,
}: {
  mobileQueue?: boolean;
  funnelWarning: FunnelWarning | null;
  followUps: FollowUp[];
  nextSteps: NextStep[];
  /** Hotové zakázky, kterým je čas poděkovat / připomenout hodnocení. */
  reviews: ReviewRequest[];
  reviewsAuto: boolean;
  reviewActions: { send: Action; status: Action; realize: Action; auto: Action };
  /** Nové recenze z workeru s návrhem zakázky – čekají na potvrzení člověkem. */
  reviewMatches: PendingReviewMatch[];
  matchJobs: { jobId: number; label: string }[];
  matchActions: { confirm: Action; reject: Action };
  /** Zprávy ve schránce, které čekají na ruční zařazení. */
  toSort: number;
  sendEnabled: boolean;
  draftAction: DraftAction;
  sendAction: Action;
  snoozeAction: Action;
  lostAction: Action;
  nextStepAction: Action;
}) {
  const [all, setAll] = useState(false);
  const total = followUps.length + nextSteps.length + reviews.length + reviewMatches.length + (toSort ? 1 : 0) + (funnelWarning?.warn ? 1 : 0);
  const [autoFormAction, autoPending] = useToastAction(reviewActions.auto);
  const shown = all ? followUps : followUps.slice(0, SHOWN);
  const groups = mobileQueue ? groupTodayItems({ followUps, nextSteps, reviews, reviewMatches, toSort }) : [];

  return (
    <>
    {mobileQueue && <section className="sprava-today-queue space-y-6 sm:hidden" aria-label="Dnes udělat">
      {groups.length === 0 && <p className={cardCls}>Na dnes nic nezbývá.</p>}
      {groups.map((group) => <section key={group.id} aria-labelledby={`today-${group.id}`}>
        <h2 id={`today-${group.id}`} className={`${headingCls} mb-3`}>{group.label} <span className="text-neutral-dark/60">({group.items.length})</span></h2>
        <ul className="space-y-3 text-sm">
          {group.items.map((item) => {
            switch (item.type) {
              case 'nextStep': return <NextStepRow key={`ns-${item.value.jobId}`} step={item.value} action={nextStepAction} realizeAction={reviewActions.realize} snoozeAction={snoozeAction} mobile />;
              case 'followUp': return <FollowUpRow key={`fu-${item.value.quoteId}`} item={item.value} sendEnabled={sendEnabled} draftAction={draftAction} sendAction={sendAction} snoozeAction={snoozeAction} lostAction={lostAction} mobile />;
              case 'review': return <ReviewRow key={`rv-${item.value.jobId}`} item={item.value} sendAction={reviewActions.send} statusAction={reviewActions.status} snoozeAction={snoozeAction} mobile />;
              case 'reviewMatch': return <ReviewMatchRow key={`rm-${item.value.review.id}`} item={item.value} jobs={matchJobs} confirmAction={matchActions.confirm} rejectAction={matchActions.reject} mobile />;
              case 'inbox': return <li key="inbox" className={taskCardCls}>
                <p><strong>{item.value}</strong> {item.value === 1 ? 'zpráva čeká' : item.value < 5 ? 'zprávy čekají' : 'zpráv čeká'} na zařazení k nabídce.</p>
                <a href="#schranka" className={`${mobilePrimary} inline-flex items-center justify-center`}>Zařadit zprávy</a>
              </li>;
            }
          })}
        </ul>
      </section>)}
      {funnelWarning?.warn && <aside className="rounded-3xl bg-amber-50 p-4 text-sm text-amber-900">
        <p><strong>Pokles poptávek:</strong> poslední ukončený týden {funnelWarning.current}, průměr předchozích čtyř týdnů {funnelWarning.average.toLocaleString('cs-CZ')}.</p>
        <Link prefetch={false} href="/sprava/statistiky" className={`${ghostBtn} mt-2 inline-flex items-center`}>Zobrazit statistiky</Link>
      </aside>}
      <form onSubmit={submitWithoutReset(autoFormAction)} className="space-y-2 text-sm text-neutral-dark/70">
        <input type="hidden" name="on" value={reviewsAuto ? '0' : '1'} />
        <p>Poděkování s prosbou o hodnocení: <strong>{reviewsAuto ? 'odcházejí automaticky' : 'jen po potvrzení'}</strong></p>
        <button type="submit" disabled={autoPending} className={ghostBtn}>{reviewsAuto ? 'Vypnout automatiku' : 'Zapnout automatiku'}</button>
      </form>
    </section>}
    <section className={`${cardCls} ${mobileQueue ? 'hidden sm:block' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={headingCls}>Dnes udělat</h2>
        <span className="text-xs text-neutral-dark/40">{total ? `${total} ${total === 1 ? 'položka' : total < 5 ? 'položky' : 'položek'}` : 'nic nečeká'}</span>
      </div>
      {total === 0 && <p className="text-sm text-neutral-dark/50 mt-2">Všichni klienti mají odpověď a žádná nabídka nečeká na připomínku.</p>}

      <ul className="mt-3 divide-y divide-neutral-light text-sm">
        {funnelWarning?.warn && (
          <li className="py-3 flex flex-wrap items-center justify-between gap-2 text-amber-900 bg-amber-50 rounded-lg px-3">
            <span><strong>Pokles poptávek:</strong> poslední ukončený týden {funnelWarning.current}, průměr předchozích čtyř týdnů {funnelWarning.average.toLocaleString('cs-CZ')}.</span>
            <Link href="/sprava/statistiky" className={ghostBtn}>Zobrazit statistiky</Link>
          </li>
        )}
        {toSort > 0 && (
          <li className="py-3 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{toSort}</strong> {toSort === 1 ? 'zpráva čeká' : toSort < 5 ? 'zprávy čekají' : 'zpráv čeká'} na zařazení k nabídce
            </span>
            <a href="#schranka" className={ghostBtn}>
              Zařadit
            </a>
          </li>
        )}
        {nextSteps.map((s) => (
          <NextStepRow key={`ns-${s.jobId}`} step={s} action={nextStepAction} realizeAction={reviewActions.realize} />
        ))}
        {reviewMatches.map((m) => (
          <ReviewMatchRow key={`rm-${m.review.id}`} item={m} jobs={matchJobs} confirmAction={matchActions.confirm} rejectAction={matchActions.reject} />
        ))}
        {reviews.map((r) => (
          <ReviewRow key={`rv-${r.jobId}`} item={r} sendAction={reviewActions.send} statusAction={reviewActions.status} snoozeAction={snoozeAction} />
        ))}
        {shown.map((f) => (
          <FollowUpRow
            key={`fu-${f.quoteId}`}
            item={f}
            sendEnabled={sendEnabled}
            draftAction={draftAction}
            sendAction={sendAction}
            snoozeAction={snoozeAction}
            lostAction={lostAction}
          />
        ))}
      </ul>
      {followUps.length > SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className={`${ghostBtn} mt-2`}>
          {all ? 'Zobrazit méně' : `Zobrazit všech ${followUps.length} připomínek`}
        </button>
      )}
      <form onSubmit={submitWithoutReset(autoFormAction)} className="mt-4 pt-3 border-t border-neutral-light flex flex-wrap items-center gap-2 text-xs text-neutral-dark/50">
        <input type="hidden" name="on" value={reviewsAuto ? '0' : '1'} />
        <span>
          Poděkování s prosbou o hodnocení: <strong className="text-neutral-dark/70">{reviewsAuto ? 'odcházejí automaticky' : 'jen po potvrzení'}</strong>
        </span>
        <button type="submit" disabled={autoPending} className="font-black uppercase tracking-widest text-primary-ink hover:underline disabled:opacity-40">
          {reviewsAuto ? 'Vypnout automatiku' : 'Zapnout automatiku'}
        </button>
      </form>
    </section>
    </>
  );
}

function SnoozeButton({ jobId, action }: { jobId: number; action: Action }) {
  const [formAction, pending] = useToastAction(action);
  return <form onSubmit={submitWithoutReset(formAction)}>
    <input type="hidden" name="job_id" value={jobId} />
    <button type="submit" disabled={pending} className={ghostBtn} title="Připomenout znovu za týden">Za týden</button>
  </form>;
}

function SecondaryActions({ mobile, children }: { mobile: boolean; children: ReactNode }) {
  return mobile ? <details className="w-full">
    <summary className="flex cursor-pointer items-center text-xs font-bold text-neutral-dark/70">Další možnosti</summary>
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </details> : <>{children}</>;
}

function NextStepRow({ step, action, realizeAction, snoozeAction, mobile = false }: { step: NextStep; action: Action; realizeAction: Action; snoozeAction?: Action; mobile?: boolean }) {
  const [formAction, pending] = useToastAction(action);
  const [realizeFormAction, realizing] = useToastAction(realizeAction);
  const isRealization = step.nextStep === REALIZATION_STEP;
  return (
    <li className={mobile ? taskCardCls : 'py-3 flex flex-wrap items-center justify-between gap-2'}>
      {mobile ? <div>
        <Link prefetch={false} href={`/sprava/zakazky/${step.jobId}`} className="font-bold hover:underline">{step.customerName ?? 'Bez klienta'}</Link>
        <p>{step.nextStep}</p>
        <p className="text-xs text-neutral-dark/60">{step.title} · termín {fmtDateTime(step.nextStepAt)}</p>
      </div> : <div>
        <span className="text-[10px] font-black uppercase tracking-widest text-primary-ink mr-2">Další krok</span>
        <strong>{step.nextStep}</strong>
        <span className="block text-xs text-neutral-dark/50">
          {[step.customerName, step.title].filter(Boolean).join(' · ')} · termín {fmtDateTime(step.nextStepAt)}
        </span>
      </div>}
      <div className={`flex items-center gap-2 ${mobile ? 'flex-wrap' : ''}`}>
        {step.quoteId && !mobile && (
          <Link prefetch={false} href={`/sprava/nabidky?id=${step.quoteId}`} className={ghostBtn}>
            Nabídka
          </Link>
        )}
        {isRealization ? (
          <form onSubmit={submitWithoutReset(realizeFormAction)} className={`flex items-center gap-2 ${mobile ? 'w-full flex-wrap' : ''}`}>
            <input type="hidden" name="job_id" value={step.jobId} />
            <input type="date" name="realized_at" aria-label="Datum realizace" defaultValue={new Date().toISOString().slice(0, 10)} className={`${inputCls} !w-auto !py-1.5 text-sm`} />
            <button type="submit" disabled={realizing} className={mobile ? mobilePrimary : primarySmall}>
              Potvrdit realizaci
            </button>
          </form>
        ) : (
          <form onSubmit={submitWithoutReset(formAction)} className={mobile ? 'flex flex-1' : undefined}>
            <input type="hidden" name="job_id" value={step.jobId} />
            <input type="hidden" name="next_step" value="" />
            <button type="submit" disabled={pending} className={mobile ? mobilePrimary : primarySmall}>
              Hotovo
            </button>
          </form>
        )}
        {mobile && snoozeAction && <SnoozeButton jobId={step.jobId} action={snoozeAction} />}
      </div>
    </li>
  );
}

function FollowUpRow({
  item,
  sendEnabled,
  draftAction,
  sendAction,
  snoozeAction,
  lostAction,
  mobile = false,
}: {
  item: FollowUp;
  sendEnabled: boolean;
  draftAction: DraftAction;
  sendAction: Action;
  snoozeAction: Action;
  lostAction: Action;
  mobile?: boolean;
}) {
  const [draft, setDraft] = useState<{ subject: string; body: string; threaded: boolean } | null>(null);
  const [drafting, startDrafting] = useTransition();
  const [losing, setLosing] = useState(item.kind === 'ztraceno' && !mobile);
  const [sendFormAction, sending] = useToastAction(sendAction, () => setDraft(null));
  const [snoozeFormAction, snoozing] = useToastAction(snoozeAction);
  const [lostFormAction, markingLost] = useToastAction(lostAction);
  const sendable = item.kind !== 'ztraceno';

  const writeDraft = () =>
    startDrafting(async () => {
      const res = await draftAction(item.quoteId, item.kind);
      if (res.ok) setDraft({ subject: res.subject, body: res.body, threaded: res.threaded });
      else toast(res.message, 'error');
    });

  return (
    <li className={mobile ? taskCardCls : 'py-3 space-y-2'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className={`text-[10px] font-black uppercase tracking-widest mr-2 ${item.kind === 'ztraceno' ? 'text-red-700' : 'text-amber-700'}`}>
            {FOLLOW_UP_LABELS[item.kind]}
          </span>
          <Link prefetch={false} href={`/sprava/nabidky?id=${item.quoteId}`} className="font-bold hover:underline">
            {item.clientName}
          </Link>
          <span className="block text-xs text-neutral-dark/50">
            {[item.number, item.place].filter(Boolean).join(' · ')}
            {item.number || item.place ? ' · ' : ''}
            {item.status === 'odeslano' ? 'nabídka odeslána' : 'čeká na údaje'}, bez reakce {item.days} {item.days === 1 ? 'den' : item.days < 5 ? 'dny' : 'dní'}
            {item.kind === 'podklady' && item.missing.length > 0 && ` · chybí: ${item.missing.join(', ')}`}
            {!item.clientEmail && ' · bez e-mailu – zavolejte'}
          </span>
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${mobile ? 'w-full' : ''}`}>
          {sendable && item.clientEmail && !draft && (
            <button type="button" onClick={writeDraft} disabled={drafting} className={mobile ? mobilePrimary : primarySmall}>
              {drafting ? 'Píšu…' : 'Napsat koncept'}
            </button>
          )}
          {mobile && !sendable && !losing && <button type="button" className={mobilePrimary} onClick={() => setLosing(true)}>Posoudit ztrátu</button>}
          {item.jobId && (
            <form onSubmit={submitWithoutReset(snoozeFormAction)}>
              <input type="hidden" name="job_id" value={item.jobId} />
              <button type="submit" disabled={snoozing} className={ghostBtn} title="Připomenout znovu za týden">
                {mobile ? 'Za týden' : 'Odložit'}
              </button>
            </form>
          )}
          {mobile && sendable && !item.clientEmail && <Link prefetch={false} href={item.jobId ? `/sprava/zakazky/${item.jobId}` : `/sprava/nabidky?id=${item.quoteId}`} className={`${mobilePrimary} inline-flex items-center justify-center`}>Otevřít kontakt</Link>}
          {!losing && (!mobile || sendable) && <SecondaryActions mobile={mobile}>
            <button type="button" onClick={() => setLosing(true)} className={ghostBtn}>
              Ztraceno
            </button>
          </SecondaryActions>}
        </div>
      </div>

      {losing && (
        <form onSubmit={submitWithoutReset(lostFormAction)} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={item.quoteId} />
          <select name="reason" required aria-label="Důvod ztráty" defaultValue={item.kind === 'ztraceno' ? 'bez_odpovedi' : ''} className={`${inputCls} !w-auto !py-1.5 text-sm`}>
            <option value="">Důvod ztráty…</option>
            {Object.entries(LOST_REASONS).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" disabled={markingLost} className="text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-red-100 text-red-800 hover:bg-red-200 disabled:opacity-50">
            Označit jako ztracené
          </button>
          {item.kind !== 'ztraceno' && (
            <button type="button" onClick={() => setLosing(false)} className={ghostBtn}>
              Zrušit
            </button>
          )}
        </form>
      )}

      {draft && (
        <form onSubmit={submitWithoutReset(sendFormAction)} className="space-y-2 rounded-2xl bg-neutral-light p-3">
          <input type="hidden" name="id" value={item.quoteId} />
          <input type="hidden" name="kind" value={item.kind} />
          <input name="subject" defaultValue={draft.subject} className={`${inputCls} !py-1.5 text-sm`} maxLength={200} required />
          <textarea name="body" defaultValue={draft.body} rows={9} className={`${inputCls} text-sm font-normal`} required />
          <p className="text-xs text-neutral-dark/50">
            Komu: {item.clientEmail}
            {draft.threaded ? ' · odpověď ve vlákně poslední zprávy' : ' · nové vlákno (původní zpráva není ve schránce)'}
          </p>
          <div className="flex flex-wrap gap-2">
            {sendEnabled && (
              <button type="submit" name="mode" value="send" disabled={sending} className={primarySmall}>
                {sending ? 'Odesílám…' : 'Odeslat'}
              </button>
            )}
            <button type="submit" name="mode" value="draft" disabled={sending} className={ghostBtn}>
              Uložit do schránky jako koncept
            </button>
            <button type="button" onClick={() => setDraft(null)} className={ghostBtn}>
              Zahodit
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function ReviewRow({ item, sendAction, statusAction, snoozeAction, mobile = false }: { item: ReviewRequest; sendAction: Action; statusAction: Action; snoozeAction: Action; mobile?: boolean }) {
  const [sendFormAction, sending] = useToastAction(sendAction);
  const [statusFormAction, settingStatus] = useToastAction(statusAction);
  const [snoozeFormAction, snoozing] = useToastAction(snoozeAction);
  const [salutation, setSalutation] = useState(item.salutation ?? DEFAULT_SALUTATION);
  const [reviewOpen, setReviewOpen] = useState(false);
  const salutationOk = normalizeSalutation(salutation) !== null;
  const preview = reviewEmail(salutation, item.attempt);
  const stop = (status: string, label: string) => (
    <form onSubmit={submitWithoutReset(statusFormAction)}>
      <input type="hidden" name="job_id" value={item.jobId} />
      <input type="hidden" name="review_status" value={status} />
      <button type="submit" disabled={settingStatus} className={ghostBtn}>
        {label}
      </button>
    </form>
  );
  return (
    <li className={mobile ? taskCardCls : 'py-3 space-y-2'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest mr-2 text-emerald-700">
            {item.attempt > 1 ? 'Připomenout hodnocení' : 'Poděkovat a požádat o hodnocení'}
          </span>
          {item.quoteId ? (
            <Link prefetch={false} href={`/sprava/nabidky?id=${item.quoteId}`} className="font-bold hover:underline">
              {item.customerName}
            </Link>
          ) : (
            <strong>{item.customerName}</strong>
          )}
          <span className="block text-xs text-neutral-dark/50">
            {[item.title, `realizace ${fmtDate(item.realizedAt)}`].filter(Boolean).join(' · ')}
            {item.lastSentAt && ` · poděkování ${fmtDate(item.lastSentAt)}`} · {item.email}
          </span>
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${mobile ? 'w-full' : ''}`}>
          {mobile && !reviewOpen ? <button type="button" className={mobilePrimary} onClick={() => setReviewOpen(true)}>Zkontrolovat a poslat</button> : <form onSubmit={submitWithoutReset(sendFormAction)} className={mobile ? 'flex flex-1' : undefined}>
            <input type="hidden" name="job_id" value={item.jobId} />
            <input type="hidden" name="salutation" value={salutation} />
            <button type="submit" disabled={sending || !salutationOk} className={mobile ? mobilePrimary : primarySmall}>
              {sending ? 'Odesílám…' : 'Odeslat'}
            </button>
          </form>}
          <form onSubmit={submitWithoutReset(snoozeFormAction)}>
            <input type="hidden" name="job_id" value={item.jobId} />
            <button type="submit" disabled={snoozing} className={ghostBtn} title="Připomenout znovu za týden">
              {mobile ? 'Za týden' : 'Odložit'}
            </button>
          </form>
          <SecondaryActions mobile={mobile}>
            {stop('napsano', 'Už hodnotil')}
            {stop('reklamace', 'Reklamace')}
            {stop('odmitl', 'Neposílat')}
          </SecondaryActions>
        </div>
      </div>
      {(!mobile || reviewOpen) && <>
      <label className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-neutral-dark/50">Oslovení</span>
        <input
          value={salutation}
          onChange={(e) => setSalutation(e.target.value)}
          maxLength={80}
          className={`${inputCls} !w-auto min-w-[16rem] !py-1 text-sm ${salutationOk ? '' : '!border-red-300'}`}
          aria-invalid={!salutationOk}
        />
        <span className="text-neutral-dark/40">{salutationOk ? (item.salutation ? 'navrhla AI, jde upravit' : 'AI nenavrhla – upravte ručně') : 'musí začínat „Dobrý den“'}</span>
      </label>
      <details className="text-xs" open={mobile ? true : undefined}>
        <summary className="cursor-pointer text-neutral-dark/50">Náhled e-mailu: {preview.subject}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {REVIEW_SITES.map((site) => (
            <CopyLink key={site.key} label={site.label} url={REVIEW_URLS[site.key]} />
          ))}
        </div>
        {/* E-mail je z naší šablony; sandbox bez skriptů, odkazy se otevřou v novém okně. */}
        <iframe title={`Náhled: ${preview.subject}`} srcDoc={`<base target="_blank">${preview.html}`} sandbox="allow-popups allow-popups-to-escape-sandbox" className="mt-2 w-full h-[560px] rounded-2xl border border-neutral-light bg-white" />
      </details>
      </>}
    </li>
  );
}

function ReviewMatchRow({
  item,
  jobs,
  confirmAction,
  rejectAction,
  mobile = false,
}: {
  item: PendingReviewMatch;
  jobs: { jobId: number; label: string }[];
  confirmAction: Action;
  rejectAction: Action;
  mobile?: boolean;
}) {
  const { review, suggestion } = item;
  const [confirmFormAction, confirming] = useToastAction(confirmAction);
  const [rejectFormAction, rejecting] = useToastAction(rejectAction);
  const [picking, setPicking] = useState(false);
  const [jobId, setJobId] = useState(String(suggestion.jobId));
  const fields = (
    <>
      <input type="hidden" name="review_id" value={review.id} />
      <input type="hidden" name="review_source" value={review.source} />
      <input type="hidden" name="review_author" value={review.author} />
      <input type="hidden" name="review_rating" value={review.rating} />
      <input type="hidden" name="review_date" value={review.date} />
    </>
  );
  const options = jobs.some((j) => j.jobId === suggestion.jobId)
    ? jobs
    : [{ jobId: suggestion.jobId, label: suggestion.customerName }, ...jobs];
  return (
    <li className={mobile ? taskCardCls : 'py-3 space-y-2'}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest mr-2 text-sky-700">Nová recenze – spárovat?</span>
          <strong>{review.author}</strong>{' '}
          <span className="text-amber-500" aria-label={`${review.rating} z 5 hvězdiček`}>
            {'★'.repeat(review.rating)}
            <span className="text-neutral-dark/20">{'★'.repeat(5 - review.rating)}</span>
          </span>
          <span className="block text-xs text-neutral-dark/50">
            {REVIEW_SOURCE_LABELS[review.source]} · {fmtDate(review.date)} · návrh: <strong className="text-neutral-dark/70">{suggestion.customerName}</strong>
            {suggestion.title && ` · ${suggestion.title}`}
            {suggestion.realizedAt && ` · realizace ${fmtDate(suggestion.realizedAt)}`} · {suggestion.reason}
          </span>
          {review.text && <p className="text-xs text-neutral-dark/60 mt-1 line-clamp-2">„{review.text}“</p>}
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${mobile ? 'w-full' : ''}`}>
          {!picking && (
            <form onSubmit={submitWithoutReset(confirmFormAction)}>
              {fields}
              <input type="hidden" name="job_id" value={suggestion.jobId} />
              <button type="submit" disabled={confirming} className={mobile ? mobilePrimary : primarySmall}>
                Potvrdit
              </button>
            </form>
          )}
          <SecondaryActions mobile={mobile}>
          <button type="button" onClick={() => setPicking((v) => !v)} className={ghostBtn}>
            {picking ? 'Zpět na návrh' : 'Jiná zakázka'}
          </button>
          <form onSubmit={submitWithoutReset(rejectFormAction)}>
            {fields}
            <button type="submit" disabled={rejecting} className={ghostBtn}>
              Není od zákazníka
            </button>
          </form>
          </SecondaryActions>
        </div>
      </div>
      {picking && (
        <form onSubmit={submitWithoutReset(confirmFormAction)} className="flex flex-wrap items-center gap-2">
          {fields}
          <select name="job_id" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Zakázka k recenzi" className={`${inputCls} !w-auto max-w-full !py-1.5 text-sm`}>
            {options.map((j) => (
              <option key={j.jobId} value={j.jobId}>
                {j.label}
              </option>
            ))}
          </select>
          <button type="submit" disabled={confirming} className={primarySmall}>
            Spárovat s vybranou
          </button>
        </form>
      )}
    </li>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
}

/** Odkaz na portál s hodnocením + tlačítko (ikonka) na zkopírování – pro kontrolu, kam e-mail vede. */
function CopyLink({ label, url }: { label: string; url: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast(`Odkaz na ${label} zkopírován.`, 'success');
    } catch {
      toast('Kopírování se nepovedlo – odkaz otevřete a zkopírujte z adresního řádku.', 'error');
    }
  };
  return (
    <span className="inline-flex items-center gap-1 rounded-lg bg-neutral-light px-2 py-1">
      <a href={url} target="_blank" rel="noopener noreferrer" className="font-bold text-primary-ink hover:underline" title={url}>
        {label}
      </a>
      <span className="text-neutral-dark/40 max-w-[12rem] truncate">{shortUrl(url)}</span>
      <button type="button" onClick={copy} title={`Zkopírovat odkaz na ${label}`} aria-label={`Zkopírovat odkaz na ${label}`} className="p-1 rounded hover:bg-white text-neutral-dark/60 hover:text-neutral-dark">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      </button>
    </span>
  );
}
