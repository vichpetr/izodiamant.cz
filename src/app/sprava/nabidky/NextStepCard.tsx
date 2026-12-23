'use client';

import { useId, type ReactNode } from 'react';
import { useConfirmSubmit, type ConfirmOptions } from '../useConfirmSubmit';
import {
  LOST_REASONS,
  LOST_STAGE,
  REALIZED_STAGES,
  STAGE_LABELS,
  allowedTargets,
  lostReasonLabel,
  stageLabel,
  type JobStage,
} from '@/lib/quotes/pipeline';
import { REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { cardCls, headingCls, inputCls, primarySmall, ghostBtn } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

const actionLabels: Partial<Record<JobStage, string>> = {
  prijato: 'Klient přijal', realizace: 'Naplánovat termín', hotovo: 'Realizováno',
  jednani: 'Jednání', odmitnuto: 'Ztraceno', nabidka: 'Zpět do přípravy',
  odeslano: 'Nabídka odeslána', podklady: 'Čeká na podklady', dotaz: 'Jen dotaz',
};
/** Tyhle stavy už mají tlačítko ve společných akcích. */
const IN_ACTIONS: readonly JobStage[] = ['realizace', 'hotovo', 'odmitnuto', 'uzavreno', 'poptavka'];
const focusCls = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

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
  stageAction,
  actions,
  bare = false,
}: {
  /** Jen připomenutí a ruční změna stavu, akce zakázky jsou jinde na stránce. */
  bare?: boolean;
  /** Společné akce zakázky (JobActions); ostatní změny stavu se pak schovají pod „Změnit stav ručně“. */
  actions?: ReactNode;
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
  stageAction: Action;
}) {
  const [formAction, pending] = useToastAction(action);
  const [acceptFormAction, accepting] = useToastAction(acceptAction);
  const [realizeFormAction, realizing] = useToastAction(realizeAction);
  const date = nextStepAt ? nextStepAt.slice(0, 10) : '';
  const [stageFormAction, changing] = useToastAction(stageAction);
  const { confirmSubmit, dialog } = useConfirmSubmit();
  const fieldId = useId();
  const reminderId = useId();
  const reminderHelpId = useId();
  const done = REALIZED_STAGES.some((s) => s === stage);
  const targets = allowedTargets(stage);
  if (stage === 'realizace') targets.push('realizace');
  const manual = actions || bare ? targets.filter((t) => t === 'prijato' ? stage === 'realizace' : !IN_ACTIONS.includes(t)) : targets;

  const options = (target: JobStage): ConfirmOptions => {
    const title = stage === 'realizace' && target === 'realizace' ? 'Přeplánovat'
      : stage === 'realizace' && target === 'prijato' ? 'Zrušit termín'
      : actionLabels[target] ?? STAGE_LABELS[target];
    const base = { title, confirmLabel: title, message: `Změnit stav zakázky na „${STAGE_LABELS[target]}“?` };
    if (target === 'odmitnuto') return {
      ...base, danger: true, message: 'Proč zakázka nevyšla?',
      formContent: <>
        <label htmlFor={fieldId} className="block text-sm font-bold mb-2">Důvod ztráty</label>
        <select id={fieldId} name="lost_reason" required defaultValue="" className={`${inputCls} ${focusCls}`}>
          <option value="">Vyberte důvod…</option>
          {Object.entries(LOST_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </>,
    };
    if (stage === 'realizace' && target === 'prijato') return { ...base, message: 'Termín realizace se zruší a zakázka se vrátí do stavu Přijato.' };
    if (target === 'prijato' || target === 'realizace' || target === 'hotovo') {
      const realized = target === 'hotovo';
      const optional = target === 'prijato';
      return {
        ...base,
        message: realized ? 'Potvrďte, kdy práce proběhly.' : optional ? 'Termín realizace můžete doplnit později.' : 'Vyberte termín realizace.',
        formContent: <>
          <label htmlFor={fieldId} className="block text-sm font-bold mb-2">
            {realized ? 'Datum realizace' : optional ? 'Termín realizace (nepovinné)' : 'Termín realizace'}
          </label>
          <input id={fieldId} type="date" name={realized ? 'realized_at' : 'planned_at'} required={!optional}
            defaultValue={stage === 'realizace' && (realized || target === 'realizace') ? date : ''}
            className={`${inputCls} ${focusCls}`} />
        </>,
      };
    }
    return base;
  };

  const stageButtons = (
    <div className="flex flex-wrap gap-2">
      {manual.map((target) => {
        const opts = options(target);
        const handler = target === 'hotovo' ? realizeFormAction
          : target === 'prijato' || target === 'realizace' ? acceptFormAction : stageFormAction;
        return (
          <form key={target} action={handler} onSubmit={confirmSubmit(opts)}>
            <input type="hidden" name="job_id" value={jobId} />
            <input type="hidden" name="stage" value={target} />
            <button type="submit" disabled={accepting || realizing || changing}
              className={`${target === 'hotovo' || target === 'prijato' ? primarySmall : ghostBtn} ${focusCls}`}>
              {opts.title}
            </button>
          </form>
        );
      })}
    </div>
  );

  return (
    <section className={bare ? 'space-y-3' : `${cardCls} space-y-3`}>
      {dialog}
      {!bare && (      <div className="flex flex-wrap items-center gap-3">
        <h2 className={`${headingCls} shrink-0`}>Zakázka</h2>
        <span className="text-[13px] font-bold px-2.5 py-1 rounded-full bg-neutral-light text-neutral-dark/70">
          {stageLabel(stage)}
        </span>
        {done && realizedAt && (
          <span className="text-xs text-neutral-dark/60">
            realizace {fmtDate(realizedAt)} · hodnocení: {REVIEW_STATUS_LABELS[(reviewStatus ?? 'nevyzadano') as ReviewStatus] ?? reviewStatus}
          </span>
        )}
        {lostReason && stage === LOST_STAGE && <span className="text-xs text-red-800">důvod: {lostReasonLabel(lostReason)}</span>}
      </div>
      )}
      {actions}
      {manual.length > 0 && !bare && (actions ? (
        <details className="text-sm">
          <summary className={`w-fit cursor-pointer py-1 font-bold text-neutral-dark/70 ${focusCls}`}>Změnit stav ručně</summary>
          <div className="mt-2">{stageButtons}</div>
        </details>
      ) : stageButtons)}

      <form onSubmit={submitWithoutReset(formAction)} className="flex flex-wrap items-center gap-3">
        <label htmlFor={reminderId} className="text-xs font-bold text-neutral-dark/70 shrink-0">Připomenout</label>
        <input type="hidden" name="job_id" value={jobId} />
        <input
          id={reminderId}
          aria-describedby={reminderHelpId}
          name="next_step"
          key={`s-${nextStep}`}
          defaultValue={nextStep ?? ''}
          placeholder="Co udělat – zavolat, poslat upravenou nabídku…"
          maxLength={200}
          className={`${inputCls} flex-1 min-w-0 basis-64 !py-1.5 text-sm ${focusCls}`}
        />
        <input name="next_step_at" type="date" key={`d-${date}`} defaultValue={date} aria-label="Datum připomenutí" aria-describedby={reminderHelpId} className={`${inputCls} !w-auto !py-1.5 text-sm ${focusCls}`} />
        <button type="submit" disabled={pending} className={`${primarySmall} ${focusCls}`}>
          Uložit
        </button>
        {nextStep && (
          <button
            type="submit"
            disabled={pending}
            className={`${ghostBtn} ${focusCls}`}
            onClick={(e) => {
              const form = e.currentTarget.form;
              if (form) (form.elements.namedItem('next_step') as HTMLInputElement).value = '';
            }}
          >
            Hotovo
          </button>
        )}
      </form>
      <p id={reminderHelpId} className="text-xs text-neutral-dark/70">V ten den se zakázka ukáže v Dnes udělat.</p>
      {bare && manual.length > 0 && <><h3 className="pt-2 text-sm font-bold">Změnit stav ručně</h3>{stageButtons}</>}
    </section>
  );
}
