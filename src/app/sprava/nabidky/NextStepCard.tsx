'use client';

// Zakázka u nabídky: stav (Přijato → Naplánováno → Realizováno, crm/realizace-a-hodnoceni)
// a další krok + termín (crm/follow-up). S termínem v budoucnosti se zakázce zároveň
// nepřipomínají automatické připomínky; v den termínu se krok ukáže v „Dnes udělat“.

import { REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { cardCls, headingCls, inputCls, primarySmall, ghostBtn } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

const STAGE_LABELS: Record<string, string> = {
  poptavka: 'Poptávka',
  podklady: 'Čeká na podklady',
  nabidka: 'Nabídka',
  odeslano: 'Nabídka odeslána',
  prijato: 'Přijato',
  realizace: 'Naplánováno',
  hotovo: 'Realizováno',
  hodnoceni: 'Realizováno',
  odmitnuto: 'Ztraceno',
  dotaz: 'Dotaz',
};

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
};

export default function NextStepCard({
  jobId,
  nextStep,
  nextStepAt,
  lostReason,
  action,
  stage,
  realizedAt,
  reviewStatus,
  acceptAction,
  realizeAction,
}: {
  jobId: number;
  nextStep: string | null;
  nextStepAt: string | null;
  lostReason: string | null;
  action: Action;
  stage: string | null;
  realizedAt: string | null;
  reviewStatus: string | null;
  acceptAction: Action;
  realizeAction: Action;
}) {
  const [formAction, pending] = useToastAction(action);
  const [acceptFormAction, accepting] = useToastAction(acceptAction);
  const [realizeFormAction, realizing] = useToastAction(realizeAction);
  const date = nextStepAt ? nextStepAt.slice(0, 10) : '';
  const done = stage === 'hotovo' || stage === 'hodnoceni';
  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className={`${cardCls} !py-4 space-y-3`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={`${headingCls} shrink-0`}>Zakázka</h2>
        <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-neutral-light text-neutral-dark/70">
          {STAGE_LABELS[stage ?? ''] ?? stage ?? '—'}
        </span>
        {done && realizedAt && (
          <span className="text-xs text-neutral-dark/60">
            realizace {fmtDate(realizedAt)} · hodnocení: {REVIEW_STATUS_LABELS[(reviewStatus ?? 'nevyzadano') as ReviewStatus] ?? reviewStatus}
          </span>
        )}
        {lostReason && stage === 'odmitnuto' && <span className="text-xs text-red-800">důvod: {lostReason}</span>}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {!done && stage !== 'odmitnuto' && stage !== 'realizace' && (
            <form onSubmit={submitWithoutReset(acceptFormAction)} className="flex items-center gap-2">
              <input type="hidden" name="job_id" value={jobId} />
              <input type="date" name="planned_at" aria-label="Termín realizace" title="Termín realizace (nepovinné)" className={`${inputCls} !w-auto !py-1.5 text-sm`} />
              <button type="submit" disabled={accepting} className={ghostBtn}>
                Přijato
              </button>
            </form>
          )}
          {!done && stage !== 'odmitnuto' && (
            <form onSubmit={submitWithoutReset(realizeFormAction)} className="flex items-center gap-2">
              <input type="hidden" name="job_id" value={jobId} />
              <input type="date" name="realized_at" defaultValue={today} aria-label="Datum realizace" className={`${inputCls} !w-auto !py-1.5 text-sm`} />
              <button type="submit" disabled={realizing} className={primarySmall}>
                Realizováno
              </button>
            </form>
          )}
        </div>
      </div>

      <form onSubmit={submitWithoutReset(formAction)} className="flex flex-wrap items-center gap-3">
        <span className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 shrink-0">Další krok</span>
        <input type="hidden" name="job_id" value={jobId} />
        <input
          name="next_step"
          key={`s-${nextStep}`}
          defaultValue={nextStep ?? ''}
          placeholder="např. zavolat po prohlídce, poslat upravenou nabídku"
          maxLength={200}
          className={`${inputCls} flex-1 min-w-[14rem] !py-1.5 text-sm`}
        />
        <input name="next_step_at" type="date" key={`d-${date}`} defaultValue={date} aria-label="Termín dalšího kroku" className={`${inputCls} !w-auto !py-1.5 text-sm`} />
        <button type="submit" disabled={pending} className={primarySmall}>
          Uložit
        </button>
        {nextStep && (
          <button
            type="submit"
            disabled={pending}
            className={ghostBtn}
            onClick={(e) => {
              const form = e.currentTarget.form;
              if (form) (form.elements.namedItem('next_step') as HTMLInputElement).value = '';
            }}
          >
            Hotovo
          </button>
        )}
      </form>
    </section>
  );
}
