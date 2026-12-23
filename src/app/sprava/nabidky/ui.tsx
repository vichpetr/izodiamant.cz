import { cn } from '@/lib/utils';
import { QUOTE_STATUSES, type QuoteStatus } from '@/lib/quotes/model';

export const inputCls = 'w-full border-2 border-neutral-dark/15 rounded-xl px-4 py-2.5 font-medium outline-none focus:border-primary bg-white';
export const labelCls = 'text-sm font-bold text-neutral-dark';
export const cardCls = 'bg-white rounded-[22px] border border-neutral-dark/10 p-4 sm:p-5';
export const headingCls = 'text-[17px] font-bold leading-snug text-neutral-dark';
export const titleCls = 'text-[26px] font-black uppercase italic leading-tight [overflow-wrap:anywhere]';
export const mutedCls = 'text-sm text-neutral-dark/70';
/** Odkaz v textu: název zakázky, zákazníka, nabídky. */
export const linkCls = 'font-bold text-primary-ink underline-offset-4 hover:underline rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';
const btn = 'text-sm font-bold rounded-[10px] px-[13px] py-[9px] min-h-11 sm:min-h-10 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-ink';
export const ghostBtn = `${btn} bg-neutral-light text-neutral-dark hover:bg-neutral-dark/10`;
export const primarySmall = `${btn} bg-primary/30 text-primary-ink hover:bg-primary/45`;
export const darkBtn = `${btn} bg-neutral-dark text-primary hover:bg-neutral-dark/80`;

const STATUS_STYLE: Record<QuoteStatus, string> = {
  koncept: 'bg-neutral-light text-neutral-dark/70',
  ceka_na_udaje: 'bg-amber-100 text-amber-900',
  pripraveno: 'bg-violet-100 text-violet-900',
  vygenerovano: 'bg-primary/20 text-primary-ink',
  odeslano: 'bg-sky-100 text-sky-900',
  prijato: 'bg-emerald-100 text-emerald-900',
  odmitnuto: 'bg-red-100 text-red-800',
};

export function StatusBadge({ status }: { status: QuoteStatus }) {
  return (
    <span className={cn('inline-block text-[13px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap', STATUS_STYLE[status])}>
      {QUOTE_STATUSES[status] ?? status}
    </span>
  );
}

export function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  // Pevná časová zóna: stejný výstup na serveru (UTC) i v prohlížeči – jinak nesedí hydratace.
  return isNaN(d.getTime()) ? '—' : d.toLocaleString('cs-CZ', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Prague' });
}

export function fileUrl(key: string): string {
  return `/sprava/nabidky/soubor?key=${encodeURIComponent(key)}`;
}

/** Obrázkový náhled přílohy (u PDF první vykreslená stránka). */
export function previewUrl(fileId: number): string {
  return `/sprava/nabidky/soubor?preview=${fileId}`;
}
