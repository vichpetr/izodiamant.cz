'use client';

// Rozesílka: text podle skupiny (A/B), příloha PDF, oslovení každého příjemce, náhled
// a odeslání po jednom (stav u každého příjemce). Uložená rozesílka hlídá, aby nikdo
// nedostal e-mail dvakrát, i když se odeslání přeruší a spustí znovu.

import { useMemo, useState } from 'react';
import { MAX_ATTACHMENT_BYTES, campaignEmail, type CampaignPreset } from '@/lib/quotes/campaign';
import type { Segment } from '@/lib/quotes/customers';
import { cardCls, ghostBtn, headingCls, inputCls, labelCls } from '../../nabidky/ui';
import { toast } from '../../toast';
import { createCampaignAction, sendCampaignRecipientAction } from '../actions';

export interface ComposerRecipient {
  customerId: number;
  name: string;
  email: string;
  salutation: string;
  hasSalutation: boolean;
  optedOut: boolean;
}

type SendState = 'ceka' | 'odesila' | 'odeslano' | 'chyba' | 'odhlasen' | 'probiha';

const STATE_LABELS: Record<SendState, string> = {
  ceka: 'Čeká',
  odesila: 'Odesílá se…',
  odeslano: 'Odesláno',
  chyba: 'Chyba',
  odhlasen: 'Odhlášen – přeskočeno',
  probiha: 'Už se odesílá jinde',
};

const norm = (email: string) => email.trim().toLowerCase();

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('Soubor se nepodařilo načíst.'));
    reader.readAsDataURL(file);
  });
}

