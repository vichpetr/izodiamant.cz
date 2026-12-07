'use client';

// Odpovědi klienta u zakázky: vlastní text bez citované historie, štítek od AI a k nejnovější
// odpovědi navržená akce. Akci nabízí replyAction jen tam, kam pipeline přechod dovolí,
// a provede ji až kliknutí – e-mail je nedůvěryhodný vstup.

import { useState } from 'react';
import { LOST_REASONS } from '@/lib/quotes/pipeline';
import { REPLY_ACTION_TEXT, REPLY_LABEL_TEXT, parseReplyLabel, replyAction, type ReplyRow } from '@/lib/quotes/replies';
import { cardCls, fmtDateTime, ghostBtn, headingCls, inputCls, primarySmall } from './ui';
import { useWizard } from './QuoteWizard';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';

const LONG = 800;

export default function RepliesPanel({
  jobId,
  stage,
  replies,
  acceptAction,
  stageAction,
}: {
  jobId: number;
  stage: string | null;
  replies: ReplyRow[];
  acceptAction: Action;
  stageAction: Action;
}) {
  if (replies.length === 0) return null;
  const [latest, ...older] = replies;
  return (
    <section className={`${cardCls} text-sm space-y-4`}>
      <h2 className={headingCls}>Odpovědi klienta</h2>
      <Reply reply={latest}>
        <SuggestedAction jobId={jobId} stage={stage} label={latest.ai_label} acceptAction={acceptAction} stageAction={stageAction} />
      </Reply>
      {older.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[11px] font-black uppercase tracking-widest text-neutral-dark/50 hover:text-neutral-dark">
            Starší odpovědi ({older.length})
          </summary>
          <div className="mt-3 space-y-4">
            {older.map((r) => (
              <Reply key={r.id} reply={r} />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function Reply({ reply, children }: { reply: ReplyRow; children?: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const body = reply.body_text ?? '';
  const long = body.length > LONG;
  const from = reply.from_name ? `${reply.from_name} <${reply.from_email ?? ''}>` : reply.from_email;
  return (
    <article className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {reply.ai_label && (
          <span className="text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full bg-primary/15 text-primary-ink" title="Štítek od AI – jen návrh">
            {REPLY_LABEL_TEXT[parseReplyLabel(reply.ai_label)]}
          </span>
        )}
        <span className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40">{fmtDateTime(reply.created_at)}</span>
        <span className="text-neutral-dark/60">{from}</span>
      </div>
      <p className="text-neutral-dark/60">{reply.subject || 'Bez předmětu'}</p>
      {body ? (
        <>
          {/* Prostý text – HTML z cizího e-mailu se nikdy nevykresluje. */}
          <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed text-neutral-dark/80 bg-neutral-light rounded-2xl p-4">
            {expanded || !long ? body : `${body.slice(0, LONG)}…`}
          </pre>
          {long && (
            <button type="button" onClick={() => setExpanded((v) => !v)} className={ghostBtn}>
              {expanded ? 'Sbalit' : 'Zobrazit celou odpověď'}
            </button>
          )}
        </>
      ) : (
        <p className="text-neutral-dark/50">Text odpovědi není uložený.</p>
      )}
      {reply.attachments && <p className="text-xs text-neutral-dark/60">Přílohy v podkladech: {reply.attachments}</p>}
      {children}
    </article>
  );
}

function SuggestedAction({
  jobId,
  stage,
  label,
  acceptAction,
  stageAction,
}: {
  jobId: number;
  stage: string | null;
  label: string | null;
  acceptAction: Action;
  stageAction: Action;
}) {
  const wizard = useWizard();
  const [acceptFormAction, accepting] = useToastAction(acceptAction);
  const [stageFormAction, changing] = useToastAction(stageAction);
  const action = replyAction(label, stage);
  if (!action) return null;

  const hint = <span className="text-[10px] font-black uppercase tracking-widest text-neutral-dark/40 shrink-0">Navržená akce</span>;

  if (action === 'pruvodce') {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {hint}
        <button type="button" onClick={() => wizard?.goTo(1)} className={primarySmall}>
          {REPLY_ACTION_TEXT.pruvodce}
        </button>
      </div>
    );
  }

  if (action === 'ztraceno') {
    return (
      <form onSubmit={submitWithoutReset(stageFormAction)} className="flex flex-wrap items-center gap-3">
        {hint}
        <input type="hidden" name="job_id" value={jobId} />
        <input type="hidden" name="stage" value="odmitnuto" />
        <select name="lost_reason" required defaultValue="" aria-label="Důvod ztráty" className={`${inputCls} !w-auto !py-1.5 text-sm`}>
          <option value="">Důvod ztráty…</option>
          {Object.entries(LOST_REASONS).map(([code, text]) => (
            <option key={code} value={code}>
              {text}
            </option>
          ))}
        </select>
        <button type="submit" disabled={changing} className={primarySmall}>
          {REPLY_ACTION_TEXT.ztraceno}
        </button>
      </form>
    );
  }

  // Přijato bez data, Naplánovat s termínem – obojí jde přes přijetí zakázky (acceptJob).
  return (
    <form onSubmit={submitWithoutReset(acceptFormAction)} className="flex flex-wrap items-center gap-3">
      {hint}
      <input type="hidden" name="job_id" value={jobId} />
      {action === 'naplanovat' && (
        <input type="date" name="planned_at" required aria-label="Termín realizace" className={`${inputCls} !w-auto !py-1.5 text-sm`} />
      )}
      <button type="submit" disabled={accepting} className={primarySmall}>
        {REPLY_ACTION_TEXT[action]}
      </button>
    </form>
  );
}
