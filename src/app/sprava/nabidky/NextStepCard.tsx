'use client';

// Zakázka u nabídky: stav podle pipeline (src/lib/quotes/pipeline.ts) s ručním přechodem
// jen na povolené stavy, a další krok + termín (crm/follow-up). S termínem v budoucnosti
// se zakázce zároveň nepřipomínají automatické připomínky; v den termínu se krok ukáže
// v „Dnes udělat“.

import { useState } from 'react';
import {
  LOST_REASONS,
  LOST_STAGE,
  REALIZED_STAGES,
  STAGES_WITH_OWN_ACTION,
  STAGE_LABELS,
  allowedTargets,
  canTransition,
  lostReasonLabel,
  stageLabel,
  type JobStage,
} from '@/lib/quotes/pipeline';
import { REVIEW_STATUS_LABELS, type ReviewStatus } from '@/lib/quotes/reviews';
import { cardCls, headingCls, inputCls, primarySmall, ghostBtn } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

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
  stageAction: Action;
}) {
  const [formAction, pending] = useToastAction(action);
  const [acceptFormAction, accepting] = useToastAction(acceptAction);
  const [realizeFormAction, realizing] = useToastAction(realizeAction);
  const date = nextStepAt ? nextStepAt.slice(0, 10) : '';
  const [target, setTarget] = useState('');
  const [stageFormAction, changing] = useToastAction(stageAction, () => setTarget(''));
  const done = (REALIZED_STAGES as readonly (string | null)[]).includes(stage);
  const canAccept = stage === 'prijato' || canTransition(stage, 'prijato');
  const planned = stage === 'realizace';
  const canRealize = canTransition(stage, 'hotovo');
  const targets = allowedTargets(stage).filter((s) => !STAGES_WITH_OWN_ACTION.includes(s));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <section className={`${cardCls} !py-4 space-y-3`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={`${headingCls} shrink-0`}>Zakázka</h2>
        <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-neutral-light text-neutral-dark/70">
          {stageLabel(stage)}
        </span>
        {done && realizedAt && (
          <span className="text-xs text-neutral-dark/60">
            realizace {fmtDate(realizedAt)} · hodnocení: {REVIEW_STATUS_LABELS[(reviewStatus ?? 'nevyzadano') as ReviewStatus] ?? reviewStatus}
          </span>
        )}
        {lostReason && stage === LOST_STAGE && <span className="text-xs text-red-800">důvod: {lostReasonLabel(lostReason)}</span>}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {canAccept && (
            <form onSubmit={submitWithoutReset(acceptFormAction)} className="flex items-center gap-2">
              <input type="hidden" name="job_id" value={jobId} />
              <input
                type="date"
                name="planned_at"
                key={`p-${planned ? date : ''}`}
                defaultValue={planned ? date : ''}
                aria-label="Termín realizace"
                title={planned ? 'Nový termín realizace; prázdné pole plánování zruší (zpět na Přijato)' : 'Termín realizace (nepovinné)'}
                className={`${inputCls} !w-auto !py-1.5 text-sm`}
              />
              <button type="submit" disabled={accepting} className={ghostBtn}>
                {planned ? 'Přeplánovat' : 'Přijato'}
              </button>
            </form>
          )}
          {canRealize && (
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

      {targets.length > 0 && (
        <form onSubmit={submitWithoutReset(stageFormAction)} className="flex flex-wrap items-center gap-3">
          <span className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 shrink-0">Změnit stav</span>
          <input type="hidden" name="job_id" value={jobId} />
          <select
            name="stage"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            required
            aria-label="Nový stav zakázky"
            className={`${inputCls} !w-auto !py-1.5 text-sm`}
          >
            <option value="">Vyberte stav…</option>
            {targets.map((s: JobStage) => (
              <option key={s} value={s}>
                {STAGE_LABELS[s]}
              </option>
            ))}
          </select>
          {target === LOST_STAGE && (
            <select name="lost_reason" required defaultValue="" aria-label="Důvod ztráty" className={`${inputCls} !w-auto !py-1.5 text-sm`}>
              <option value="">Důvod ztráty…</option>
              {Object.entries(LOST_REASONS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          )}
          <button type="submit" disabled={changing || !target} className={ghostBtn}>
            Změnit
          </button>
        </form>
      )}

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
