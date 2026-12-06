'use client';

import { ghostBtn } from '../nabidky/ui';
import { useToastAction } from '../nabidky/useToastAction';
import { runExperimentAction } from './actions';

/** Spuštění experimentu nad testovací sadou v Langfuse (čtení výkresů a výkazů). */
export default function ExperimentForm({ defaultModel }: { defaultModel: string | null }) {
  const [run, running] = useToastAction(runExperimentAction);
  return (
    <form action={run} className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-bold text-neutral-dark/60">
        Model
        <input
          name="model"
          placeholder={defaultModel ?? 'zen:claude-opus-5-5'}
          className="block mt-1 border-2 border-neutral-light rounded-lg px-2 py-1 text-xs w-56 outline-none focus:border-primary font-mono"
        />
      </label>
      <label className="text-xs font-bold text-neutral-dark/60">
        Název běhu (volitelné)
        <input name="name" className="block mt-1 border-2 border-neutral-light rounded-lg px-2 py-1 text-xs w-56 outline-none focus:border-primary" />
      </label>
      <button type="submit" disabled={running} className={ghostBtn}>
        {running ? 'Spouštím…' : 'Spustit experiment'}
      </button>
    </form>
  );
}
