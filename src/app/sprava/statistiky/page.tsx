import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { safeAuth, isAllowed } from '@/auth';
import { getDB } from '@/lib/db';
import { funnelPeriod, loadFunnel, SOURCE_LABELS } from '@/lib/quotes/funnel';
import { LOST_REASONS, type LostReason } from '@/lib/quotes/pipeline';
import SpravaNav from '../SpravaNav';

export const metadata: Metadata = {
  title: 'Statistiky poptávek',
  robots: { index: false, follow: false },
};

const card = 'bg-white rounded-3xl shadow-sm border border-neutral-dark/5 p-6 sm:p-8';
const percent = (value: number | null) => value === null ? '—' : `${value.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} %`;
const date = (value: string) => new Date(value).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' });

export default async function PrehledPage({ searchParams }: { searchParams: Promise<{ od?: string; do?: string }> }) {
  const session = await safeAuth();
  if (!session?.user || !isAllowed(session.user.email)) redirect('/sprava/prihlaseni');

  const now = new Date();
  const params = await searchParams;
  const period = funnelPeriod(params.od, params.do, now);
  const db = getDB();
  const data = db ? await loadFunnel(db, period, now) : null;
  const sources = Object.entries(SOURCE_LABELS) as [keyof typeof SOURCE_LABELS, string][];
  const lossLabels = Object.entries({ ...LOST_REASONS, jine: 'Jiné' }) as [LostReason | 'jine', string][];

  return (
    <main className="min-h-screen bg-neutral-light text-neutral-dark">
      <SpravaNav active="/sprava/statistiky" email={session.user.email} />
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 py-10 space-y-6">
        <h1 className="text-[26px] font-black uppercase italic leading-tight">Statistiky poptávek</h1>
        {!data ? (
          <p className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-amber-900">Databáze není připojená. Statistiky zatím nejsou dostupné.</p>
        ) : (
          <>
            {data.warning.warn && (
              <div role="alert" className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-5 text-amber-950">
                <h2 className="font-black">Pokles poptávek – prověřte přísun nových zakázek</h2>
                <p className="mt-1 text-sm">Poslední ukončený týden: <strong>{data.warning.current}</strong> poptávek. Průměr předchozích čtyř týdnů: <strong>{data.warning.average.toLocaleString('cs-CZ')}</strong>. Počet klesl pod 70 % průměru.</p>
              </div>
            )}
            <section className={card}>
              <h2 className="text-lg font-bold">Poptávky po týdnech</h2>
              <p className="text-sm text-neutral-dark/60 mt-2">Kolik nových poptávek přišlo za posledních 12 týdnů a odkud. Počítají se nové zakázky podle data založení, bez obecných dotazů. Týden začíná pondělím, poslední řádek je týden, který ještě běží.</p>
              <div className="overflow-x-auto mt-4">
                <table className="w-full text-sm text-right">
                  <caption className="sr-only">Poptávky po týdnech a zdrojích</caption>
                  <thead><tr className="border-b border-neutral-light">
                    <th scope="col" className="py-3 pr-4 text-left">Týden od pondělí</th>
                    {sources.map(([key, label]) => <th scope="col" key={key} className="py-3 px-2">{label}</th>)}
                    <th scope="col" className="py-3 pl-2">Celkem</th>
                  </tr></thead>
                  <tbody>{data.weeks.map((week) => (
                    <tr key={week.key} className="border-b border-neutral-light">
                      <th scope="row" className="py-3 pr-4 text-left font-medium whitespace-nowrap">{week.key} · {date(week.start)}{!week.complete && ' (probíhá)'}</th>
                      {sources.map(([key]) => <td key={key} className="py-3 px-2 tabular-nums">{week.sources[key]}</td>)}
                      <td className="py-3 pl-2 font-bold tabular-nums">{week.total}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="text-xs text-neutral-dark/60 mt-4">Varování porovnává poslední ukončený týden s předchozími čtyřmi. Zobrazí se pod 70 % průměru, pokud je průměr alespoň 2 poptávky týdně.</p>
            </section>
            <section className={card}>
              <h2 className="text-lg font-bold">Konverze a ztráty</h2>
              <form action="/sprava/statistiky" method="get" className="flex flex-wrap items-end gap-3 mt-4">
                <label className="text-sm">Zakázky založené od
                  <input type="date" name="od" required defaultValue={period.from} max={funnelPeriod(undefined, undefined, now).to} className="block border border-neutral-dark/20 rounded-lg p-2 mt-1" />
                </label>
                <label className="text-sm">Do (včetně)
                  <input type="date" name="do" required defaultValue={period.to} max={funnelPeriod(undefined, undefined, now).to} className="block border border-neutral-dark/20 rounded-lg p-2 mt-1" />
                </label>
                <button type="submit" className="bg-neutral-dark text-white font-bold rounded-lg px-4 py-2">Zobrazit</button>
              </form>
              <p className="text-sm text-neutral-dark/60 mt-3">Období {date(period.from)}–{date(period.to)}, nejvýše 366 dní. Neplatný výběr obnoví posledních 12 týdnů. Průchod krokem se počítá ze stavu a historie až do dneška, každý krok nejvýše jednou za zakázku. Pozdější krok zahrnuje předchozí kroky; stav Ztraceno sám o sobě nedokládá odeslání nabídky.</p>
              <div className="overflow-x-auto mt-4">
                <table className="w-full text-sm text-right">
                  <caption className="sr-only">Konverze zakázek založených ve zvoleném období</caption>
                  <thead><tr className="border-b border-neutral-light">
                    <th scope="col" className="text-left py-3 pr-3">Krok</th>
                    <th scope="col" className="py-3 px-3">Počet</th>
                    <th scope="col" className="py-3 px-3">Ze všech poptávek</th>
                    <th scope="col" className="py-3 pl-3">Z předchozího kroku</th>
                  </tr></thead>
                  <tbody>{data.steps.map((step) => (
                    <tr key={step.key} className="border-b border-neutral-light">
                      <th scope="row" className="py-3 pr-3 text-left font-medium">{step.label}</th>
                      <td className="py-3 px-3 tabular-nums">{step.count}</td>
                      <td className="py-3 px-3 tabular-nums">{percent(step.percent)}</td>
                      <td className="py-3 pl-3 tabular-nums">{percent(step.previousPercent)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              {data.steps[0].count === 0 && <p className="mt-4 text-sm text-neutral-dark/60">Ve zvoleném období nejsou žádné poptávky.</p>}
              <h3 className="font-bold mt-6">Důvody ztráty</h3>
              <p className="text-sm text-neutral-dark/60 mt-1">Aktuálně ztracené zakázky z vybraného období. Staré volné texty a chybějící důvody patří do „Jiné“.</p>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
                {lossLabels.map(([key, label]) => (
                  <div key={key} className="rounded-xl bg-neutral-light p-3"><dt className="text-sm">{label}</dt><dd className="text-lg font-bold tabular-nums">{data.lost[key]}</dd></div>
                ))}
              </dl>
              <h3 className="font-bold mt-6">První odpověď</h3>
              <p className="text-sm mt-2">{data.response.medianMs === null ? 'Medián zatím nelze spočítat: chybí úspěšná odchozí zpráva.' : <>Medián: <strong>{(data.response.medianMs / 3_600_000).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} h</strong>.</>} Doloženo u {data.response.sample} z {data.response.total} poptávek.</p>
              <p className="text-xs text-neutral-dark/60 mt-2">Kalendářní čas od založení zakázky k první úspěšné odchozí zprávě. Koncepty a interní poznámky se nepočítají. Telefonáty a odpovědi mimo evidenci nejsou zahrnuté; kliknutí na recenzi neprokazuje její napsání.</p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
