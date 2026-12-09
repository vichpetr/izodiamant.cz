'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cardCls, headingCls, primarySmall, ghostBtn } from '../nabidky/ui';

type Section = { title: string; summary: string; content: ReactNode };

export default function MobileJobDetail({
  header, quickActions, nextStep, nextStepAt, nextStepCard, reply, canReply,
  conversation, fullConversation, conversationSummary, hasMore, sections,
}: {
  header: ReactNode;
  quickActions: ReactNode;
  nextStep: string | null;
  nextStepAt: string;
  nextStepCard: ReactNode;
  reply: ReactNode;
  canReply: boolean;
  conversation: ReactNode;
  fullConversation: ReactNode;
  conversationSummary: string;
  hasMore: boolean;
  sections: Section[];
}) {
  const [showAll, setShowAll] = useState(false);
  const [panel, setPanel] = useState<'reply' | 'stage'>('reply');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const conversationId = useId();

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 640px)');
    const closeOnDesktop = () => {
      if (desktop.matches) dialogRef.current?.close();
    };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  const open = (panel: 'reply' | 'stage', button: HTMLButtonElement) => {
    openerRef.current = button;
    setPanel(panel);
    dialogRef.current?.showModal();
  };

  return (
    <div className="space-y-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:hidden">
      {header}
      <div className="grid grid-cols-3 gap-2">{quickActions}</div>
      <section className={`${cardCls} !p-4 space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={headingCls}>Další krok</h2>
          <button type="button" className={`${ghostBtn} min-h-11`} onClick={(event) => open('stage', event.currentTarget)}>Upravit</button>
        </div>
        <p className="font-bold break-words">{nextStep || 'Bez připomínky'}</p>
        {nextStepAt && <p className="text-sm text-neutral-dark/70">{nextStepAt}</p>}
      </section>
      <div className="space-y-2">
        <details className={`${cardCls} !p-0 overflow-hidden`}>
          <summary className="min-h-14 cursor-pointer px-4 py-3 focus-visible:outline-primary-ink">
            <span className="font-bold">Konverzace</span>
            <span className="block text-sm text-neutral-dark/70 break-words">{conversationSummary}</span>
          </summary>
          <div className="px-4 pb-4 space-y-4">
            <div id={conversationId}>{showAll ? fullConversation : conversation}</div>
            {hasMore && <button type="button" aria-expanded={showAll} aria-controls={conversationId} className={`${ghostBtn} min-h-11`} onClick={() => setShowAll(!showAll)}>{showAll ? 'Zobrazit méně' : 'Zobrazit vše'}</button>}
            {!canReply && reply}
          </div>
        </details>
        {sections.map((section) => (
          <details key={section.title} className={`${cardCls} !p-0 overflow-hidden`}>
            <summary className="min-h-14 cursor-pointer px-4 py-3 focus-visible:outline-primary-ink">
              <span className="font-bold">{section.title}</span>
              <span className="block text-sm text-neutral-dark/70 break-words">{section.summary}</span>
            </summary>
            <div className="px-4 pb-4 space-y-3 text-sm break-words [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_button]:min-h-11">{section.content}</div>
          </details>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-dark/10 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="flex gap-3">
          <button type="button" disabled={!canReply} className={`${primarySmall} min-h-12 flex-1`} onClick={(event) => open('reply', event.currentTarget)}>Odpovědět</button>
          <button type="button" className={`${ghostBtn} min-h-12 flex-1`} onClick={(event) => open('stage', event.currentTarget)}>Změnit stav</button>
        </div>
      </div>
      <dialog ref={dialogRef} aria-labelledby={titleId} onClose={() => openerRef.current?.focus()}
        className="w-[calc(100%-2rem)] max-w-lg max-h-[85dvh] overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl backdrop:bg-black/50 [&_button]:min-h-11 [&_input:not([type=hidden])]:min-h-11 [&_select]:min-h-11">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 id={titleId} className={headingCls}>{panel === 'reply' ? 'Odpovědět' : 'Akce zakázky'}</h2>
          <button type="button" autoFocus className={`${ghostBtn} min-h-11`} onClick={() => dialogRef.current?.close()}>Zavřít</button>
        </div>
        {panel === 'reply' ? reply : nextStepCard}
      </dialog>
    </div>
  );
}
