'use client';

import { useActionState } from 'react';
import { optOutAction, type OptOutState } from './actions';

export default function OptOutForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<OptOutState, FormData>(optOutAction, { done: false, error: null });
  if (state.done) {
    return (
      <p role="status" className="mt-6 rounded-2xl bg-primary/15 p-4 font-bold text-neutral-dark">
        Hotovo, další obchodní sdělení od nás už nedostanete. Když nám znovu pošlete poptávku nebo dotaz, samozřejmě odpovíme.
      </p>
    );
  }
  return (
    <form action={action} className="mt-6">
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-xl bg-neutral-dark px-6 py-3 text-sm font-bold uppercase tracking-wider text-primary hover:opacity-90 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
      >
        {pending ? 'Odhlašuji…' : 'Odhlásit se'}
      </button>
      {state.error && <p role="alert" className="mt-4 text-sm font-bold text-red-700">{state.error}</p>}
    </form>
  );
}
