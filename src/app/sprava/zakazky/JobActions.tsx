'use client';

// Stejné akce zakázky na všech místech správy: hlavní tlačítko podle stavu a „Další“.
// Co se nabídne, určuje src/lib/quotes/jobActions.ts.

import Link from 'next/link';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { MAX_MESSAGE_CHARS } from '@/lib/quotes/conversation';
import { jobActions, type JobActionKey } from '@/lib/quotes/jobActions';
import { jobLabel, type JobSummary } from '@/lib/quotes/jobList';
import { LOST_REASONS } from '@/lib/quotes/pipeline';
import Dialog, { confirmBtn, dangerBtn } from '../Dialog';
import { toast } from '../toast';
import { followUpDraftAction, followUpSendAction, reviewSendAction, reviewStatusAction, acceptJobAction, changeStageAction } from '../nabidky/actions';
import { fmtDateTime, ghostBtn, inputCls, primarySmall } from '../nabidky/ui';
import { submitWithoutReset, useToastAction, type Action } from '../nabidky/useToastAction';
import { createQuoteFromConversation, replyAction } from './actions';
import {
  finishJobAction, handledAction, lostAction, mailContextAction, mergeJobsAction, newMailAction, noteAction, reopenAction, siblingJobsAction, snoozeAction,
  type MailContext,
} from './crmActions';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' });
/** Akce bez okna: provedou se hned. */
const DIRECT: Partial<Record<JobActionKey, { action: Action; fields?: Record<string, string> }>> = {
  vyrizeno: { action: handledAction },
  odlozit: { action: snoozeAction },
  otevrit: { action: reopenAction },
  uzavrit: { action: changeStageAction, fields: { stage: 'uzavreno' } },
  hodnotil: { action: reviewStatusAction, fields: { review_status: 'napsano' } },
  nabidka_nova: { action: createQuoteFromConversation },
};

