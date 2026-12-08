'use client';

import { useToastAction, type Action } from './useToastAction';
import { useConfirmSubmit } from '../useConfirmSubmit';

export default function QuoteActions({
  id,
  deleteAction,
}: {
  id: number;
  deleteAction: Action;
}) {
  const [deleteFormAction, deleting] = useToastAction(deleteAction);
  const { confirmSubmit, dialog } = useConfirmSubmit();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {dialog}
      <details className="relative">
        <summary aria-label="Další možnosti nabídky" className="list-none cursor-pointer rounded-lg px-3 py-2 text-xl font-bold hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink">⋯</summary>
        <form
          className="absolute right-0 z-10 mt-1 min-w-32 rounded-xl border border-neutral-dark/10 bg-white p-2 shadow-lg"
          action={deleteFormAction}
          onSubmit={confirmSubmit({
            title: 'Smazat nabídku',
            message: 'Smaže se nabídka včetně PDF a nahraných plánků. Nejde to vrátit.',
            confirmLabel: 'Smazat',
            danger: true,
          })}
        >
          <input type="hidden" name="id" value={id} />
          <button type="submit" disabled={deleting} className="w-full text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg text-red-700 hover:bg-red-50 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">
            {deleting ? 'Mažu…' : 'Smazat'}
          </button>
        </form>
      </details>
    </div>
  );
}
