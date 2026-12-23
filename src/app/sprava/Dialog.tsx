'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { darkBtn, ghostBtn } from './nabidky/ui';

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
      className={`w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-[520px]'} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-white p-0 text-left text-neutral-dark shadow-2xl backdrop:bg-black/50`}
    >
      <div className="p-5 sm:p-[22px]">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-[17px] font-bold">{title}</h2>
          <button type="button" aria-label="Zavřít" onClick={() => ref.current?.close()} className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-2xl leading-none text-neutral-dark/60 hover:bg-neutral-light">×</button>
        </div>
        <div className="mt-2 space-y-4 text-[15px]">{children}</div>
      </div>
    </dialog>
  );
}

/** Spodní řádek okna: Zrušit a potvrzení vpravo. */
export function DialogFoot({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-1">
      <button type="button" onClick={(e) => e.currentTarget.closest('dialog')?.close()} className={ghostBtn}>Zrušit</button>
      {children}
    </div>
  );
}

export const confirmBtn = darkBtn;
export const dangerBtn = 'text-sm font-bold rounded-[10px] px-[13px] py-[9px] min-h-11 sm:min-h-10 bg-red-700 text-white hover:bg-red-800 disabled:opacity-50';
/** Volba s vysvětlením (radio nebo checkbox v rámečku). */
export const optCls = 'flex cursor-pointer gap-2.5 rounded-xl border-2 border-neutral-dark/10 px-3 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-primary/10';
