'use client';

import { primarySmall } from '../nabidky/ui';
import { useToastAction, type Action } from '../nabidky/useToastAction';

export default function QuoteFromConversation({ jobId, hasQuotes, action }: { jobId: number; hasQuotes: boolean; action: Action }) {
  const [formAction, pending] = useToastAction(action);
  return (
    <form action={formAction}>
      <input type="hidden" name="job_id" value={jobId} />
      <button type="submit" disabled={pending} className={primarySmall}>
        {pending ? 'Vytvářím nabídku…' : hasQuotes ? 'Vytvořit další nabídku z konverzace' : 'Vytvořit nabídku z konverzace'}
      </button>
    </form>
  );
}
