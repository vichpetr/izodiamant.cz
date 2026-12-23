'use client';

import { useState } from 'react';
import type { JobSummary } from '@/lib/quotes/jobList';
import Dialog, { confirmBtn } from '../Dialog';
import { ghostBtn, inputCls, primarySmall } from '../nabidky/ui';
import { submitWithoutReset, useToastAction } from '../nabidky/useToastAction';
import { editJobAction, editRealizedAction, keepSeparateAction } from './crmActions';
import { Field, MergeJobsDialog } from './JobActions';

/** „Možná patří k zakázce…“ u nejistě založené zakázky z e-mailu. */
export function MaybeBanner({ job, other, stay }: { job: JobSummary; other: { id: number; label: string }; stay: boolean }) {
  const [merge, setMerge] = useState(false);
  const [formAction, pending] = useToastAction(keepSeparateAction);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <p className="mr-auto min-w-0 [overflow-wrap:anywhere]">E-mail možná patří k zakázce <a href={`/sprava/zakazky/${other.id}`} className="font-bold underline">{other.label}</a>.</p>
      <button type="button" onClick={() => setMerge(true)} className={`${primarySmall} min-h-11 sm:min-h-0`}>Sloučit…</button>
      <form onSubmit={submitWithoutReset(formAction)}><input type="hidden" name="job_id" value={job.id} /><button type="submit" disabled={pending} className={`${ghostBtn} min-h-11 sm:min-h-0`}>Nechat zvlášť</button></form>
      {merge && <MergeJobsDialog job={job} otherId={other.id} stay={stay} onClose={() => setMerge(false)} />}
    </div>
  );
}

export function EditJobButton({ job }: { job: Pick<JobSummary, 'id' | 'title' | 'site_address' | 'city'> }) {
  const [open, setOpen] = useState(false);
  const [formAction, pending] = useToastAction(editJobAction, () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${ghostBtn} min-h-11 sm:min-h-0`}>Upravit zakázku</button>
      {open && (
        <Dialog title="Upravit zakázku" onClose={() => setOpen(false)}>
          <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
            <input type="hidden" name="job_id" value={job.id} />
            <Field label="Název"><input name="title" defaultValue={job.title ?? ''} maxLength={200} className={inputCls} /></Field>
            <Field label="Adresa"><input name="site_address" defaultValue={job.site_address ?? ''} maxLength={200} className={inputCls} /></Field>
            <Field label="Obec"><input name="city" defaultValue={job.city ?? ''} maxLength={100} className={inputCls} /></Field>
            <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button>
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
      <button type="button" onClick={() => setOpen(true)} className={`${ghostBtn} min-h-11 sm:min-h-0`}>Opravit datum</button>
      {open && (
        <Dialog title="Datum realizace" onClose={() => setOpen(false)}>
          <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
            <input type="hidden" name="job_id" value={jobId} />
            <Field label="Kdy práce proběhly"><input type="date" name="realized_at" required defaultValue={date.slice(0, 10)} className={inputCls} /></Field>
            <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button>
          </form>
        </Dialog>
      )}
    </>
  );
}
