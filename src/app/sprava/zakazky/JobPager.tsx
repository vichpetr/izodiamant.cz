'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ghostBtn } from '../nabidky/ui';
import { recallList, rememberList, type ListMemory } from './listMemory';

/** Zpět na stejné místo v seznamu a předchozí / další zakázka podle posledního filtru. */
export default function JobPager({ jobId }: { jobId: number }) {
  const [memory, setMemory] = useState<ListMemory | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage je jen v prohlížeči
  useEffect(() => setMemory(recallList()), [jobId]);
  const index = memory?.ids.indexOf(jobId) ?? -1;
  const prev = index > 0 ? memory!.ids[index - 1] : null;
  const next = index >= 0 && index < memory!.ids.length - 1 ? memory!.ids[index + 1] : null;
  const cls = `${ghostBtn} inline-flex min-h-11 items-center !bg-white`;
  return (
    <nav aria-label="Pohyb mezi zakázkami" className="flex flex-wrap items-center gap-2">
      <Link prefetch={false} href={memory?.url ?? '/sprava/zakazky'} onClick={() => memory && rememberList({ ...memory, back: true })} className={cls}>← Zakázky</Link>
      {index >= 0 && <span className="px-1 text-xs tabular-nums text-neutral-dark/70">{index + 1} z {memory!.ids.length}</span>}
      {prev && <Link prefetch={false} href={`/sprava/zakazky/${prev}`} className={cls}>Předchozí</Link>}
      {next && <Link prefetch={false} href={`/sprava/zakazky/${next}`} className={cls}>Další zakázka</Link>}
    </nav>
  );
}
