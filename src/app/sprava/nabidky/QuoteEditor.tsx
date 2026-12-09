'use client';

// Krok 2 – editor nabídky: klient, místo, specifikace zdiva, opakovatelné položky
// (technologie × m² × cena/m²), doprava a texty do PDF. Nahoře pruh se souhrnem
// ceny a tlačítkem „Vygenerovat přílohy“; formulář se ukládá sám po každé změně.
//
// Cena za m² se předvyplní z ceníku v adminu podle kraje zakázky (kraj se odhadne
// z adresy), ale poslední slovo má uživatel – přepsanou cenu nic automaticky
// nemění. Doprava se počítá z vzdálenosti a počtu pracovních dní (plocha / denní
// výkon technologie), nebo se zadá ručně. Návrhy z příloh (krok 1)
// se do formuláře propíšou po kliknutí na „Použít“. U údajů, které doplnila AI,
// je štítek s původem; po ruční změně a uložení zmizí.

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import {
  computeTotals,
  cutArea,
  duplicateVariantTechnologies,
  missingInputs,
  formatArea,
  formatCzk,
  formatNumber,
  pricePerMeter,
  recommendedTechnology,
  suggestedPricePerM2,
  variantsError,
} from '@/lib/quotes/calc';
import {
  DEFAULT_REGION_LABEL,
  REGIONS,
  detectRegion,
  parseTransportCalc,
  regionDistance,
  regionName,
  siteConditions,
  transportCalcFor,
  type Pricing,
  type TransportBreakdown,
  type TransportCalc,
} from '@/lib/quotes/pricing';
import {
  DEFAULT_CONDITIONS,
  MATERIALS,
  TECHNOLOGIES,
  isTechnology,
  parseJsonArray,
  technologyLabel,
  type Quote,
  type QuoteFile,
  type QuoteItem,
  type QuoteMode,
  type TechnologyId,
} from '@/lib/quotes/model';
import { toast } from '../toast';
import { rewriteIntroAction } from './actions';
import { useWizard, type Dims } from './QuoteWizard';
import SuggestionsPanel from './SuggestionsPanel';
import Working from './Working';
import { cardCls, ghostBtn, headingCls, inputCls, labelCls } from './ui';
import { submitWithoutReset, useToastAction, type Action } from './useToastAction';
import EditorSection from './EditorSection';
import { sectionForError, type EditorSection as SectionId } from './editorSections';
import styles from './QuoteEditor.module.css';

interface ItemDraft {
  key: number;
  technology: TechnologyId;
  /** Délka úseku zdi (m) a tloušťka (cm) – z nich se počítá řezná plocha. */
  length: string;
  thickness: string;
  /** Ručně zadaná řezná plocha – jen když délka nebo tloušťka chybí. */
  area: string;
  price: string;
}

