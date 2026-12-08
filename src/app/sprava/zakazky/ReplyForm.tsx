'use client';

import { useState } from 'react';
import { MAX_MESSAGE_CHARS } from '@/lib/quotes/conversation';
import { inputCls, primarySmall } from '../nabidky/ui';
import { submitWithoutReset, useToastAction, type Action } from '../nabidky/useToastAction';

export default function ReplyForm({ jobId, incomingId, to, subject, action }: { jobId: number; incomingId: number; to: string; subject: string; action: Action }) {
  const [body, setBody] = useState('');
  const [formAction, pending] = useToastAction(action, () => setBody(''));
  return (
    <form onSubmit={submitWithoutReset(formAction)} className="space-y-3 border-t border-neutral-light pt-5">
      <h3 className="font-bold">Odpovědět klientovi</h3>
      <p className="text-sm break-words">Komu: {to} · {subject}</p>
      <input type="hidden" name="job_id" value={jobId} />
      <input type="hidden" name="incoming_id" value={incomingId} />
      <label className="block text-sm">
        Text odpovědi
        <textarea name="body" value={body} onChange={(e) => setBody(e.target.value)} rows={7} maxLength={MAX_MESSAGE_CHARS} required disabled={pending} className={`${inputCls} mt-2`} />
      </label>
      <button type="submit" disabled={pending || !body.trim()} className={primarySmall}>{pending ? 'Odesílám…' : 'Odeslat odpověď'}</button>
    </form>
  );
}
