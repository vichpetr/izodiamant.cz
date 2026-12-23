'use client';

import { useState } from 'react';
import type { JobSummary } from '@/lib/quotes/jobList';
import Dialog, { DialogFoot, confirmBtn } from '../Dialog';
import { darkBtn, ghostBtn, headingCls, inputCls, linkCls } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';
import { editJobAction, editRealizedAction, keepSeparateAction } from './crmActions';
import { Field, MergeJobsDialog } from './JobActions';

/** „Možná patří k zakázce…“ u nejistě založené zakázky z e-mailu. */
export function MaybeBanner({ job, other, stay }: { job: JobSummary; other: { id: number; label: string }; stay: boolean }) {
  const [merge, setMerge] = useState(false);
  const [formAction, pending] = useToastAction(keepSeparateAction);
  return (
    <section className="space-y-3.5 rounded-[22px] border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
      <h2 className={headingCls}>Možná patří k zakázce <a href={`/sprava/zakazky/${other.id}`} className="underline decoration-1 underline-offset-4">{other.label}</a></h2>
      <p className="text-[15px]">AI si není jistá, proto z e-mailu založila novou zakázku. Zákazník je stejný.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setMerge(true)} className={darkBtn}>Sloučit…</button>
        <form onSubmit={submitWithoutReset(formAction)}><input type="hidden" name="job_id" value={job.id} /><button type="submit" disabled={pending} className={`${ghostBtn} !bg-white`}>Nechat zvlášť</button></form>
      </div>
      {merge && <MergeJobsDialog job={job} otherId={other.id} stay={stay} onClose={() => setMerge(false)} />}
    </section>
  );
}

export function EditJobButton({ job }: { job: Pick<JobSummary, 'id' | 'title' | 'site_address' | 'city'> }) {
  const [open, setOpen] = useState(false);
  const [formAction, pending] = useToastAction(editJobAction, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${linkCls} text-sm max-sm:min-h-11`}>Upravit zakázku</button>
      {open && (
        <Dialog title="Upravit zakázku" onClose={() => setOpen(false)}>
          <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
            <input type="hidden" name="job_id" value={job.id} />
            <Field label="Zakázka"><input name="title" defaultValue={job.title ?? ''} maxLength={200} className={inputCls} /></Field>
            <Field label="Místo realizace"><input name="site_address" defaultValue={job.site_address ?? ''} maxLength={200} className={inputCls} /></Field>
            <Field label="Obec"><input name="city" defaultValue={job.city ?? ''} maxLength={100} className={inputCls} /></Field>
            <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button></DialogFoot>
          </form>
        </Dialog>
      )}
    </>
  );
}

export function EditRealizedButton({ jobId, date }: { jobId: number; date: string }) {
  const [open, setOpen] = useState(false);
  const [formAction, pending] = useToastAction(editRealizedAction, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${linkCls} text-sm max-sm:min-h-11`}>Opravit datum</button>
      {open && (
        <Dialog title="Datum realizace" onClose={() => setOpen(false)}>
          <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
            <input type="hidden" name="job_id" value={jobId} />
            <Field label="Kdy práce proběhly"><input type="date" name="realized_at" required defaultValue={date.slice(0, 10)} className={inputCls} /></Field>
            <DialogFoot><button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button></DialogFoot>
          </form>
        </Dialog>
      )}
    </>
  );
}
