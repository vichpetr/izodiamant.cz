'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { JOB_FILTERS, jobFilter } from '@/lib/quotes/jobList';
import { recallList, rememberList, type ListMemory } from './listMemory';

const cls = 'inline-flex min-h-10 items-center rounded text-sm font-bold text-primary-ink underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';

/** „Zakázky: Vše „říha““ podle toho, odkud se přišlo. */
function backLabel(memory: ListMemory | null): string {
  if (!memory) return 'Zakázky';
  const params = new URLSearchParams(memory.url.split('?')[1] ?? '');
  const q = params.get('q');
  return `Zakázky: ${JOB_FILTERS[jobFilter(params.get('filtr'))]}${q ? ` „${q}“` : ''}`;
}

/** Zpět na stejné místo v seznamu a předchozí / další zakázka podle posledního filtru. */
export default function JobPager({ jobId }: { jobId: number }) {
  const [memory, setMemory] = useState<ListMemory | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage je jen v prohlížeči
  useEffect(() => setMemory(recallList()), [jobId]);
  const index = memory?.ids.indexOf(jobId) ?? -1;
  const step = (label: string, to: number | undefined) => to
    ? <Link prefetch={false} href={`/sprava/zakazky/${to}`} className={cls}>{label}</Link>
    : <span aria-disabled="true" className={`${cls} pointer-events-none opacity-40`}>{label}</span>;
  return (
    <nav aria-label="Pohyb mezi zakázkami" className="flex flex-wrap items-center justify-between gap-x-4">
      <Link prefetch={false} href={memory?.url ?? '/sprava/zakazky'} onClick={() => memory && rememberList({ ...memory, back: true })} className={cls}>← {backLabel(memory)}</Link>
      {index >= 0 && <span className="flex gap-2.5">{step('Předchozí', memory!.ids[index - 1])}{step('Další zakázka', memory!.ids[index + 1])}</span>}
    </nav>
  );
}