const toNum = (v: string) => {
  const n = Number(v.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const toStr = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

let nextKey = 1;

function parseSources(raw: string | null): Record<string, string> {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export default function QuoteEditor({
  quote,
  items: initialItems,
  files,
  pricing,
  saveAction,
  novaSprava = false,
}: {
  quote: Quote;
  items: QuoteItem[];
  /** Aktuální ceník z adminu – ceny podle kraje a sazby dopravy. */
  pricing: Pricing;
  /** Přílohy s rozborem z kroku 1 – vpravo jako „Návrhy z podkladů“. */
  files: QuoteFile[];
  saveAction: Action;
  novaSprava?: boolean;
}) {
  const wizard = useWizard();
  const [f, setF] = useState({
    client_name: quote.client_name,
    client_email: quote.client_email ?? '',
    client_phone: quote.client_phone ?? '',
    site_name: quote.site_name ?? '',
    site_address: quote.site_address ?? '',
    city: quote.city ?? '',
    material: quote.material ?? '',
    thickness_cm: toStr(quote.thickness_cm),
    length_m: toStr(quote.length_m),
    transport_price: quote.transport_price ? String(quote.transport_price) : '',
    region: quote.region ?? '',
    distance_km: toStr(quote.distance_km),
    intro: quote.intro ?? '',
    conditions: (quote.conditions !== null ? parseJsonArray(quote.conditions) : DEFAULT_CONDITIONS).join('\n'),
    note: quote.note ?? '',
  });
  const [mode, setMode] = useState<QuoteMode>(quote.mode);
  // Sazby dopravy uložené u nabídky (snímek ceníku); null = doprava zadaná ručně.
  const [calc, setCalc] = useState<TransportCalc | null>(() => parseTransportCalc(quote.transport_calc));
  // Kraj vybraný ručně se podle adresy už nepřepisuje.
  // Nabídka s hotovým PDF se sama nemění (změna kraje by ji označila za zastaralou).
  const [regionTouched, setRegionTouched] = useState(Boolean(quote.region || quote.pdf_key));
  // Podmínky se skládají podle technologií, dokud je člověk ručně nepřepíše.
  const [conditionsAuto, setConditionsAuto] = useState(() => {
    const text = (quote.conditions !== null ? parseJsonArray(quote.conditions) : DEFAULT_CONDITIONS).join('\n');
    return [siteConditions(pricing, initialItems.map((i) => i.technology)), siteConditions(pricing, [])].some((c) => c.join('\n') === text);
  });
  const [items, setItems] = useState<ItemDraft[]>(() =>
    initialItems.map((i) => ({
      key: nextKey++,
      technology: i.technology,
      length: toStr(i.length_m),
      thickness: toStr(i.thickness_cm),
      area: toStr(i.area_m2),
      price: String(i.price_per_m2),
    })),
  );
  // „Vygenerovat přílohy“ uloží formulář, vytvoří PDF (+ výkaz) a pokračuje na krok 3.
  const [generateError, setGenerateError] = useState<{ snapshot: string; message: string } | null>(null);
  const [formAction, pending] = useToastAction(async (prev, fd) => {
    const result = await saveAction(prev, fd);
    setGenerateError(result && !result.ok ? { snapshot: String(fd.get('__snapshot')), message: result.message } : null);
    return result;
  }, () => wizard?.goTo(3));
  // Štítky „od AI“: uložené z DB + ty, které se právě převzaly z přílohy (do uložení).
  const [sources, setSources] = useState<Record<string, string>>(() => parseSources(quote.field_sources));

  const dropSource = (key: string) =>
    setSources((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  // Ruční přepsání údaje ruší štítek „od AI“.
  const set = (key: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setF((prev) => ({ ...prev, [key]: e.target.value }));
    dropSource(key);
  };
  const price = (technology: TechnologyId, region = f.region) => suggestedPricePerM2(technology, pricing, region || null);

  /**
   * Změna kraje: ceny z ceníku (neupravené ručně) přepne na ceny nového kraje a
   * vzdálenost, pokud je prázdná nebo odpovídá orientační vzdálenosti starého kraje.
   */
  const changeRegion = (region: string) => {
    if (region === f.region) return;
    setItems((prev) => prev.map((i) => (toNum(i.price) === price(i.technology) ? { ...i, price: String(price(i.technology, region)) } : i)));
    setF((prev) => {
      const oldKm = regionDistance(pricing, prev.region || null);
      const keepKm = prev.distance_km !== '' && toNum(prev.distance_km) !== oldKm;
      const km = regionDistance(pricing, region || null);
      return { ...prev, region, distance_km: keepKm ? prev.distance_km : toStr(km) };
    });
    // Ubytování může mít kraj vlastní – u automatické dopravy vezmeme sazby nového kraje.
    if (calc) setCalc(transportCalcFor(pricing, region || null));
  };
  const detectedRegion = detectRegion(f.site_address, f.city);
  // Kraj podle adresy, dokud ho člověk nevybral ručně.
  useEffect(() => {
    if (!regionTouched && detectedRegion && detectedRegion !== f.region) changeRegion(detectedRegion);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reaguje jen na změnu adresy
  }, [detectedRegion, regionTouched]);

  // Přeformulování úvodního odstavce přes AI: původní text se drží, ať jde vrátit.
  const [rewriting, setRewriting] = useState(false);
  const [introBackup, setIntroBackup] = useState<string | null>(null);
  const rewriteIntro = async () => {
    setRewriting(true);
    try {
      const res = await rewriteIntroAction(quote.id, f.intro);
      if (!res.ok) return toast(res.message, 'error');
      setIntroBackup(f.intro);
      setF((prev) => ({ ...prev, intro: res.text }));
      dropSource('intro');
      toast('Text přeformulován – zkontrolujte ho, uloží se automaticky.');
    } catch {
      toast('Přeformulování se nepodařilo, zkuste to znovu.', 'error');
    } finally {
      setRewriting(false);
    }
  };

  const computedArea = cutArea(toNum(f.length_m), toNum(f.thickness_cm));
  const parsedItems: QuoteItem[] = items.map((i, position) => {
    const length_m = toNum(i.length) || null;
    const thickness_cm = toNum(i.thickness) || null;
    return {
      position,
      technology: i.technology,
      length_m,
      thickness_cm,
      area_m2: cutArea(length_m, thickness_cm) ?? toNum(i.area),
      price_per_m2: Math.round(toNum(i.price)),
    };
  });
  const transportFields = {
    mode,
    transport_price: Math.round(toNum(f.transport_price)),
    distance_km: f.distance_km === '' ? null : toNum(f.distance_km),
    transport_calc: calc ? JSON.stringify(calc) : null,
  };
  const totals = computeTotals(transportFields, parsedItems);
  const distanceNum = Number(f.distance_km.replace(/\s/g, '').replace(',', '.'));
  const distanceError =
    f.distance_km.trim() !== '' && (!Number.isFinite(distanceNum) || distanceNum < 0 || distanceNum > 3000)
      ? 'Vzdálenost v km musí být 0–3000. Částku za dopravu zadejte přes „Zadat ručně“.'
      : null;
  const currentCalc = transportCalcFor(pricing, f.region || null);
  const calcOutdated = calc !== null && JSON.stringify(calc) !== JSON.stringify(currentCalc);
  const autoConditions = siteConditions(pricing, items.map((i) => i.technology)).join('\n');
  const conditionsText = conditionsAuto ? autoConditions : f.conditions;

  // Varianty: každá technologie jen jednou (u kombinace se opakovat může).
  const duplicates = duplicateVariantTechnologies(mode, parsedItems);
  const variantsProblem = variantsError(mode, parsedItems);
  const usedTechnologies = new Set(items.map((i) => i.technology));
  // Co chybí k vygenerování příloh – kontroluje se až při kliknutí na „Vygenerovat přílohy“.
  const missing = missingInputs({ ...f, ...transportFields }, parsedItems);
  const [triedGenerate, setTriedGenerate] = useState(false);

  // ─── Automatické ukládání ───────────────────────────────────────────────────
  // Otisk formuláře: když se liší od posledního uloženého, za chvíli se uloží sám.
  const formRef = useRef<HTMLFormElement>(null);
  const snapshot = JSON.stringify([f, mode, parsedItems, sources, calc, conditionsText]);
  const [baseline] = useState(snapshot);
  const [autoState, autoAction, autoSaving] = useActionState<AutoSaveState, FormData>(async (prev, fd) => {
    const snap = String(fd.get('__snapshot') ?? '');
    const res = await saveAction(null, fd);
    const ok = Boolean(res?.ok);
    if (ok) setGenerateError(null);
    return { ok, message: res?.message ?? '', lastOk: ok ? snap : (prev?.lastOk ?? baseline), failed: ok ? null : snap };
  }, null);
  const savedSnapshot = autoState?.lastOk ?? baseline;
  const dirty = snapshot !== savedSnapshot;
  const failedHere = autoState?.failed === snapshot;

  useEffect(() => {
    // Neukládat: beze změny, během ukládání, s chybou, kterou server už vrátil
    // (čeká se na opravu), a s neplatnými variantami nebo bez jména klienta.
    if (!dirty || autoSaving || pending || failedHere || variantsProblem || !f.client_name.trim()) return;
    const timer = setTimeout(() => {
      if (!formRef.current) return;
      const fd = new FormData(formRef.current);
      fd.set('intent', 'save');
      startTransition(() => autoAction(fd));
    }, 1000);
    return () => clearTimeout(timer);
  }, [snapshot, dirty, autoSaving, pending, failedHere, variantsProblem, f.client_name, autoAction]);

  // Neuložené změny při zavírání stránky – prohlížeč se zeptá.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
  const canAddItem = mode !== 'varianty' || usedTechnologies.size < TECHNOLOGIES.length;

  const addItem = () => {
    const recommended = recommendedTechnology(f.material || null, toNum(f.thickness_cm) || null);
    // U variant nabídneme technologii, která tam ještě není.
    const technology =
      mode === 'varianty' && usedTechnologies.has(recommended)
        ? (TECHNOLOGIES.find((t) => !usedTechnologies.has(t.id))?.id ?? recommended)
        : recommended;
    // Varianta pokrývá celou zeď (plná délka); u kombinace je každá položka jen úsek –
    // délku doplní uživatel, tloušťka se předvyplní.
    const fullLength = mode === 'varianty' || items.length === 0;
    setItems((prev) => [
      ...prev,
      {
        key: nextKey++,
        technology,
        length: fullLength ? f.length_m : '',
        thickness: f.thickness_cm,
        area: '',
        price: String(price(technology)),
      },
    ]);
  };
  const updateItem = (key: number, patch: Partial<ItemDraft>) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.key !== key) return i;
        // Změna technologie: cenu z ceníku přepneme, jen když ji uživatel neupravil.
        const repriced =
          patch.technology && toNum(i.price) === price(i.technology)
            ? { price: String(price(patch.technology)) }
            : {};
        return { ...i, ...repriced, ...patch };
      }),
    );
    if (patch.area !== undefined || patch.length !== undefined || patch.thickness !== undefined || patch.technology !== undefined) dropSource('items');
  };

  const applyDims = (a: Dims) => {
    setF((prev) => ({
      ...prev,
      length_m: a.lengthM !== null ? toStr(a.lengthM) : prev.length_m,
      thickness_cm: a.thicknessCm !== null ? toStr(a.thicknessCm) : prev.thickness_cm,
      material: a.material && !prev.material ? a.material : prev.material,
    }));
    setSources((prev) => ({
      ...prev,
      ...(a.lengthM !== null ? { length_m: a.label } : {}),
      ...(a.thicknessCm !== null ? { thickness_cm: a.label } : {}),
      ...(a.material && !f.material ? { material: a.label } : {}),
      ...((a.lengthM !== null && a.thicknessCm !== null) || a.areaM2 !== null ? { items: a.label } : {}),
    }));
    const segments = a.segments ?? [];
    if (segments.length > 1) {
      // Víc úseků s různou tloušťkou (řádky výkazu) → položka za každý úsek, sčítají se.
      const material = f.material || a.material || '';
      setMode('kombinace');
      setItems((prev) =>
        segments.map((seg) => {
          const technology = isTechnology(seg.technology) ? seg.technology : recommendedTechnology(material || null, seg.thicknessCm);
          const same = prev.find((i) => i.technology === technology);
          const byDims = seg.lengthM !== null && seg.thicknessCm !== null;
          return {
            key: nextKey++,
            technology,
            length: byDims ? toStr(seg.lengthM) : '',
            thickness: byDims ? toStr(seg.thicknessCm) : '',
            area: byDims ? '' : toStr(seg.areaM2),
            // Ručně upravenou cenu stejné technologie zachováme, jinak ceník.
            price: same?.price ?? String(price(technology)),
          };
        }),
      );
      return;
    }
    const hasDims = a.lengthM !== null && a.thicknessCm !== null;
    if (hasDims || a.areaM2 !== null) {
      // Rozměry, ze kterých se spočítá řezná plocha; samotná m² jen z výkazu bez VV.
      const dims = hasDims
        ? { length: toStr(a.lengthM), thickness: toStr(a.thicknessCm), area: '' }
        : { length: '', thickness: '', area: toStr(a.areaM2) };
      setItems((prev) => {
        // Kombinace s víc položkami má zeď rozdělenou na úseky (20 m pila + 30 m lano) –
        // tu nepřepisujeme; rozměry se propíšou do specifikace a úseky upraví člověk.
        if (prev.length > 1 && mode === 'kombinace') return prev;
        if (prev.length) return prev.map((i) => ({ ...i, ...dims }));
        const material = f.material || a.material || '';
        const technology = isTechnology(a.technology)
          ? a.technology
          : recommendedTechnology(material || null, a.thicknessCm ?? (toNum(f.thickness_cm) || null));
        return [{ key: nextKey++, technology, ...dims, price: String(price(technology)) }];
      });
    }
  };

  // Tlačítko „Použít“ je v kroku 1 – průvodce mu předá tuhle funkci.
  const applyRef = useRef(applyDims);
  applyRef.current = applyDims;
  useEffect(() => {
    wizard?.registerApply((a) => applyRef.current(a));
  }, [wizard]);

  const [openSection, setOpenSection] = useState<SectionId | null>(null);
  const [invalidField, setInvalidField] = useState<{ section: SectionId; message: string } | null>(null);
  const saveError = failedHere ? autoState?.message : novaSprava && generateError?.snapshot === snapshot ? generateError.message : null;
  const sectionErrors: Partial<Record<SectionId, string>> = {};
  if (triedGenerate) {
    for (const message of missing) {
      const section = sectionForError(message);
      if (section) sectionErrors[section] ??= message;
    }
  }
  if (calc && distanceError) sectionErrors.transport = distanceError.replace('Zadat ručně', 'Pevná částka');
  if (variantsProblem) sectionErrors.technology = variantsProblem;
  if (invalidField) sectionErrors[invalidField.section] = invalidField.message;
  const serverSection = saveError ? sectionForError(saveError) : null;
  if (serverSection) sectionErrors[serverSection] = saveError!;
  const firstErrorSection = (invalidField?.section ?? serverSection ?? Object.keys(sectionErrors)[0]) as SectionId | undefined;
  const firstError = firstErrorSection ? sectionErrors[firstErrorSection] : null;
  useEffect(() => {
    if (novaSprava && firstErrorSection) setOpenSection(firstErrorSection);
  }, [novaSprava, firstErrorSection, firstError]);

  const sectionProps = (id: SectionId, title: string, summary: string) => ({
    id, title, summary, mobile: novaSprava, open: openSection === id,
    onToggle: () => setOpenSection((current) => current === id ? null : id),
    error: sectionErrors[id],
  });
  const desktopHeading = novaSprava ? 'max-sm:hidden' : '';
  const src = (key: string) => sources[key];

  const noVat = 'Nejsme plátci DPH – ceny jsou konečné.';
  return (
    <div className={`space-y-4 ${novaSprava ? styles.editor : ''}`} data-hide-bottom-nav={novaSprava && (!wizard || wizard.step === 2) ? '' : undefined}>
      {/* Souhrn ceny a uložení v kompaktním pruhu nahoře – zůstává vidět při posouvání. */}
      <div className={`sticky top-2 z-30 rounded-2xl border border-neutral-dark/5 bg-white/95 backdrop-blur px-4 py-2.5 shadow-sm ${novaSprava ? styles.summaryBar : ''}`}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className={`flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm flex-1 min-w-0 ${desktopHeading}`} title={noVat}>
            {parsedItems.length === 0 ? (
              <span className="text-neutral-dark/50">Přidejte alespoň jednu technologii.</span>
            ) : mode === 'kombinace' ? (
              <>
                {totals.lines.map((l, i) => (
                  <span key={i} className="text-neutral-dark/60 whitespace-nowrap">
                    {technologyLabel(l.technology)} {formatArea(l.area_m2)} · <span className="text-neutral-dark">{formatCzk(l.workPrice)}</span>
                  </span>
                ))}
                <span className="text-neutral-dark/60 whitespace-nowrap">
                  Doprava <span className="text-neutral-dark">{formatCzk(totals.transport)}</span>
                </span>
                <span className="whitespace-nowrap font-black">
                  Celkem <span className="text-lg">{formatCzk(totals.total)}</span>
                </span>
              </>
            ) : (
              <>
                {totals.lines.map((l, i) => (
                  <span key={i} className="whitespace-nowrap">
                    <span className="text-neutral-dark/60">Varianta {technologyLabel(l.technology)}</span>{' '}
                    <strong>{formatCzk(totals.variantTotals[i])}</strong>
                  </span>
                ))}
                <span className="text-[11px] text-neutral-dark/40 whitespace-nowrap">
                  vč. dopravy {[...new Set(totals.variantTransports)].map((t) => formatCzk(t)).join(' / ')}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className={desktopHeading}><SaveStatus saving={autoSaving} dirty={dirty} state={autoState} failedHere={failedHere} /></span>
            <button
              type="submit"
              form="quote-form"
              name="intent"
              value="generate"
              disabled={pending || autoSaving || Boolean(variantsProblem)}
              onClick={(e) => {
                if (missing.length === 0) return;
                e.preventDefault();
                setTriedGenerate(true);
              }}
              title="Uloží změny a vytvoří PDF nabídky, případně i vyplněný výkaz výměr"
              className="btn-primary text-[11px] py-2 px-4 uppercase tracking-widest disabled:opacity-60"
            >
              {pending ? 'Generuji…' : 'Vygenerovat přílohy'}
            </button>
          </div>
        </div>
        {saveError && <p role="alert" className={`text-[11px] text-red-800 mt-1 ${failedHere ? '' : 'sm:hidden'}`}>Neuloženo: {saveError}</p>}
        {triedGenerate && missing.length > 0 && (
          <p role="alert" className="text-[11px] text-red-800 mt-1">
            Přílohy zatím nejde vygenerovat – doplňte: {missing.join(', ')}.
          </p>
        )}
        {variantsProblem && <p className="text-[11px] text-red-800 mt-1">Nejde uložit – u variant je některá technologie víckrát (viz Technologie a ceny).</p>}
        {pending && (
          <Working
            label="Generuji přílohy…"
            hint="PDF nabídky a vyplněný výkaz (je-li v podkladech). Obvykle 5–20 s; poprvé i s návrhem textu e-mailu."
            className="mt-2"
          />
        )}
      </div>

      <div className={files.length > 0 ? 'grid lg:grid-cols-3 gap-6 items-start' : ''}>
        <div className={files.length > 0 ? 'lg:col-span-2 space-y-6' : 'space-y-6'}>
          <form
            id="quote-form"
            ref={formRef}
            onSubmit={submitWithoutReset((fd) => {
              if (novaSprava && fd.get('intent') === 'save') autoAction(fd);
              else formAction(fd);
            })}
            onInvalidCapture={novaSprava ? (e) => {
              if (window.matchMedia('(min-width: 640px)').matches) return;
              e.preventDefault();
              const field = e.target as HTMLInputElement;
              const section = field.closest<HTMLElement>('[data-quote-section]')?.dataset.quoteSection as SectionId | undefined;
              if (!section) return;
              setInvalidField({ section, message: field.validationMessage });
              setOpenSection(section);
              requestAnimationFrame(() => { field.focus(); field.scrollIntoView({ block: 'center' }); });
            } : undefined}
            onChangeCapture={novaSprava ? () => setInvalidField(null) : undefined}
            className={novaSprava ? 'space-y-3 sm:space-y-6' : 'space-y-6'}
          >
            <input type="hidden" name="id" value={quote.id} />
            <input type="hidden" name="__snapshot" value={snapshot} />
            <input type="hidden" name="mode" value={mode} />
            <input type="hidden" name="items" value={JSON.stringify(parsedItems)} />
            <input type="hidden" name="field_sources" value={JSON.stringify(sources)} />
            <input type="hidden" name="transport_calc" value={calc ? JSON.stringify(calc) : ''} />

            <EditorSection {...sectionProps('client', 'Klient a místo', [f.client_name, f.city || f.site_address].filter(Boolean).join(' · ') || 'Doplňte klienta a místo')} className={cardCls}>
              <h2 className={`${headingCls} mb-4 ${desktopHeading}`}>Klient a místo realizace</h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="Klient *" className="sm:col-span-3" source={src('client_name')}>
                  <input name="client_name" required value={f.client_name} onChange={set('client_name')} className={inputCls} />
                </Field>
                <Field label="E-mail">
                  <input name="client_email" type="email" value={f.client_email} onChange={set('client_email')} className={inputCls} />
                </Field>
                <Field label="Telefon" source={src('client_phone')}>
                  <input name="client_phone" value={f.client_phone} onChange={set('client_phone')} className={inputCls} />
                </Field>
                <Field label="Obec" source={src('city')}>
                  <input name="city" value={f.city} onChange={set('city')} placeholder="např. Polička" className={inputCls} />
                </Field>
                <Field label="Objekt" className="sm:col-span-1" source={src('site_name')}>
                  <input name="site_name" value={f.site_name} onChange={set('site_name')} placeholder="Bytový dům č.p. 575" className={inputCls} />
                </Field>
                <Field label="Adresa" className="sm:col-span-2" source={src('site_address')}>
                  <input name="site_address" value={f.site_address} onChange={set('site_address')} placeholder="Ulice 1. máje, 572 01 Polička" className={inputCls} />
                </Field>
                <Field label="Kraj (ceník a doprava)" className="sm:col-span-1" source={src('region')}>
                  <select
                    name="region"
                    value={f.region}
                    onChange={(e) => {
                      setRegionTouched(true);
                      dropSource('region');
                      changeRegion(e.target.value);
                    }}
                    className={inputCls}
                  >
                    {REGIONS.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                    <option value="">{DEFAULT_REGION_LABEL}</option>
                  </select>
                </Field>
                <p className="sm:col-span-2 self-end pb-2 text-xs text-neutral-dark/50">
                  {detectedRegion
                    ? detectedRegion === f.region
                      ? 'Kraj odhadnutý podle adresy (PSČ / obec) – zkontrolujte.'
                      : (
                        <>
                          Podle adresy: {regionName(detectedRegion)}.{' '}
                          <button type="button" onClick={() => changeRegion(detectedRegion)} className="font-black uppercase tracking-widest text-[11px] text-primary-ink hover:underline">
                            Použít
                          </button>
                        </>
                      )
                    : f.site_address || f.city
                      ? 'Kraj z adresy nepoznán – doplňte PSČ, nebo ho vyberte. Jinak platí výchozí nastavení ceníku.'
                      : 'Kraj se odhadne z adresy; bez něj platí výchozí nastavení ceníku.'}
                </p>
              </div>
            </EditorSection>

            <EditorSection {...sectionProps('wall', 'Zdivo', [MATERIALS.find((m) => m.id === f.material)?.label, computedArea !== null ? formatArea(computedArea) : '', f.thickness_cm ? `${f.thickness_cm} cm` : ''].filter(Boolean).join(' · ') || 'Doplňte rozměry zdiva')} className={cardCls}>
              <h2 className={`${headingCls} mb-4 ${desktopHeading}`}>Specifikace zdiva</h2>
              <div className="grid sm:grid-cols-3 gap-4">
                <Field label="Zdivo" source={src('material')}>
                  <select name="material" value={f.material} onChange={set('material')} className={inputCls}>
                    <option value="">—</option>
                    {MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Tloušťka (cm)" source={src('thickness_cm')}>
                  <input name="thickness_cm" inputMode="decimal" value={f.thickness_cm} onChange={set('thickness_cm')} className={inputCls} />
                </Field>
                <Field label="Délka zdí k řezu (m)" source={src('length_m')}>
                  <input name="length_m" inputMode="decimal" value={f.length_m} onChange={set('length_m')} className={inputCls} />
                </Field>
              </div>
              <p className="mt-3 text-sm text-neutral-dark/60">
                Cena je za m² <strong className="text-neutral-dark">řezné plochy</strong> = délka zdi (m) × tloušťka (m)
                {computedArea !== null && (
                  <>
                    {' '}– tady <strong className="text-neutral-dark">{formatArea(computedArea)}</strong>
                  </>
                )}
                . Ne plocha podlahy ani běžné metry.
                {items.length > 0 && (f.length_m || f.thickness_cm) && (
                  <button
                    type="button"
                    onClick={() => {
                      // U kombinace s úseky jen tloušťka (délky úseků se liší), jinak obojí.
                      const onlyThickness = mode === 'kombinace' && items.length > 1;
                      setItems((prev) =>
                        prev.map((i) => ({
                          ...i,
                          thickness: f.thickness_cm || i.thickness,
                          length: onlyThickness ? i.length : f.length_m || i.length,
                        })),
                      );
                    }}
                    className="ml-3 text-[11px] font-black uppercase tracking-widest text-primary-ink hover:underline"
                  >
                    {mode === 'kombinace' && items.length > 1 ? 'Tloušťku do všech položek' : 'Rozměry do všech položek'}
                  </button>
                )}
              </p>
            </EditorSection>

            <section className={`${cardCls} ${novaSprava ? styles.technologyGroup : ''}`}>
              <EditorSection {...sectionProps('technology', 'Technologie a ceny', totals.lines.map((line) => `${technologyLabel(line.technology)} · ${formatArea(line.area_m2)}`).join(' / ') || 'Přidejte technologii')} className="contents">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className={`${headingCls} ${desktopHeading}`}>Technologie a ceny</h2>
                  <p className="text-[11px] text-neutral-dark/50 mt-1">
                    Cena za m² je předvyplněná z ceníku ({f.region ? regionName(f.region) : DEFAULT_REGION_LABEL.toLowerCase()}) – zkontrolujte ji.
                    {src('items') && <SourceBadge source={src('items')!} prefix="plocha" />}
                  </p>
                </div>
                <div className="flex rounded-xl border-2 border-neutral-light overflow-hidden text-[11px] font-black uppercase tracking-widest">
                  {(['kombinace', 'varianty'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMode(m)}
                      className={`px-3 py-1.5 ${mode === m ? 'bg-neutral-dark text-white' : 'text-neutral-dark/50'}`}
                      title={m === 'kombinace' ? 'Položky se sčítají (např. 20 m² pila + 30 m² lano)' : 'Každá položka je samostatná varianta včetně dopravy'}
                    >
                      {m === 'kombinace' ? 'Kombinace (součet)' : 'Varianty (jedna z nich)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const suggested = price(item.technology);
                  const line = totals.lines[idx];
                  return (
                    <div
                      key={item.key}
                      className={`grid grid-cols-12 gap-3 items-end rounded-2xl p-3 ${novaSprava ? styles.item : ''} ${duplicates.includes(item.technology) ? 'bg-red-50 ring-2 ring-red-200' : 'bg-neutral-light/60'}`}
                    >
                      <Field label="Technologie" className="col-span-12 sm:col-span-3">
                        <select
                          value={item.technology}
                          onChange={(e) => updateItem(item.key, { technology: e.target.value as TechnologyId })}
                          className={inputCls}
                          aria-label={`Technologie položky ${idx + 1}`}
                        >
                          {TECHNOLOGIES.map((t) => (
                            <option
                              key={t.id}
                              value={t.id}
                              // U variant nejde vybrat technologii, kterou má už jiná položka.
                              disabled={mode === 'varianty' && t.id !== item.technology && usedTechnologies.has(t.id)}
                            >
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Délka zdi (m)" className="col-span-4 sm:col-span-2">
                        <input inputMode="decimal" value={item.length} onChange={(e) => updateItem(item.key, { length: e.target.value })} className={inputCls} aria-label={`Délka zdi položky ${idx + 1}`} />
                      </Field>
                      <Field label="Tloušťka (cm)" className="col-span-4 sm:col-span-2">
                        <input inputMode="decimal" value={item.thickness} onChange={(e) => updateItem(item.key, { thickness: e.target.value })} className={inputCls} aria-label={`Tloušťka zdi položky ${idx + 1}`} />
                      </Field>
                      <Field label="Řezná plocha (m²)" className="col-span-4 sm:col-span-2">
                        {cutArea(toNum(item.length), toNum(item.thickness)) !== null ? (
                          // Plocha se počítá – ručně ji zadat nejde, ať se nepromíchají m a m².
                          <div className={`${inputCls} bg-neutral-light/60 text-neutral-dark/70`} aria-label={`Řezná plocha položky ${idx + 1}`}>
                            {formatNumber(line?.area_m2 ?? 0)}
                          </div>
                        ) : (
                          <input
                            inputMode="decimal"
                            value={item.area}
                            onChange={(e) => updateItem(item.key, { area: e.target.value })}
                            placeholder="nebo délka × tl."
                            className={inputCls}
                            aria-label={`Řezná plocha položky ${idx + 1}`}
                          />
                        )}
                      </Field>
                      <Field label="Cena za m² (Kč)" className="col-span-6 sm:col-span-2">
                        <input inputMode="numeric" value={item.price} onChange={(e) => updateItem(item.key, { price: e.target.value })} className={inputCls} aria-label={`Cena za m² položky ${idx + 1}`} />
                      </Field>
                      <div className="col-span-6 sm:col-span-1 flex items-center justify-end pb-2">
                        <button type="button" onClick={() => setItems((prev) => prev.filter((i) => i.key !== item.key))} className="text-neutral-dark/30 hover:text-red-600 text-xl leading-none px-1" aria-label={`Odebrat položku ${idx + 1}`}>
                          ×
                        </button>
                      </div>
                      <p className="col-span-12 -mt-1 text-xs text-neutral-dark/60">
                        {line && line.area_m2 > 0 ? (
                          <>
                            {line.length_m && line.thickness_cm
                              ? `${formatNumber(line.length_m)} m × ${formatNumber(line.thickness_cm)} cm = ${formatArea(line.area_m2)}`
                              : `${formatArea(line.area_m2)} (zadáno ručně – ověřte, že jde o řeznou plochu, ne o plochu podlahy)`}
                            {' × '}
                            {formatCzk(line.price_per_m2)} = <strong className="text-neutral-dark">{formatCzk(line.workPrice)}</strong>
                            {pricePerMeter(line.price_per_m2, line.thickness_cm) !== null && (
                              <span className="text-neutral-dark/40"> · odpovídá {formatCzk(pricePerMeter(line.price_per_m2, line.thickness_cm)!)} za běžný metr zdi</span>
                            )}
                          </>
                        ) : (
                          <span className="text-amber-800">Doplňte délku a tloušťku zdi – řezná plocha se z nich spočítá.</span>
                        )}
                      </p>
                      {toNum(item.price) !== suggested && suggested > 0 && (
                        <p className="col-span-12 -mt-1 text-[11px] text-neutral-dark/50">
                          Ceník ({f.region ? regionName(f.region) : DEFAULT_REGION_LABEL.toLowerCase()}): {formatCzk(suggested)}/m²{' '}
                          <button type="button" onClick={() => updateItem(item.key, { price: String(suggested) })} className="font-black uppercase tracking-widest text-primary-ink hover:underline">
                            Použít
                          </button>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
              {variantsProblem && (
                <p role="alert" className="mt-3 text-sm text-red-800 bg-red-50 rounded-xl px-3 py-2">
                  {variantsProblem}
                </p>
              )}
              <button
                type="button"
                onClick={addItem}
                disabled={!canAddItem}
                title={canAddItem ? undefined : 'U variant je každá technologie jen jednou – všechny už v nabídce jsou.'}
                className="mt-3 text-[11px] font-black uppercase tracking-widest px-3 py-2 rounded-lg bg-primary/15 text-primary-ink hover:bg-primary/25 disabled:opacity-50"
              >
                + Přidat technologii
              </button>

              </EditorSection>
              <EditorSection {...sectionProps('transport', 'Doprava', `${calc ? `Podle km · ${f.distance_km || '—'} km` : 'Pevná částka'} · ${mode === 'varianty' ? [...new Set(totals.variantTransports)].map(formatCzk).join(' / ') : formatCzk(totals.transport)}`)} className="mt-6 rounded-2xl border-2 border-neutral-light p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <h3 className={`text-[11px] font-black uppercase tracking-widest text-neutral-dark ${desktopHeading}`}>Doprava</h3>
                  <div className="flex rounded-xl border-2 border-neutral-light overflow-hidden text-[11px] font-black uppercase tracking-widest">
                    {([true, false] as const).map((auto) => (
                      <button
                        key={String(auto)}
                        type="button"
                        onClick={() => {
                          if (auto && !calc) {
                            setCalc(currentCalc);
                            if (f.distance_km === '') setF((prev) => ({ ...prev, distance_km: toStr(regionDistance(pricing, prev.region || null)) }));
                          }
                          if (!auto && calc) {
                            // Ruční zadání začne z posledního výpočtu; neplatná vzdálenost se zahodí.
                            setF((prev) => ({ ...prev, transport_price: String(totals.transport), distance_km: distanceError ? '' : prev.distance_km }));
                            setCalc(null);
                          }
                        }}
                        aria-pressed={Boolean(calc) === auto}
                        className={`px-3 py-1.5 ${Boolean(calc) === auto ? 'bg-neutral-dark text-white' : 'text-neutral-dark/50'}`}
                      >
                        {novaSprava ? <><span className="sm:hidden">{auto ? 'Podle km' : 'Pevná částka'}</span><span className="hidden sm:inline">{auto ? 'Spočítat' : 'Zadat ručně'}</span></> : auto ? 'Spočítat' : 'Zadat ručně'}
                      </button>
                    ))}
                  </div>
                </div>
                {calc ? (
                  <div className="space-y-3">
                    <div className="grid sm:grid-cols-3 gap-4">
                      <Field label="Vzdálenost – jedna cesta (km)">
                        <input name="distance_km" inputMode="decimal" value={f.distance_km} onChange={set('distance_km')} aria-invalid={Boolean(distanceError)} className={inputCls} />
                        {distanceError && <span className="mt-1 block text-[11px] text-red-800">{novaSprava ? <><span className="sm:hidden">Vzdálenost musí být 0–3000 km. Pro ruční dopravu zvolte „Pevná částka“.</span><span className="hidden sm:inline">{distanceError}</span></> : distanceError}</span>}
                      </Field>
                      <p className="sm:col-span-2 self-end pb-2 text-xs text-neutral-dark/50">
                        {calc.nightRate > 0 ? `Spí se na místě (ubytování ${formatCzk(calc.nightRate)}/noc).` : 'Denně se dojíždí (bez ubytování).'} Předvyplněno z ceníku ({f.region ? regionName(f.region) : DEFAULT_REGION_LABEL.toLowerCase()}) – vzdálenost upravte podle skutečné
                        trasy z Mokré Lhoty.
                      </p>
                    </div>
                    {mode === 'kombinace' || totals.lines.length <= 1 ? (
                      <TransportLine detail={totals.transportDetail} calc={calc} km={toNum(f.distance_km)} />
                    ) : (
                      totals.lines.map((l, i) => (
                        <TransportLine key={i} label={`Varianta ${technologyLabel(l.technology)}`} detail={totals.variantTransportDetails[i]} calc={calc} km={toNum(f.distance_km)} />
                      ))
                    )}
                    <p className="text-[11px] text-neutral-dark/40">
                      Denní výkon: {items.length ? [...new Set(items.map((i) => i.technology))].map((t) => `${technologyLabel(t)} ${formatNumber(calc.m2PerDay[t])} m²/den`).join(', ') : '—'}.
                      {calcOutdated && (
                        <>
                          {' '}
                          <span className="text-amber-800">Sazby se od výpočtu v ceníku změnily.</span>{' '}
                          <button type="button" onClick={() => setCalc(currentCalc)} className="font-black uppercase tracking-widest text-primary-ink hover:underline">
                            Použít aktuální
                          </button>
                        </>
                      )}
                    </p>
                    <input type="hidden" name="transport_price" value={totals.transport} />
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-3 gap-4">
                    <Field label="Doprava (Kč)">
                      <input name="transport_price" inputMode="numeric" value={f.transport_price} onChange={set('transport_price')} className={inputCls} />
                    </Field>
                    <input type="hidden" name="distance_km" value={f.distance_km} />
                    <p className="sm:col-span-2 self-end pb-2 text-xs text-neutral-dark/50">
                      {mode === 'varianty' ? 'Stejná částka se připočte ke každé variantě.' : 'Pevná částka za dopravu.'}
                    </p>
                  </div>
                )}
              </EditorSection>
            </section>

            <EditorSection {...sectionProps('texts', 'Texty do PDF', `${f.intro.trim() ? 'Vlastní úvod' : 'Výchozí úvod'} · ${conditionsText.split('\n').filter((line) => line.trim()).length} technických podmínek`)} className={cardCls}>
              <h2 className={`${headingCls} mb-4 ${desktopHeading}`}>Texty do PDF</h2>
              <div className="space-y-4">
                <Field label="Úvodní odstavec (prázdné = výchozí text)">
                  <textarea name="intro" rows={4} value={f.intro} onChange={set('intro')} className={`${inputCls} resize-y`} />
                </Field>
                <div className="-mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={rewriteIntro} disabled={rewriting || !f.intro.trim()} className={ghostBtn}>
                    {rewriting ? 'AI přeformulovává…' : '✨ Přeformulovat pomocí AI'}
                  </button>
                  {introBackup !== null && !rewriting && (
                    <button
                      type="button"
                      onClick={() => {
                        setF((prev) => ({ ...prev, intro: introBackup }));
                        setIntroBackup(null);
                      }}
                      className={ghostBtn}
                    >
                      Vrátit původní text
                    </button>
                  )}
                  <span className="text-[11px] text-neutral-dark/50">
                    Napište hrubě, co chcete říct (i ústní domluvu) – AI to upraví do nabídky a vezme v úvahu údaje a ceny. Čísla si nevymyslí.
                  </span>
                </div>
                <Field label="Technické podmínky (každá na nový řádek)">
                  <textarea
                    name="conditions"
                    rows={4}
                    value={conditionsText}
                    onChange={(e) => {
                      setConditionsAuto(false);
                      setF((prev) => ({ ...prev, conditions: e.target.value }));
                    }}
                    className={`${inputCls} resize-y`}
                  />
                </Field>
                <p className="-mt-2 text-[11px] text-neutral-dark/50">
                  {conditionsAuto ? (
                    'Voda a elektřina podle použitých technologií (nastavení ceníku). Po ruční úpravě se už nemění.'
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConditionsAuto(true);
                        setF((prev) => ({ ...prev, conditions: autoConditions }));
                      }}
                      className="font-black uppercase tracking-widest text-primary-ink hover:underline"
                    >
                      Podmínky podle technologií
                    </button>
                  )}
                </p>
                <Field label="Interní poznámka (do PDF nejde)">
                  <textarea name="note" rows={2} value={f.note} onChange={set('note')} className={`${inputCls} resize-y`} />
                </Field>
              </div>
            </EditorSection>
          </form>
        </div>

        {/* Sticky jen když se vejde – s návrhy z podkladů může být sloupec delší než okno. */}
        {files.length > 0 && (
          <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
            <SuggestionsPanel
              files={files}
              onApply={(dims) => {
                applyDims(dims);
                toast(`Převzato z „${dims.label}“ – zkontrolujte a uložte.`);
              }}
            />
          </aside>
        )}
      </div>
      {novaSprava && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-neutral-dark/10 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:hidden">
          <div className="min-w-0 flex-1" title={noVat}>
            <p className="text-xs text-neutral-dark/70">{mode === 'varianty' ? 'Varianty včetně dopravy' : 'Celkem · konečná cena'}</p>
            {mode === 'varianty' ? totals.lines.map((line, i) => (
              <p key={i} className="text-xs text-neutral-dark">{technologyLabel(line.technology)} <strong className="whitespace-nowrap">{formatCzk(totals.variantTotals[i])}</strong></p>
            )) : <p className="text-xl font-black text-neutral-dark">{formatCzk(totals.total)}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1">
            <SaveStatus saving={autoSaving} dirty={dirty} state={autoState} failedHere={failedHere} />
            <button type="submit" form="quote-form" name="intent" value="save" disabled={autoSaving || pending}
              className="btn-primary min-h-[44px] px-5 py-3 text-xs uppercase tracking-widest disabled:opacity-60">Uložit</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Rozpis automatické dopravy: dny práce, cesty, ubytování. */
function TransportLine({ label, detail, calc, km }: { label?: string; detail: TransportBreakdown | null; calc: TransportCalc; km: number }) {
  if (!detail || detail.days === 0) {
    return <p className="text-sm text-amber-800">{label ? `${label}: ` : ''}Doplňte vzdálenost a plochu položek – doprava se z nich spočítá.</p>;
  }
  const n = (count: number, one: string, few: string, many: string) => `${count} ${count === 1 ? one : count < 5 ? few : many}`;
  return (
    <p className="text-sm text-neutral-dark/70">
      {label && <span className="font-bold text-neutral-dark">{label}: </span>}
      {n(detail.days, 'den', 'dny', 'dní')} práce · {detail.trips}× cesta tam a zpět (2 × {formatNumber(km)} km × {formatCzk(calc.kmRate)}/km) ={' '}
      {formatCzk(detail.travel)}
      {detail.stay > 0 && ` + ${detail.days} × ${formatCzk(calc.dayRate ?? 0)} cestovné`}
      {detail.nights > 0 && ` + ${n(detail.nights, 'noc', 'noci', 'nocí')} × ${formatCzk(calc.nightRate)} ubytování`} ={' '}
      <strong className="text-neutral-dark">{formatCzk(detail.total)}</strong>
    </p>
  );
}

type AutoSaveState = { ok: boolean; message: string; lastOk: string; failed: string | null } | null;

/** Stav automatického ukládání v pruhu nahoře. */
function SaveStatus({ saving, dirty, state, failedHere }: { saving: boolean; dirty: boolean; state: AutoSaveState; failedHere: boolean }) {
  const [text, cls] = saving
    ? ['Ukládám…', 'text-neutral-dark/50']
    : failedHere
      ? ['Neuloženo', 'text-red-700']
      : dirty
        ? ['Neuložené změny…', 'text-neutral-dark/50']
        : state
          ? ['✓ Uloženo', 'text-emerald-700']
          : ['Ukládá se automaticky', 'text-neutral-dark/40'];
  return (
    <span className={`text-[11px] font-bold whitespace-nowrap ${cls}`} role="status" aria-live="polite">
      {text}
    </span>
  );
}

function Field({ label, className, source, children }: { label: string; className?: string; source?: string; children: React.ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 ${className ?? ''}`}>
      <span className={`${labelCls} flex items-center gap-2`}>
        {label}
        {source && <SourceBadge source={source} />}
      </span>
      {children}
    </label>
  );
}

/** Štítek „doplnila AI“ – odkud údaj je, ať ho člověk ověří. */
function SourceBadge({ source, prefix }: { source: string; prefix?: string }) {
  return (
    <span
      title={`Doplnila AI – ${source}. Po ruční úpravě a uložení štítek zmizí.`}
      className="ml-1 inline-block max-w-[14rem] truncate align-middle normal-case tracking-normal font-bold text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-900"
    >
      AI{prefix ? ` ${prefix}` : ''} · {source}
    </span>
  );
}
