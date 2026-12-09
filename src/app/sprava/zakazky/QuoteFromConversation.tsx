'use client';

import { primarySmall } from '../nabidky/ui';
import { useToastAction, type Action } from '../nabidky/useToastAction';

export default function QuoteFromConversation({ jobId, hasQuotes, action, compact = false }: { jobId: number; hasQuotes: boolean; action: Action; compact?: boolean }) {
  const [formAction, pending] = useToastAction(action);
  return (
    <form action={formAction}>
      <input type="hidden" name="job_id" value={jobId} />
      <button type="submit" disabled={pending} className={compact ? `${primarySmall} w-full min-h-16 !text-sm !tracking-normal !normal-case` : primarySmall}>
        {pending ? 'Vytvářím nabídku…' : compact ? 'Nabídka' : hasQuotes ? 'Vytvořit další nabídku z konverzace' : 'Vytvořit nabídku z konverzace'}
      </button>
    </form>
  );
}
