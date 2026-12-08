'use client';

import { useEffect, useId, useRef, useState } from 'react';

export type ConfirmOptions = {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
};

type Pending = { form: HTMLFormElement; submitter: HTMLElement | null; opts: ConfirmOptions };

/**
 * Potvrzení odeslání formuláře v modalu správy místo prohlížečového confirm().
 * `confirmSubmit(opts)` dej do onSubmit formuláře; po potvrzení se formulář odešle
 * znovu přes requestSubmit se stejným tlačítkem, takže akce běží beze změny.
 * Nativní <dialog> se showModal() drží fokus v modalu a zbytek stránky je inert.
 */
export function useConfirmSubmit() {
  const [pending, setPending] = useState<Pending | null>(null);
  const approved = useRef<HTMLFormElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!pending || !dialog) return;
    if (!dialog.open) dialog.showModal();
    confirmRef.current?.focus();
  }, [pending]);

  const close = (submit: boolean) => {
    if (!pending) return;
    const { form, submitter } = pending;
    dialogRef.current?.close();
    setPending(null);
    if (submit) {
      approved.current = form;
      form.requestSubmit(submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement ? submitter : undefined);
    } else {
      submitter?.focus();
    }
  };

  const confirmSubmit = (opts: ConfirmOptions) => (e: React.FormEvent<HTMLFormElement>) => {
    if (approved.current === e.currentTarget) {
      approved.current = null;
      return;
    }
    e.preventDefault();
    setPending({ form: e.currentTarget, submitter: (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null, opts });
  };

  const dialog = pending && (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close(false);
      }}
      onClick={(e) => e.target === e.currentTarget && close(false)}
      className="w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/50"
    >
      <div className="p-6 sm:p-8">
        <h2 id={titleId} className="text-lg font-black uppercase italic text-neutral-dark">{pending.opts.title}</h2>
        <div className="mt-3 text-sm leading-relaxed text-neutral-dark/80">{pending.opts.message}</div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => close(false)}
            className="rounded-lg px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-neutral-dark/60 hover:bg-neutral-light"
          >
            Zrušit
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => close(true)}
            className={`rounded-lg px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-white ${pending.opts.danger ? 'bg-red-700 hover:bg-red-800' : 'bg-neutral-dark hover:bg-neutral-dark/80'}`}
          >
            {pending.opts.confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );

  return { confirmSubmit, dialog };
}
