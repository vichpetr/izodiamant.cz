import type { JobSummary } from '@/lib/quotes/jobList';
import { LOST_STAGE, REALIZED_STAGES, stageLabel } from '@/lib/quotes/pipeline';

const pill = 'inline-block whitespace-nowrap rounded-full px-[11px] py-[3px] text-[13px] font-bold';

/** Stav zakázky a „Čeká na nás“, všude stejně. */
export default function Pills({ job, onGray = false }: { job: Pick<JobSummary, 'stage'> & { waiting?: number }; onGray?: boolean }) {
  const tone = job.stage === LOST_STAGE ? 'bg-red-100 text-red-800'
    : (REALIZED_STAGES as readonly string[]).includes(job.stage) ? 'bg-emerald-100 text-emerald-900'
      : onGray ? 'bg-white text-neutral-dark' : 'bg-neutral-light text-neutral-dark';
  return (
    <span className="flex flex-wrap gap-1">
      <span className={`${pill} ${tone}`}>{stageLabel(job.stage)}</span>
      {job.waiting === 1 && <span className={`${pill} bg-amber-100 text-amber-900`}>Čeká na nás</span>}
    </span>
  );
}
