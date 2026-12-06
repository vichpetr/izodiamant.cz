'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { BackfillCounts } from '@/lib/quotes/backfill';
import { runBackfillAction } from './actions';
import { LABELS } from './labels';

type Totals = Omit<BackfillCounts, 'hotovo'>;

/** Spouští přenos po dávkách, dokud server nehlásí hotovo; sčítá, co se udělalo. */
export default function BackfillRunner({ pending }: { pending: number }) {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [totals, setTotals] = useState<Totals | null>(null);

  async function run() {
    setState('running');
    setMessage('');
    let sum: Totals | null = null;
    for (let round = 1; round <= 50; round++) {
      const res = await runBackfillAction();
      if (!res.ok) {
        setState('error');
        setMessage(res.message);
        return;
      }
      const { hotovo, ...counts } = res.counts;
      sum = sum
        ? (Object.fromEntries((Object.keys(sum) as (keyof Totals)[]).map((k) => [k, sum![k] + counts[k]])) as Totals)
        : counts;
      setTotals(sum);
      if (hotovo) {
        setState('done');
        router.refresh();
        return;
      }
      setMessage(`Dávka ${round} hotová, pokračuji…`);
    }
    setState('error');
    setMessage('Ani po 50 dávkách to nedoběhlo – napište vývojáři.');
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={run}
        disabled={state === 'running' || pending === 0}
        className="bg-neutral-dark text-white text-xs font-black uppercase tracking-widest px-5 py-3 rounded-xl disabled:opacity-40"
      >
        {state === 'running' ? 'Přenáším…' : pending === 0 ? 'Vše je přeneseno' : 'Přenést historii'}
      </button>
      {message && <p className={state === 'error' ? 'text-red-600 text-sm' : 'text-neutral-dark/60 text-sm'}>{message}</p>}
      {state === 'done' && <p className="text-green-700 text-sm font-bold">Hotovo.</p>}
      {totals && (
        <ul className="text-sm text-neutral-dark/70 space-y-1">
          {Object.entries(totals).map(([k, v]) => (
            <li key={k}>
              {LABELS[k as keyof Totals]}: <strong>{v}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
