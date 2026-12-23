'use client';

// Fáze 2: stav čtení schránky + posledně zpracované e-maily. Tlačítko spustí
// kontrolu hned (jinak běží cron každých 15 min, pokud je INBOX_ENABLED).

import Link from 'next/link';
import type { InboxRow } from '@/lib/quotesDb';
import type { WorkerStatus } from '@/lib/quotesWorker';
import { cardCls, fmtDateTime, ghostBtn, headingCls, mutedCls } from './ui';
import Working from './Working';
import { MessageTargetButton } from '../zakazky/MessageTarget';
import { useToastAction, type Action } from './useToastAction';

const STATUS_LABEL: Record<string, string> = {
  nabidka: 'Poptávka → nabídka',
  dotaz: 'Dotaz',
  odpoved: 'Odpověď',
  ignorovano: 'Ostatní',
  chyba: 'Chyba',
};

export default function InboxPanel({
  status,
  inbox,
  pollAction,
  retryAction,
}: {
  status: WorkerStatus | null;
  inbox: InboxRow[];
  pollAction: Action;
  retryAction: Action;
}) {
  const [pollFormAction, polling] = useToastAction(pollAction);
  const [retryFormAction] = useToastAction(retryAction);

  if (!status) {
    return (
      <section className={`${cardCls} text-sm text-neutral-dark/60`}>
        <strong className="text-neutral-dark">Služba nabídek není připojená.</strong> Ve <code>wrangler.toml</code> musí být <code>QUOTES</code> jako <strong>Service binding</strong> (ne proměnná prostředí) na <code>izodiamant-quotes</code>, resp. <code>izodiamant-quotes-preview</code> – viz deployment.MD §3.1. Bez ní nefunguje PDF, AI ani schránka.
      </section>
    );
  }

  const last = status.lastPoll;
  const isFree = (m: InboxRow) => !m.quote_id && !m.job_id && !m.customer_id && m.status !== 'chyba';
  const unassigned = inbox.filter((m) => m.status === 'dotaz' && isFree(m));
  const linkCls = 'text-[13px] font-bold text-primary-ink hover:underline';
  const place = (m: InboxRow) => {
    if (m.job_id) return <Link prefetch={false} href={`/sprava/zakazky/${m.job_id}`} className={linkCls}>Zakázka</Link>;
    if (m.customer_id) return <Link prefetch={false} href={`/sprava/zakaznici/${m.customer_id}`} className={linkCls}>Zákazník</Link>;
    if (m.quote_id) return <Link prefetch={false} href={`/sprava/nabidky?id=${m.quote_id}`} className={linkCls}>Nabídka</Link>;
    return isFree(m) ? <MessageTargetButton inboxKey={`schranka-${m.id}`} label="Přiřadit zákazníkovi…" title="Přiřadit zprávu" /> : null;
  };
  return (
    <section id="schranka" className={`${cardCls} scroll-mt-24 space-y-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={headingCls}>Příchozí pošta</h2>
        <form action={pollFormAction}>
          <button type="submit" disabled={polling || !status.mailboxConfigured} className={ghostBtn}>{polling ? 'Kontroluji…' : 'Zkontrolovat schránku'}</button>
        </form>
      </div>
      <p className={mutedCls}>{unassigned.length ? 'Tyto zprávy zatím nepatří k žádnému zákazníkovi.' : 'Nic nečeká na zařazení.'}</p>
      {polling && <Working label="Kontroluji schránku…" hint="Ruční kontrola bere až 3 nové zprávy; přílohy se čtou na pozadí." />}
      {unassigned.length > 0 && (
        <ul>
          {unassigned.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-t border-neutral-dark/10 px-1 py-[13px]">
              <div className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]">
                <strong>{m.subject || 'Bez předmětu'}</strong>
                <p className={mutedCls}>{[m.from_name, m.from_email].filter(Boolean).join(', ') || 'Neznámý odesílatel'} · {fmtDateTime(m.received_at ?? m.processed_at)}</p>
                {m.summary && <p className={mutedCls}>{m.summary}</p>}
              </div>
              <MessageTargetButton inboxKey={`schranka-${m.id}`} label="Přiřadit zákazníkovi…" title="Přiřadit zákazníkovi" />
            </li>
          ))}
        </ul>
      )}

      {(inbox.length > 0 || last) && (
        <details className="border-t border-neutral-dark/10 pt-3">
          <summary className="cursor-pointer text-sm font-bold text-neutral-dark/70">Zpracované e-maily ({inbox.length})</summary>
          <p className={`${mutedCls} mt-2`}>
            Schránka {status.mailbox ?? 'není nastavená'}{status.environment !== 'production' && ` (${status.environment})`}. Čtení {status.inboxEnabled ? 'každých 15 minut' : 'vypnuté'}, odesílání {status.sendEnabled ? 'zapnuté' : 'vypnuté, ukládají se jen koncepty'}.
            {last && ` Poslední kontrola ${fmtDateTime(last.at)}: ${last.skipped ?? `nových ${last.checked}, poptávek ${last.created}${last.questions ? `, dotazů ${last.questions}` : ''}${last.errors ? `, chyb ${last.errors}` : ''}`}.`}
          </p>
          <ul className="mt-3 divide-y divide-neutral-light text-sm">
            {inbox.map((m) => (
              <li key={m.id} className="py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-neutral-dark/40 text-xs w-28">{fmtDateTime(m.received_at ?? m.processed_at)}</span>
                <span className="font-medium">{m.from_name || m.from_email || '—'}</span>
                <span className="text-neutral-dark/60 flex-1 min-w-[12rem] truncate" title={m.summary ?? undefined}>
                  {m.subject}
                  {m.status === 'dotaz' && m.summary && <span className="block text-xs text-neutral-dark/40 truncate">{m.summary}</span>}
                </span>
                <span className={`text-[13px] font-bold ${m.status === 'chyba' ? 'text-red-700' : 'text-neutral-dark/40'}`}>
                  {STATUS_LABEL[m.status] ?? m.status}
                </span>
                {place(m)}
                {m.status === 'chyba' && (
                  <form action={retryFormAction} className="flex items-center gap-2">
                    <input type="hidden" name="inbox_id" value={m.id} />
                    <span className="text-xs text-red-700" title={m.error ?? ''}>{m.error?.slice(0, 60)}</span>
                    <button type="submit" className="text-[13px] font-bold text-neutral-dark/60 hover:text-neutral-dark">Zkusit znovu</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