export default function CampaignComposer({
  recipients: initial,
  presets,
  initialPreset,
  adminEmail,
}: {
  recipients: ComposerRecipient[];
  presets: Record<Segment, CampaignPreset>;
  initialPreset: Segment;
  adminEmail: string;
}) {
  const [preset, setPreset] = useState<Segment>(initialPreset);
  const [name, setName] = useState(presets[initialPreset].name);
  const [subject, setSubject] = useState(presets[initialPreset].subject);
  const [body, setBody] = useState(presets[initialPreset].body);
  const [recipients, setRecipients] = useState(initial.filter((r) => !r.optedOut));
  const [attachment, setAttachment] = useState<{ name: string; base64: string; size: number } | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [campaignId, setCampaignId] = useState<number | null>(null);
  const [states, setStates] = useState<Record<string, { state: SendState; error?: string }>>({});
  const [busy, setBusy] = useState(false);
  const skipped = initial.filter((r) => r.optedOut);

  const applyPreset = (s: Segment) => {
    setPreset(s);
    setName(presets[s].name);
    setSubject(presets[s].subject);
    setBody(presets[s].body);
  };

  const previewRecipient = recipients[Math.min(previewIndex, recipients.length - 1)];
  const preview = useMemo(
    () => campaignEmail({ salutation: previewRecipient?.salutation ?? null, body, optOutUrl: 'https://izodiamant.cz/odhlasit/…' }).html,
    [previewRecipient?.salutation, body],
  );

  const locked = campaignId !== null;

  const onFile = async (file: File | undefined) => {
    if (!file) return setAttachment(null);
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== 'application/pdf')) return toast('Příloha musí být PDF.', 'error');
    if (file.size > MAX_ATTACHMENT_BYTES) return toast('Příloha je větší než 3 MB.', 'error');
    try {
      setAttachment({ name: file.name, base64: await readBase64(file), size: file.size });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Soubor se nepodařilo načíst.', 'error');
    }
  };

  const draft = (list: { customerId: number | null; email: string; name: string; salutation: string | null }[], label: string) => ({
    name: label,
    subject,
    body,
    attachment: attachment ? { name: attachment.name, base64: attachment.base64 } : null,
    recipients: list,
  });

  async function runSend(id: number, emails: string[]) {
    for (const email of emails) {
      setStates((prev) => ({ ...prev, [email]: { state: 'odesila' } }));
      const result = await sendCampaignRecipientAction(id, email);
      setStates((prev) => ({ ...prev, [email]: { state: result.status as SendState, error: result.error } }));
    }
  }

  async function sendTest() {
    setBusy(true);
    try {
      const sample = previewRecipient;
      const res = await createCampaignAction(draft([{ customerId: null, email: adminEmail, name: 'Zkouška', salutation: sample?.salutation ?? null }], `TEST – ${name}`));
      if (!res.ok) return toast(res.message, 'error');
      const result = await sendCampaignRecipientAction(res.id, res.recipients[0]);
      if (result.status === 'odeslano') toast(`Zkušební e-mail odešel na ${adminEmail}.`, 'success');
      else toast(result.error ?? `Zkouška: ${result.status}`, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function sendAll() {
    if (!recipients.length) return;
    if (!window.confirm(`Opravdu odeslat e-mail „${subject}“ ${recipients.length} příjemcům?`)) return;
    setBusy(true);
    try {
      let id = campaignId;
      let emails = recipients.map((r) => norm(r.email));
      if (id === null) {
        const res = await createCampaignAction(draft(recipients.map((r) => ({ customerId: r.customerId, email: r.email, name: r.name, salutation: r.salutation })), name));
        if (!res.ok) return toast(res.message, 'error');
        id = res.id;
        emails = res.recipients;
        setCampaignId(id);
      } else {
        // Opakované spuštění: jen ti, kterým to ještě neodešlo.
        emails = emails.filter((e) => states[e]?.state !== 'odeslano' && states[e]?.state !== 'odhlasen');
      }
      await runSend(id, emails);
      toast('Rozesílka doběhla, zkontrolujte stav u příjemců.', 'success');
    } finally {
      setBusy(false);
    }
  }

  const done = Object.values(states).filter((s) => s.state === 'odeslano').length;
  const failed = Object.values(states).filter((s) => s.state === 'chyba').length;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <section className={cardCls} aria-labelledby="text">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="text" className={headingCls}>Text e-mailu</h2>
            <div className="flex gap-2" role="group" aria-label="Předvyplněný text">
              {(['A', 'B'] as const).map((s) => (
                <button key={s} type="button" disabled={locked} onClick={() => applyPreset(s)} aria-pressed={preset === s}
                  className={`${ghostBtn} ${preset === s ? '!bg-primary/20 !text-primary-ink' : ''}`}>
                  {s === 'A' ? 'Text pro zákazníky' : 'Text pro poptávky'}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <label className="flex flex-col gap-1"><span className={labelCls}>Název rozesílky (jen pro vás)</span>
              <input value={name} onChange={(e) => setName(e.target.value)} disabled={locked} maxLength={120} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Předmět</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} disabled={locked} maxLength={200} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Text (oslovení a podpis se doplní samy, odstavce oddělte prázdným řádkem)</span>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} disabled={locked} rows={10} maxLength={10_000} className={inputCls} /></label>
            <label className="flex flex-col gap-1"><span className={labelCls}>Příloha (PDF do 3 MB)</span>
              <input type="file" accept="application/pdf,.pdf" disabled={locked} onChange={(e) => onFile(e.target.files?.[0])} className="text-sm" />
              {attachment && <span className="text-xs text-neutral-dark/60">{attachment.name} · {(attachment.size / 1024).toFixed(0)} kB</span>}
              {!attachment && <span className="text-xs text-amber-700">Bez přílohy – pokud text zmiňuje přání v příloze, nahrajte PDF.</span>}
            </label>
          </div>
        </section>

        <section className={cardCls} aria-labelledby="prijemci">
          <h2 id="prijemci" className={`${headingCls} mb-1`}>Příjemci ({recipients.length})</h2>
          <p className="mb-4 text-xs text-neutral-dark/50">Oslovení se uloží ke kontaktu, pokud ho ještě nemá. Žluté = obecné „Dobrý den,“.</p>
          <ul className="space-y-3">
            {recipients.map((r, i) => {
              const s = states[norm(r.email)];
              return (
                <li key={r.email} className="rounded-xl border border-neutral-dark/10 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <button type="button" onClick={() => setPreviewIndex(i)} className="text-left font-bold hover:underline">{r.name} <span className="font-normal text-neutral-dark/50">{r.email}</span></button>
                    <div className="flex items-center gap-2">
                      {s && <span className={`text-xs font-bold ${s.state === 'odeslano' ? 'text-green-700' : s.state === 'chyba' ? 'text-red-700' : 'text-neutral-dark/60'}`} title={s.error}>{STATE_LABELS[s.state]}{s.error ? ` – ${s.error}` : ''}</span>}
                      {!locked && (
                        <button type="button" onClick={() => setRecipients((prev) => prev.filter((x) => x.email !== r.email))} className="text-xs text-neutral-dark/40 hover:text-red-700" aria-label={`Odebrat ${r.name}`}>Odebrat</button>
                      )}
                    </div>
                  </div>
                  <input
                    value={r.salutation}
                    disabled={locked}
                    onChange={(e) => setRecipients((prev) => prev.map((x) => (x.email === r.email ? { ...x, salutation: e.target.value } : x)))}
                    aria-label={`Oslovení – ${r.name}`}
                    className={`mt-2 w-full rounded-lg border px-3 py-1.5 text-sm outline-none focus:border-primary ${r.hasSalutation || r.salutation !== 'Dobrý den,' ? 'border-neutral-light' : 'border-amber-300 bg-amber-50'}`}
                  />
                </li>
              );
            })}
          </ul>
          {skipped.length > 0 && (
            <p className="mt-4 text-xs text-neutral-dark/60">Vynecháno (odhlášení z rozesílek): {skipped.map((r) => r.name).join(', ')}</p>
          )}
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={sendTest} disabled={busy || !subject.trim() || !body.trim()} className={ghostBtn}>Poslat zkušebně mně</button>
          <button type="button" onClick={sendAll} disabled={busy || !recipients.length || !subject.trim() || !body.trim()}
            className="rounded-xl bg-neutral-dark px-5 py-3 text-[11px] font-black uppercase tracking-widest text-primary hover:opacity-90 disabled:opacity-50">
            {busy ? 'Odesílám…' : locked ? 'Zkusit znovu neodeslané' : `Odeslat ${recipients.length} příjemcům`}
          </button>
          {locked && <span className="text-sm font-bold text-neutral-dark/70">Odesláno {done} z {recipients.length}{failed ? `, chyby ${failed}` : ''}</span>}
        </div>
      </div>

      <section className={`${cardCls} lg:sticky lg:top-4 self-start`} aria-labelledby="nahled">
        <h2 id="nahled" className={`${headingCls} mb-1`}>Náhled</h2>
        <p className="mb-3 text-xs text-neutral-dark/50">
          Předmět: <strong>{subject}</strong>{previewRecipient ? ` · pro ${previewRecipient.name}` : ''}{attachment ? ` · příloha ${attachment.name}` : ''}
        </p>
        <iframe title="Náhled e-mailu" srcDoc={preview} sandbox="" className="h-[640px] w-full rounded-2xl border border-neutral-light bg-neutral-light" />
      </section>
    </div>
  );
}
