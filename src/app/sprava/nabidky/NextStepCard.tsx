'use client';

// Další krok zakázky + termín (crm/follow-up). S termínem v budoucnosti se zakázce
// zároveň nepřipomínají automatické připomínky; v den termínu se krok ukáže v „Dnes udělat“.

import { cardCls, headingCls, inputCls, primarySmall, ghostBtn } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

export default function NextStepCard({
  jobId,
  nextStep,
  nextStepAt,
  lostReason,
  action,
}: {
  jobId: number;
  nextStep: string | null;
  nextStepAt: string | null;
  lostReason: string | null;
  action: Action;
}) {
  const [formAction, pending] = useToastAction(action);
  const date = nextStepAt ? nextStepAt.slice(0, 10) : '';
  return (
    <section className={`${cardCls} !py-4`}>
      <form onSubmit={submitWithoutReset(formAction)} className="flex flex-wrap items-center gap-3">
        <h2 className={`${headingCls} shrink-0`}>Další krok</h2>
        <input type="hidden" name="job_id" value={jobId} />
        <input
          name="next_step"
          key={`s-${nextStep}`}
          defaultValue={nextStep ?? ''}
          placeholder="např. zavolat po prohlídce, poslat upravenou nabídku"
          maxLength={200}
          className={`${inputCls} flex-1 min-w-[14rem] !py-1.5 text-sm`}
        />
        <input name="next_step_at" type="date" key={`d-${date}`} defaultValue={date} className={`${inputCls} !w-auto !py-1.5 text-sm`} />
        <button type="submit" disabled={pending} className={primarySmall}>
          Uložit
        </button>
        {nextStep && (
          <button type="submit" name="clear" value="1" disabled={pending} className={ghostBtn} onClick={(e) => {
            const form = e.currentTarget.form;
            if (form) (form.elements.namedItem('next_step') as HTMLInputElement).value = '';
          }}>
            Hotovo
          </button>
        )}
      </form>
      {lostReason && <p className="text-xs text-red-800 mt-2">Ztraceno: {lostReason}</p>}
    </section>
  );
}
