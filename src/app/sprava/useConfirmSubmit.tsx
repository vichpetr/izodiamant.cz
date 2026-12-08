'use client';

import { useEffect, useId, useRef, useState } from 'react';

export type ConfirmOptions = {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
};

/**
 * Potvrzení odeslání formuláře v modalu správy místo prohlížečového confirm().
 * `confirmSubmit(opts)` dej do onSubmit formuláře; po potvrzení se formulář odešle
 * znovu přes requestSubmit se stejným tlačítkem, takže akce běží beze změny.
 */
export function useConfirmSubmit() {
  const [pending, setPending] = useState<{ form: HTMLFormElement; submitter: HTMLElement | null; opts: ConfirmOptions } | null>(null);
  const approved = useRef<HTMLFormElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!pending) return;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPending(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending]);

  const confirmSubmit = (opts: ConfirmOptions) => (e: React.FormEvent<HTMLFormElement>) => {
    if (approved.current === e.currentTarget) {
      approved.current = null;
      return;
    }
    e.preventDefault();
    setPending({ form: e.currentTarget, submitter: (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null, opts });
  };

  const accept = () => {
    if (!pending) return;
    approved.current = pending.form;
    const { form, submitter } = pending;
    setPending(null);
    form.requestSubmit(submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement ? submitter : undefined);
  };

  const dialog = pending && (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4" onClick={() => setPending(null)} role="presentation">
      <div
        className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="text-lg font-black uppercase italic text-neutral-dark">{pending.opts.title}</h2>
        <div className="mt-3 text-sm leading-relaxed text-neutral-dark/80">{pending.opts.message}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setPending(null)}
            className="rounded-lg px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-neutral-dark/60 hover:bg-neutral-light"
          >
            Zrušit
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={accept}
            className={`rounded-lg px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-white ${pending.opts.danger ? 'bg-red-700 hover:bg-red-800' : 'bg-neutral-dark hover:bg-neutral-dark/80'}`}
          >
            {pending.opts.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );

  return { confirmSubmit, dialog };
}
