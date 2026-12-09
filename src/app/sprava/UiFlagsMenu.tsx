'use client';

import ActionForm, { type ActionState } from './ActionForm';

export interface UiFlagOption {
  flag: string;
  label: string;
  description: string;
  on: boolean;
}

export default function UiFlagsMenu({
  options,
  action,
  mobile = false,
}: {
  options: UiFlagOption[];
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  mobile?: boolean;
}) {
  if (options.length === 0) return null;
  return (
    <details className="relative">
      <summary className={`cursor-pointer list-none text-xs font-black uppercase tracking-widest text-white/60 hover:text-white ${mobile ? 'flex min-h-11 items-center rounded-lg px-3' : ''}`}>Vzhled</summary>
      <div className={mobile ? 'space-y-3 rounded-xl bg-white p-4 text-neutral-dark' : 'absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl bg-white p-4 text-neutral-dark shadow-xl'}>
        {options.map((o) => (
          <ActionForm key={o.flag} action={action} className="flex items-start justify-between gap-3">
            <input type="hidden" name="flag" value={o.flag} />
            <input type="hidden" name="on" value={o.on ? '0' : '1'} />
            <span className="text-sm">
              <span className="block font-bold">{o.label}</span>
              <span className="block text-xs text-neutral-dark/60">{o.description}</span>
            </span>
            <button
              type="submit"
              role="switch"
              aria-checked={o.on}
              aria-label={o.label}
              className={`shrink-0 ${mobile ? 'min-h-11 min-w-11' : 'min-h-8'} rounded-full px-3 text-xs font-black uppercase tracking-widest ${o.on ? 'bg-primary text-neutral-dark' : 'bg-neutral-dark/10 text-neutral-dark/70'}`}
            >
              {o.on ? 'Zapnuto' : 'Vypnuto'}
            </button>
          </ActionForm>
        ))}
        <p className="text-xs text-neutral-dark/50">Platí jen pro váš účet.</p>
      </div>
    </details>
  );
}
