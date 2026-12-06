import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { isDbAvailable } from '@/lib/db';
import { listPromptOverrides } from '@/lib/promptsDb';
import { composePrompt, MAX_PROMPT_LENGTH, PROMPTS, promptFingerprint } from '@/lib/quotes/prompts';
import { getWorkerStatus } from '@/lib/quotesWorker';
import SpravaNav from '../SpravaNav';
import { cardCls, headingCls } from '../nabidky/ui';
import ExperimentForm from './ExperimentForm';
import PromptEditor from './PromptEditor';

export const metadata: Metadata = {
  title: 'AI prompty',
  robots: { index: false, follow: false },
};

export default async function PromptsPage() {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const [overrides, status] = await Promise.all([listPromptOverrides(), getWorkerStatus()]);
  const areas = [...new Set(PROMPTS.map((p) => p.area))];
  // Stejný otisk zapisuje quotes-worker k trasám v Langfuse (metadata promptVersion).
  const fingerprints = Object.fromEntries(
    await Promise.all(PROMPTS.map(async (p) => [p.key, await promptFingerprint(composePrompt(p.key, overrides[p.key]?.content?.slice(0, MAX_PROMPT_LENGTH)))] as const)),
  );

  return (
    <main className="min-h-screen bg-neutral-light">
      <SpravaNav active="/sprava/prompty" email={session.user.email} />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <header className="space-y-2">
          <h1 className="text-lg font-black uppercase italic text-neutral-dark">AI prompty</h1>
          <p className="text-sm text-neutral-dark/60 font-medium max-w-2xl">
            Pokyny, podle kterých AI třídí poštu, čte podklady a píše e-maily. Text se píše a ukládá jako markdown (tučné, nadpisy, seznamy) a v záložce „Náhled“ se zobrazí formátovaně. Úprava platí od dalšího volání AI (bez nasazení).
            Výstup AI je vždy jen návrh – ceny počítá kód, ne model. Když se výsledek zhorší, tlačítkem „Vrátit výchozí text“ se vrátíte k původnímu znění.
          </p>
          {!isDbAvailable() && (
            <p className="text-sm font-bold text-amber-800 bg-amber-50 rounded-xl px-4 py-3">Databáze není dostupná – úpravy nelze uložit.</p>
          )}
        </header>

        {areas.map((area) => (
          <section key={area} className="space-y-4">
            <h2 className={headingCls}>{area}</h2>
            {PROMPTS.filter((p) => p.area === area).map((def) => (
              <article key={def.key} className={cardCls}>
                <h3 className="font-black text-neutral-dark">{def.title}</h3>
                <p className="text-sm text-neutral-dark/60 font-medium mt-1 mb-4">{def.description}</p>
                <PromptEditor def={def} override={overrides[def.key] ?? null} model={status?.models?.[def.task] ?? null} fingerprint={fingerprints[def.key]} />
              </article>
            ))}
          </section>
        ))}

        <section className="space-y-4">
          <h2 className={headingCls}>Testovací sada</h2>
          <article className={cardCls}>
            <h3 className="font-black text-neutral-dark">Experiment: čtení výkresů a výkazů</h3>
            <p className="text-sm text-neutral-dark/60 font-medium mt-1 mb-4">
              Přílohy přidané tlačítkem „Do testovací sady“ (u přečtené přílohy v nabídce) AI přečte znovu – se zadaným modelem, nebo s aktuálním –
              a výsledek porovná s údaji, které jste v nabídce potvrdili. Nic se neukládá do nabídek. Výsledky a skóre shody jsou v Langfuse v části Datasets.
            </p>
            <ExperimentForm defaultModel={status?.models?.extract ?? null} />
          </article>
        </section>
      </div>
    </main>
  );
}
