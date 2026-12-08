'use client';

import { unstable_isUnrecognizedActionError } from 'next/navigation';

export default function SpravaError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Stránka otevřená před nasazením volá akce staré verze, které nový server nezná.
  const outdated = unstable_isUnrecognizedActionError(error);
  return (
    <main className="mx-auto max-w-xl px-4 pb-20 pt-32 text-neutral-dark">
      <div className="rounded-3xl bg-white p-6 shadow-sm sm:p-10">
        <h1 className="text-2xl font-black">{outdated ? 'Správa má novou verzi' : 'Něco se pokazilo'}</h1>
        <p className="mt-4 leading-relaxed">
          {outdated
            ? 'Zatímco jste měli stránku otevřenou, nasadila se nová verze. Poslední změna se proto neuložila. Načtěte stránku znovu a změnu zopakujte.'
            : 'Akci se nepodařilo dokončit. Zkuste to znovu, případně stránku načtěte znovu.'}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-neutral-dark px-5 py-3 font-bold text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            Načíst znovu
          </button>
          {!outdated && (
            <button
              type="button"
              onClick={reset}
              className="rounded-xl border border-neutral-dark/20 px-5 py-3 font-bold hover:bg-neutral-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              Zkusit znovu
            </button>
          )}
        </div>
        {error.digest && <p className="mt-6 text-xs text-neutral-dark/50">Kód chyby: {error.digest}</p>}
      </div>
    </main>
  );
}
