'use client';

import { useEffect, useState } from 'react';
import { matchesText } from '@/lib/quotes/jobList';
import { inputCls } from '../nabidky/ui';
import { targetOptionsAction, type TargetOption } from '../zakazky/crmActions';
import type { MergeCandidate } from './CustomerActions';

const candidate = (o: TargetOption): MergeCandidate => ({ id: o.id, name: o.name, contact: o.contact, jobs: o.jobs.length });

/** Vyhledání druhého zákazníka ke sloučení. */
export default function CustomerPicker({ excludeId, onPick }: { excludeId: number; onPick: (self: MergeCandidate, other: MergeCandidate) => void }) {
  const [options, setOptions] = useState<TargetOption[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    targetOptionsAction().then((list) => live && setOptions(list), () => live && setOptions([]));
    return () => { live = false; };
  }, []);
  const self = options?.find((o) => o.id === excludeId);
  const shown = (options ?? []).filter((o) => o.id !== excludeId && matchesText(q, [o.name, o.contact], o.contact)).slice(0, 30);
  return (
    <>
      <label className="block"><span className="mb-2 block font-bold">Hledat</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Jméno, e-mail nebo telefon" className={inputCls} /></label>
      {!options && <p role="status">Načítám…</p>}
      <ul className="max-h-72 divide-y divide-neutral-light overflow-y-auto">
        {self && shown.map((o) => (
          <li key={o.id}><button type="button" onClick={() => onPick(candidate(self), candidate(o))} className="min-h-11 w-full rounded-lg px-2 py-2 text-left hover:bg-neutral-light"><strong className="block">{o.name}</strong><span className="text-neutral-dark/70">{o.contact || 'bez kontaktu'}</span></button></li>
        ))}
        {options && shown.length === 0 && <li className="py-3">Nikdo neodpovídá hledání.</li>}
      </ul>
    </>
  );
}
