import {
  IDLE_MINUTES,
  KEEP_MONTHS,
  SUMMARY_DAYS,
  VISIT_GAP_MINUTES,
  formatDuration,
  loadActivity,
  type ActivityDb,
} from '@/lib/adminActivity';

const th = 'py-3 pr-4 text-left text-[10px] font-black uppercase tracking-widest text-neutral-dark/50';
const num = 'tabular-nums whitespace-nowrap';

function when(iso: string): string {
  return new Date(iso).toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Prague' });
}

function until(from: string, to: string): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });
  if (day(from) !== day(to)) return when(to);
  return new Date(to).toLocaleTimeString('cs-CZ', { timeStyle: 'short', timeZone: 'Europe/Prague' });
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
  return (
    <section className="space-y-8 rounded-3xl border border-neutral-dark/5 bg-white p-6 shadow-sm sm:p-8">
      <div>
        <h1 className="text-lg font-black uppercase italic text-neutral-dark">Přihlášení a čas</h1>
        <p className="mt-2 max-w-3xl text-sm text-neutral-dark/60">
          Čas běží, jen když je okno správy vidět a za posledních {IDLE_MINUTES} minut se v něm něco dělo. Po {VISIT_GAP_MINUTES} minutách bez práce
          začíná nová návštěva. Změny jsou uložení, která správa potvrdila hláškou. Co kdo prohlížel, se neukládá. Záznamy se po{' '}
          {KEEP_MONTHS} měsících mažou.
        </p>
      </div>

      <div className="overflow-x-auto">
        <h2 className="text-sm font-bold text-neutral-dark">Posledních {SUMMARY_DAYS} dní</h2>
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-neutral-light">
              <th className={th}>Kdo</th>
              <th className={th}>Naposledy</th>
              <th className={th}>Návštěvy</th>
              <th className={th}>Čas práce</th>
              <th className={th}>Změny</th>
            </tr>
          </thead>
          <tbody>
            {data.summary.map((row) => (
              <tr key={row.email} className="border-b border-neutral-light/60">
                <td className="py-3 pr-4 font-bold text-neutral-dark">{row.email}</td>
                <td className={`py-3 pr-4 ${num}`}>{row.last_seen_at ? when(row.last_seen_at) : 'zatím bez záznamu'}</td>
                <td className={`py-3 pr-4 ${num}`}>{row.visits}</td>
                <td className={`py-3 pr-4 ${num}`}>{formatDuration(row.active_seconds)}</td>
                <td className={`py-3 pr-4 ${num}`}>{row.edits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto">
        <h2 className="text-sm font-bold text-neutral-dark">Jednotlivé návštěvy</h2>
        {data.visits.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-dark/60">Zatím žádná návštěva.</p>
        ) : (
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="border-b border-neutral-light">
                <th className={th}>Od</th>
                <th className={th}>Do</th>
                <th className={th}>Kdo</th>
                <th className={th}>Zařízení</th>
                <th className={th}>Čas práce</th>
                <th className={th}>Změny</th>
              </tr>
            </thead>
            <tbody>
              {data.visits.map((visit) => (
                <tr key={visit.id} className="border-b border-neutral-light/60">
                  <td className={`py-3 pr-4 ${num}`}>{when(visit.started_at)}</td>
                  <td className={`py-3 pr-4 ${num}`}>{until(visit.started_at, visit.last_seen_at)}</td>
                  <td className="py-3 pr-4">{visit.email}</td>
                  <td className="py-3 pr-4">{visit.device === 'mobil' ? 'Mobil' : 'Počítač'}</td>
                  <td className={`py-3 pr-4 ${num}`}>{formatDuration(visit.active_seconds)}</td>
                  <td className={`py-3 pr-4 ${num}`}>{visit.edits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
