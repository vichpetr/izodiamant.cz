'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

/** Okno správy nad nativním <dialog>: drží fokus, zavře se Esc, křížkem i klepnutím mimo. */
export default function Dialog({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className={`w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white p-0 text-left text-neutral-dark shadow-2xl backdrop:bg-black/50`}
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-black uppercase italic">{title}</h2>
          <button type="button" aria-label="Zavřít" onClick={() => ref.current?.close()} className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-neutral-dark/60 hover:bg-neutral-light">×</button>
        </div>
        <div className="mt-4 space-y-4 text-sm">{children}</div>
      </div>
    </dialog>
  );
}

export const confirmBtn = 'min-h-11 rounded-lg bg-neutral-dark px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-white hover:bg-neutral-dark/80 disabled:opacity-50';
export const dangerBtn = 'min-h-11 rounded-lg bg-red-700 px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-white hover:bg-red-800 disabled:opacity-50';
