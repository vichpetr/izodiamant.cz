import {
  IDLE_MINUTES,
  KEEP_MONTHS,
  SUMMARY_DAYS,
  VISIT_GAP_MINUTES,
  formatDuration,
  loadActivity,
  type ActivityDb,
} from '@/lib/adminActivity';
import { fmtWhen } from '@/lib/quotes/jobList';
import { cardCls, headingCls, mutedCls } from '../nabidky/ui';

const th = 'px-2 py-2.5 text-left text-[13px] font-bold text-neutral-dark/70';
const td = 'border-t border-neutral-dark/10 px-2 py-2.5 align-top';
const num = 'tabular-nums whitespace-nowrap';

/** Ve stejný den stačí čas. */
function until(from: string, to: string, now: Date): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
  return day(from) === day(to) ? new Date(to).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Prague' }) : fmtWhen(to, now);
}

export default async function ActivityOverview({ db, admins }: { db: ActivityDb | null; admins: string[] }) {
  let data: Awaited<ReturnType<typeof loadActivity>> | null = null;
  try {
    data = db ? await loadActivity(db, admins) : null;
  } catch (error) {
    console.warn('Přehled aktivity se nenačetl:', error instanceof Error ? error.message : error);
  }
  if (!data) {
    return <section className="rounded-3xl border border-neutral-dark/5 bg-white p-6 text-neutral-dark/60">Přehled teď není k dispozici.</section>;
  }
  const now = new Date();
  const longest = Math.max(1, ...data.summary.map((row) => row.active_seconds));
  return (
    <>
      <section className={cardCls}>
        <h2 className={headingCls}>Posledních {SUMMARY_DAYS} dní</h2>
        <div className="overflow-x-auto">
          <table className="mt-2.5 w-full min-w-[560px] text-[15px]">
            <thead><tr>{['Kdo', 'Naposledy', 'Návštěv', 'Aktivní čas', 'Úprav'].map((label) => <th key={label} className={`${th} ${label === 'Aktivní čas' ? 'w-[34%]' : ''}`}>{label}</th>)}</tr></thead>
            <tbody>
              {data.summary.map((row) => (
                <tr key={row.email}>
                  <td className={`${td} font-bold`}>{row.email}</td>
                  <td className={`${td} ${num}`}>{row.last_seen_at ? fmtWhen(row.last_seen_at, now) : 'zatím bez záznamu'}</td>
                  <td className={`${td} ${num}`}>{row.visits}</td>
                  <td className={`${td} ${num}`}>
                    {formatDuration(row.active_seconds)}
                    {row.active_seconds > 0 && <div aria-hidden="true" className="h-2.5 min-w-2.5 rounded-full bg-primary" style={{ width: `${(row.active_seconds / longest) * 100}%` }} />}
                  </td>
                  <td className={`${td} ${num}`}>{row.edits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={cardCls}>
        <h2 className={headingCls}>Návštěvy</h2>
        {data.visits.length === 0 ? <p className={`${mutedCls} mt-3`}>Zatím žádná návštěva.</p> : (
          <div className="overflow-x-auto">
            <table className="mt-2.5 w-full min-w-[560px] text-[15px]">
              <thead><tr>{['Kdy', 'Kdo', 'Aktivně', 'Zařízení', 'Co udělal'].map((label) => <th key={label} className={th}>{label}</th>)}</tr></thead>
              <tbody>
                {data.visits.map((visit) => (
                  <tr key={visit.id}>
                    <td className={`${td} ${num}`}>{fmtWhen(visit.started_at, now)} až {until(visit.started_at, visit.last_seen_at, now)}</td>
                    <td className={td}>{visit.email}</td>
                    <td className={`${td} ${num}`}>{formatDuration(visit.active_seconds)}</td>
                    <td className={td}>{visit.device === 'mobil' ? 'mobil' : 'počítač'}</td>
                    <td className={`${td} ${num}`}>{visit.edits === 0 ? 'jen prohlížení' : `${visit.edits} ${visit.edits === 1 ? 'úprava' : visit.edits < 5 ? 'úpravy' : 'úprav'}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className={`${mutedCls} mt-3`}>
          Čas běží, jen když je okno vidět a člověk v posledních {IDLE_MINUTES} minutách klikl, psal nebo posouval stránku. Po {VISIT_GAP_MINUTES} minutách
          bez práce začíná nová návštěva. Co kdo prohlížel, se neukládá, záznamy se po {KEEP_MONTHS} měsících mažou.
        </p>
      </section>
    </>
  );
}
