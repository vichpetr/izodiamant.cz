import type { ReactNode } from 'react';
import type { EditorSection as SectionId } from './editorSections';
import styles from './QuoteEditor.module.css';

export default function EditorSection({ id, title, summary, mobile, open, onToggle, error, className, children }: {
  id: SectionId;
  title: string;
  summary: string;
  mobile: boolean;
  open: boolean;
  onToggle: () => void;
  error?: string | null;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={`${className} ${mobile ? styles.section : ''}`} data-quote-section={id} data-open={open} data-error={Boolean(error)}>
      {mobile && (
        <h2 className="sm:hidden">
          <button type="button" aria-expanded={open} aria-controls={`quote-section-${id}`} onClick={onToggle}
            className="flex min-h-[64px] w-full items-center gap-3 rounded-3xl px-4 py-3 text-left text-neutral-dark">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-black">{title}</span>
              <span className={`mt-0.5 block text-xs font-medium ${error ? 'text-red-800' : 'text-neutral-dark/70'}`}>
                {error ? `Zkontrolujte: ${error}` : summary}
              </span>
            </span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className={`h-5 w-5 shrink-0 ${open ? 'rotate-90' : ''}`}>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </h2>
      )}
      <div id={`quote-section-${id}`} className={mobile ? `${open ? 'block' : 'hidden'} px-4 pb-4 sm:contents` : 'contents'}>
        {children}
      </div>
    </section>
  );
}