export default function JobActions({ job, stay = false, onDetail = false, skip = [] }: {
  job: JobSummary;
  /** Po sloučení přejít na zakázku, která zůstala (detail). */
  stay?: boolean;
  onDetail?: boolean;
  skip?: JobActionKey[];
}) {
  const [open, setOpen] = useState<JobActionKey | null>(null);
  const [menu, setMenu] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const actions = jobActions(job).filter((a) => !skip.includes(a.key));
  const [main, ...rest] = actions;

  useEffect(() => {
    if (!menu) return;
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setMenu(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenu(false);
      menuButton.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  const item = (action: (typeof actions)[number], cls: string) => {
    const direct = DIRECT[action.key];
    if (action.key === 'nabidka') {
      return <Link prefetch={false} href={`/sprava/nabidky?id=${job.quote_id}`} className={`${cls} inline-flex items-center`}>{action.label}</Link>;
    }
    if (direct) return <DirectAction jobId={job.id} label={action.label} cls={cls} action={direct.action} fields={direct.fields} onDone={() => setMenu(false)} />;
    return <button type="button" className={cls} onClick={() => { setMenu(false); setOpen(action.key); }}>{action.label}</button>;
  };

  return (
    <div ref={root} className="relative flex flex-wrap items-center gap-2">
      {main && item(main, `${primarySmall} min-h-11 sm:min-h-0 text-left`)}
      {rest.length > 0 && (
        <button ref={menuButton} type="button" aria-expanded={menu} aria-controls={menuId} onClick={() => setMenu((v) => !v)} className={`${ghostBtn} min-h-11 sm:min-h-0`}>
          Další ▾
        </button>
      )}
      {menu && (
        <ul id={menuId} className={`absolute top-full z-40 mt-1 w-72 max-w-[calc(100vw-3rem)] rounded-2xl border border-neutral-dark/10 bg-white p-2 shadow-xl ${onDetail ? 'left-0' : 'left-0 sm:left-auto sm:right-0'}`}>
          {rest.map((action) => (
            <li key={action.key + action.label}>{item(action, `w-full min-h-11 rounded-lg px-3 py-2 text-left text-sm font-bold hover:bg-neutral-light ${action.danger ? 'text-red-800' : 'text-neutral-dark'}`)}</li>
          ))}
        </ul>
      )}
      {open && <JobDialog kind={open} job={job} stay={stay} onClose={() => setOpen(null)} />}
    </div>
  );
}

function DirectAction({ jobId, label, cls, action, fields = {}, onDone }: { jobId: number; label: string; cls: string; action: Action; fields?: Record<string, string>; onDone: () => void }) {
  const [formAction, pending] = useToastAction(action, onDone);
  return (
    <form onSubmit={submitWithoutReset(formAction)}>
      <input type="hidden" name="job_id" value={jobId} />
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <button type="submit" disabled={pending} className={cls}>{pending ? 'Chvilku…' : label}</button>
    </form>
  );
}

function JobDialog({ kind, job, stay, onClose }: { kind: JobActionKey; job: JobSummary; stay: boolean; onClose: () => void }) {
  const who = <p className="text-neutral-dark/70">{job.customer_name ?? 'Bez klienta'} · {jobLabel(job)}</p>;
  switch (kind) {
    case 'odpovedet':
    case 'email':
      return <JobMailDialog job={job} reply={kind === 'odpovedet'} onClose={onClose} />;
    case 'pripomenout':
      return <ReminderDialog job={job} onClose={onClose} />;
    case 'termin':
      return (
        <FormDialog title="Termín realizace" action={acceptJobAction} submit="Naplánovat" job={job} onClose={onClose}>
          {who}
          <Field label="Kdy se bude realizovat"><input type="date" name="planned_at" required defaultValue={job.next_step_at?.slice(0, 10) ?? ''} className={inputCls} /></Field>
          <p className="text-neutral-dark/60">Zakázka bude Naplánovaná a v den termínu se připomene v Dnes.</p>
        </FormDialog>
      );
    case 'realizace':
      return <FinishDialog job={job} onClose={onClose} />;
    case 'podekovat':
      return (
        <FormDialog title="Poděkovat a požádat o hodnocení" action={reviewSendAction} submit="Odeslat poděkování" job={job} onClose={onClose} disabled={!job.customer_email}>
          {who}
          {job.customer_email
            ? <p>Na <strong>{job.customer_email}</strong> odejde poděkování s odkazem na hodnocení. Oslovení se doplní samo.</p>
            : <p className="text-red-800">Zákazník nemá e-mail. Doplňte ho v jeho údajích, nebo zakázku uzavřete bez poděkování.</p>}
        </FormDialog>
      );
    case 'poznamka':
      return <NoteDialog jobId={job.id} onClose={onClose}>{who}</NoteDialog>;
    case 'ztraceno':
      return (
        <FormDialog title="Ztracená zakázka" action={lostAction} submit="Označit jako ztracené" danger job={job} onClose={onClose}>
          {who}
          <ReasonField />
          <p className="text-neutral-dark/60">Uzavřou se i její otevřené nabídky. Klientovi nic neodejde a zakázku jde znovu otevřít.</p>
        </FormDialog>
      );
    case 'sloucit':
      return <MergeJobsDialog job={job} stay={stay} onClose={onClose} />;
    default:
      return null;
  }
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block font-bold">{label}</span>{children}</label>;
}

export function ReasonField() {
  return (
    <Field label="Důvod">
      <select name="reason" required defaultValue="" className={inputCls}>
        <option value="">Vyberte důvod…</option>
        {Object.entries(LOST_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
      </select>
    </Field>
  );
}

function FormDialog({ title, action, submit, danger = false, disabled = false, job, onClose, children }: {
  title: string; action: Action; submit: string; danger?: boolean; disabled?: boolean; job: JobSummary; onClose: () => void; children: React.ReactNode;
}) {
  const [formAction, pending] = useToastAction(action, onClose);
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        <input type="hidden" name="job_id" value={job.id} />
        {children}
        <button type="submit" disabled={pending || disabled} className={danger ? dangerBtn : confirmBtn}>{pending ? 'Ukládám…' : submit}</button>
      </form>
    </Dialog>
  );
}

function FinishDialog({ job, onClose }: { job: JobSummary; onClose: () => void }) {
  const [formAction, pending] = useToastAction(finishJobAction, onClose);
  const planned = job.stage === 'realizace' ? job.next_step_at?.slice(0, 10) : null;
  const email = Boolean(job.customer_email);
  const choices: [string, string, string, boolean][] = [
    ['dnes', 'Připomenout v Dnes', 'Poděkování připravíme, odešlete ho až po kontrole.', email],
    ['hned', 'Poděkovat hned', `E-mail s prosbou o hodnocení odejde na ${job.customer_email}.`, email],
    ['ne', 'Neposílat a uzavřít', 'Pro staré zakázky nebo když jste poděkovali jinak.', true],
  ];
  return (
    <Dialog title="Zakázka je hotová" onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        <input type="hidden" name="job_id" value={job.id} />
        <p className="text-neutral-dark/70">{job.customer_name ?? 'Bez klienta'} · {jobLabel(job)}</p>
        <Field label="Kdy práce proběhly"><input type="date" name="realized_at" required max={today()} defaultValue={planned && planned <= today() ? planned : ''} className={inputCls} /></Field>
        <fieldset className="space-y-2">
          <legend className="mb-2 font-bold">Poděkování s prosbou o hodnocení</legend>
          {choices.map(([value, label, hint, enabled]) => (
            <label key={value} className={`flex gap-3 rounded-xl border-2 border-neutral-light p-3 ${enabled ? 'cursor-pointer has-[:checked]:border-primary' : 'opacity-50'}`}>
              <input type="radio" name="thanks" value={value} required disabled={!enabled} defaultChecked={value === (email ? 'dnes' : 'ne')} className="mt-0.5 h-5 w-5 shrink-0" />
              <span><strong className="block">{label}</strong>{enabled && <span className="text-neutral-dark/70">{hint}</span>}</span>
            </label>
          ))}
          {!email && <p className="text-amber-900">Zákazník nemá e-mail, poděkování proto nejde poslat. Doplnit ho můžete v údajích zákazníka.</p>}
        </fieldset>
        <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Potvrdit'}</button>
      </form>
    </Dialog>
  );
}

export function NoteDialog({ jobId, customerId, onClose, children }: { jobId?: number; customerId?: number; onClose: () => void; children?: React.ReactNode }) {
  const [formAction, pending] = useToastAction(noteAction, onClose);
  return (
    <Dialog title="Hovor nebo poznámka" onClose={onClose}>
      <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
        {jobId && <input type="hidden" name="job_id" value={jobId} />}
        {customerId && <input type="hidden" name="customer_id" value={customerId} />}
        {children}
        <div className="flex gap-6">
          {[['hovor', 'Hovor'], ['interni', 'Poznámka']].map(([value, label], i) => (
            <label key={value} className="flex min-h-11 items-center gap-2 font-bold"><input type="radio" name="kind" value={value} defaultChecked={i === 0} className="h-5 w-5" />{label}</label>
          ))}
        </div>
        <Field label="Co zaznělo"><textarea name="text" rows={5} required maxLength={5000} className={inputCls} /></Field>
        <p className="text-neutral-dark/60">Uvidí to jen správci, klientovi nic neodejde.</p>
        <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Ukládám…' : 'Uložit'}</button>
      </form>
    </Dialog>
  );
}

/** Nový e-mail zákazníkovi (bez předchozí zprávy). */
export function NewMailForm({ jobId, customerId, to, subject = '', onDone }: { jobId?: number; customerId?: number; to: string; subject?: string; onDone: () => void }) {
  const [formAction, pending] = useToastAction(newMailAction, onDone);
  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
      {jobId && <input type="hidden" name="job_id" value={jobId} />}
      {customerId && <input type="hidden" name="customer_id" value={customerId} />}
      <p className="break-words">Komu: <strong>{to}</strong></p>
      <Field label="Předmět"><input name="subject" required maxLength={200} defaultValue={subject} className={inputCls} /></Field>
      <Field label="Text"><textarea name="body" rows={8} required maxLength={MAX_MESSAGE_CHARS} defaultValue={'Dobrý den,\n\n'} className={inputCls} /></Field>
      <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Odesílám…' : 'Odeslat'}</button>
    </form>
  );
}

function JobMailDialog({ job, reply, onClose }: { job: JobSummary; reply: boolean; onClose: () => void }) {
  const [context, setContext] = useState<MailContext | null>(null);
  const [formAction, pending] = useToastAction(replyAction, onClose);
  useEffect(() => {
    let live = true;
    mailContextAction(job.id, reply).then((c) => live && setContext(c), () => live && setContext({ ok: false, message: 'Zprávu se nepodařilo načíst.' }));
    return () => { live = false; };
  }, [job.id, reply]);
  return (
    <Dialog title={reply ? 'Odpovědět' : 'Napsat e-mail'} onClose={onClose} wide>
      {!context && <p role="status">Načítám…</p>}
      {context && !context.ok && <p className="text-red-800">{context.message}</p>}
      {context?.ok && !context.incoming && <NewMailForm jobId={job.id} to={context.to} subject={context.subject} onDone={onClose} />}
      {context?.ok && context.incoming && (
        <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
          <input type="hidden" name="job_id" value={job.id} />
          <input type="hidden" name="incoming_id" value={context.incoming.id} />
          <blockquote className="max-h-60 overflow-y-auto rounded-2xl bg-neutral-light p-4">
            <p className="mb-2 text-xs text-neutral-dark/70">{context.incoming.from} · {fmtDateTime(context.incoming.at)}</p>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{context.incoming.text || 'Zpráva bez textu.'}</p>
          </blockquote>
          <p className="break-words">Komu: <strong>{context.to}</strong> · {context.subject}</p>
          <Field label="Odpověď"><textarea name="body" rows={8} required maxLength={MAX_MESSAGE_CHARS} defaultValue={'Dobrý den,\n\n'} className={inputCls} /></Field>
          <button type="submit" disabled={pending} className={confirmBtn}>{pending ? 'Odesílám…' : 'Odeslat odpověď'}</button>
        </form>
      )}
    </Dialog>
  );
}

function ReminderDialog({ job, onClose }: { job: JobSummary; onClose: () => void }) {
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const [drafting, start] = useTransition();
  const [formAction, sending] = useToastAction(followUpSendAction, onClose);
  const write = () => start(async () => {
    const res = await followUpDraftAction(job.quote_id!, 'pripominka1');
    if (res.ok) setDraft({ subject: res.subject, body: res.body });
    else toast(res.message, 'error');
  });
  return (
    <Dialog title="Připomenout nabídku" onClose={onClose} wide>
      <p className="text-neutral-dark/70">{job.customer_name ?? 'Bez klienta'} · {jobLabel(job)}</p>
      {!draft ? (
        <>
          <p>AI připraví krátkou připomínku. Odejde, až ji zkontrolujete a odešlete.</p>
          <button type="button" onClick={write} disabled={drafting} className={confirmBtn}>{drafting ? 'Píšu…' : 'Připravit text'}</button>
        </>
      ) : (
        <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
          <input type="hidden" name="id" value={job.quote_id!} />
          <input type="hidden" name="kind" value="pripominka1" />
          <input type="hidden" name="mode" value="send" />
          <Field label="Předmět"><input name="subject" required maxLength={200} defaultValue={draft.subject} className={inputCls} /></Field>
          <Field label="Text"><textarea name="body" rows={10} required defaultValue={draft.body} className={inputCls} /></Field>
          <button type="submit" disabled={sending} className={confirmBtn}>{sending ? 'Odesílám…' : 'Odeslat připomínku'}</button>
        </form>
      )}
    </Dialog>
  );
}

export function MergeJobsDialog({ job, otherId, stay, onClose }: { job: JobSummary; otherId?: number; stay: boolean; onClose: () => void }) {
  const [options, setOptions] = useState<{ id: number; label: string; stage: string }[] | null>(null);
  const [other, setOther] = useState(otherId ? String(otherId) : '');
  const [formAction, pending] = useToastAction(mergeJobsAction, onClose);
  useEffect(() => {
    let live = true;
    siblingJobsAction(job.id).then((list) => {
      if (!live) return;
      setOptions(list);
      if (!otherId && list.length === 1) setOther(String(list[0].id));
    }, () => live && setOptions([]));
    return () => { live = false; };
  }, [job.id, otherId]);
  const picked = options?.find((o) => String(o.id) === other);
  return (
    <Dialog title="Sloučit zakázky" onClose={onClose}>
      {!options && <p role="status">Načítám…</p>}
      {options?.length === 0 && <p>Zákazník žádnou jinou zakázku nemá.</p>}
      {options && options.length > 0 && (
        <form onSubmit={submitWithoutReset(formAction)} className="space-y-4">
          <input type="hidden" name="job_id" value={job.id} />
          <input type="hidden" name="stay" value={stay ? '1' : ''} />
          <Field label={`„${jobLabel(job)}“ sloučit se zakázkou`}>
            <select name="other_id" required value={other} onChange={(e) => setOther(e.target.value)} className={inputCls}>
              <option value="">Vyberte zakázku…</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.label} · {o.stage}</option>)}
            </select>
          </Field>
          {picked && (
            <fieldset className="space-y-2">
              <legend className="mb-2 font-bold">Název a údaje zůstanou podle</legend>
              {[['this', jobLabel(job)], ['other', picked.label]].map(([value, label]) => (
                <label key={value} className="flex min-h-11 items-center gap-3"><input type="radio" name="keep" value={value} defaultChecked={value === (otherId ? 'other' : 'this')} className="h-5 w-5 shrink-0" />{label}</label>
              ))}
            </fieldset>
          )}
          <p className="text-neutral-dark/60">Zprávy, nabídky i soubory budou pohromadě a zůstane stav, který je dál. Vrátit to jde v historii zakázky.</p>
          <button type="submit" disabled={pending || !other} className={confirmBtn}>{pending ? 'Slučuji…' : 'Sloučit'}</button>
        </form>
      )}
    </Dialog>
  );
}
