'use client';

import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Icons } from './Icons';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import calculatorData from '@/data/calculator.json';
import servicesData from '@/data/services.json';
import { cutAreaM2 } from '@/lib/pricing';
import { trackLead } from '@/lib/analytics';
import Turnstile, { TURNSTILE_ENABLED } from './Turnstile';
import { getAttribution } from '@/lib/attribution';

// Ceny v calculator.json jsou sazby za m² řezné plochy (cutAreaM2 v lib/pricing –
// stejný model používají i strukturovaná data na stránkách služeb). Plocha se
// počítá jako délka zdi × tloušťka, takže u silnějšího zdiva roste cena úměrně
// tloušťce.

// Doplňková služba „Zednické a obkladačské práce" – cena je dohodou, takže do
// kalkulačky patří jen jako poptávkový (nepočítaný) mód. Záměrně NENÍ v
// calculator.json, aby nenarušila cenový model za m² (viz skill site-invariants).
const INQUIRY_ID = 'zednicke';
const INQUIRY_LABEL = 'Zednické a obkladačské práce';

interface Service {
  id: string;
  label: string;
  minPrice: number;
  maxPrice: number;
}

interface Material {
  id: string;
  label: string;
  description: string;
  availableServices: Service[];
}

interface FormErrors {
  name?: string;
  phone?: string;
}

export default function PricingCalculator() {
  const [step, setStep] = useState(1);
  const [materialId, setMaterialId] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [thickness, setThickness] = useState<number>(45);
  const [length, setLength] = useState<number>(10);
  
  // Contact info
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    message: ''
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const shouldFocusError = useRef(false);

  useEffect(() => {
    if (!shouldFocusError.current) return;
    shouldFocusError.current = false;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const handleVerify = useCallback((t: string) => setCaptchaToken(t), []);

  const sectionRef = useRef<HTMLDivElement>(null);

  // Selection logic
  const selectedMaterial = useMemo(() => 
    materialId ? (calculatorData as Material[]).find(m => m.id === materialId) : null
  , [materialId]);

  const selectedService = useMemo(() =>
    selectedMaterial ? selectedMaterial.availableServices.find(s => s.id === serviceId) : null
  , [selectedMaterial, serviceId]);

  // Poptávkový mód (cena dohodou) – bez výpočtu, rovnou sběr poptávky do /sprava.
  const isInquiry = materialId === INQUIRY_ID;

  const handleMaterialChange = (id: string) => {
    setMaterialId(id);
    setServiceId(null);
  };

  const calculateRange = () => {
    let candidates: Service[] = [];

    if (selectedService) {
      candidates = [selectedService];
    } else if (selectedMaterial) {
      candidates = selectedMaterial.availableServices;
    } else {
      (calculatorData as Material[]).forEach(m => {
        candidates.push(...m.availableServices);
      });
    }

    const prices: number[] = [];
    const factor = cutAreaM2(length, thickness);
    candidates.forEach(s => {
      prices.push(s.minPrice * factor);
      prices.push(s.maxPrice * factor);
    });

    return {
      min: Math.round(Math.min(...prices)),
      max: Math.round(Math.max(...prices)),
      isFallback: !selectedService
    };
  };

  const range = calculateRange();

  // Plocha, ze které se cena počítá. Zobrazujeme ji u posuvníků i u výsledku,
  // aby bylo z čeho odhad vznikl vidět a nemusel se dopočítávat z hlavy.
  const areaM2 = cutAreaM2(length, thickness);
  const areaLabel = areaM2.toLocaleString('cs-CZ', { maximumFractionDigits: 2 });

  const validate = () => {
    const newErrors: FormErrors = {};
    if (!formData.name.trim()) newErrors.name = 'Jméno je povinné';
    if (!formData.phone.trim()) newErrors.phone = 'Telefon je povinný';
    shouldFocusError.current = true;
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    if (TURNSTILE_ENABLED && !captchaToken) {
      alert('Potvrďte prosím, že nejste robot.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Poptávkový mód posílá jen kontakt + službu (bez rozměrů a ceny) – server
      // to podle materiálu pozná a uloží jako poptávku zednických prací do /sprava.
      const payload = isInquiry
        ? { ...formData, material: INQUIRY_LABEL }
        : {
            ...formData,
            material: selectedMaterial?.label || 'Nevybráno',
            service: selectedService?.label || 'Nevybráno (rozpětí všech variant)',
            thickness,
            length,
            price: `${range.min.toLocaleString('cs-CZ')} - ${range.max.toLocaleString('cs-CZ')} Kč`,
          };
      const response = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, turnstileToken: captchaToken, attribution: getAttribution() }),
      });

      // Bez kontroly stavu hlásila kalkulačka „odesláno“ i při chybě serveru –
      // uživateli zmizela poptávka a jako konverze by se změřilo i selhání.
      if (!response.ok) {
        alert('Něco se nepovedlo.');
        return;
      }

      setIsSubmitted(true);
      // Hodnota = spodní hranice odhadu, aby šlo v Ads později licitovat
      // podle velikosti zakázky. Je to odhad, ne fakturovaná částka.
      // Poptávka zednických prací nemá vypočtenou cenu → posíláme bez value.
      trackLead('kalkulacka', isInquiry
        ? { service: INQUIRY_LABEL }
        : {
            value: range.min,
            currency: 'CZK',
            service: selectedService?.label,
            material: selectedMaterial?.label,
          });
    } catch {
      alert('Chyba při odesílání.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // V tooltipu je titulek „Ceník", takže prefix „Orientační cena" je nadbytečný a
  // dlouhý řetězec navíc přetékal z úzkého boxu. Zobrazujeme jen „od 4 200 Kč / m²".
  const shortPrice = (p: string) => p.replace(/^Orientační cena\s*/i, '').trim();
  const priceListTooltip = [
    { name: "Diamantové lano", price: shortPrice(servicesData["diamantove-lano"].priceRange), href: "/sluzby/diamantove-lano" },
    { name: "Řetězová pila", price: shortPrice(servicesData["retezova-pila"].priceRange), href: "/sluzby/retezova-pila" },
    { name: "Chemická injektáž", price: shortPrice(servicesData["chemicka-injektaz"].priceRange), href: "/sluzby/chemicka-injektaz" }
  ];

  return (
    <section id="calculator" ref={sectionRef} className="py-16 bg-neutral-dark relative overflow-hidden scroll-mt-20">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 blur-[100px] rounded-full pointer-events-none" />
      
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center gap-2 mb-6 relative group w-full">
            <Icons.Calculator className="w-6 h-6 text-primary" />
            <h2 className="text-2xl md:text-4xl font-black text-white uppercase tracking-tight md:tracking-tighter italic leading-none px-2">
              Kalkulačka <span className="text-primary">ceny sanace</span>
            </h2>
            
            <div className="ml-2 relative">
              <div className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-white/60 hover:bg-primary hover:text-neutral-dark transition-all cursor-help border border-white/10 shrink-0">
                <Icons.Info className="w-3 h-3" />
              </div>
              
              <div data-testid="price-tooltip" className="fixed md:absolute top-1/2 left-1/2 md:top-full -translate-x-1/2 md:translate-x-[-50%] -translate-y-1/2 md:translate-y-0 pt-4 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto transition-all duration-300 transform w-[calc(100vw-2rem)] max-w-xs sm:w-80 z-50">
                <div className="bg-neutral-dark border-2 border-primary/30 p-5 rounded-2xl shadow-2xl backdrop-blur-xl text-left mx-auto">
                  <h3 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-4 italic border-b border-white/10 pb-2">Ceník</h3>
                  <div className="space-y-4">
                    {priceListTooltip.map((item, i) => (
                      <div key={i} className="flex justify-between items-center gap-3">
                        <Link href={item.href} className="flex items-center gap-1.5 text-[10px] font-bold text-white/80 hover:text-primary uppercase leading-tight transition-colors min-w-0">
                          <span className="truncate">{item.name}</span>
                          <Icons.ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </Link>
                        <span className="text-[10px] font-black text-primary uppercase whitespace-nowrap shrink-0">{item.price}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 pt-2 border-t border-white/10 text-[8px] text-white/70 font-bold uppercase tracking-widest leading-relaxed">
                    Sazby platí za m² řezné plochy (délka zdi × tloušťka); u silnějšího zdiva se cena úměrně navyšuje.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Step Indicator */}
          {!isSubmitted && (
            <div className="flex items-center gap-4 mb-8">
              <div className="flex items-center gap-2">
                <div className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-all",
                  step === 1 ? "bg-primary text-neutral-dark" : "bg-primary/20 text-primary"
                )}>1</div>
                <span className={cn("text-[10px] font-black uppercase tracking-widest", step === 1 ? "text-white" : "text-white/60")}>Konfigurace</span>
              </div>
              <div className="w-8 h-px bg-white/10" />
              <div className="flex items-center gap-2">
                <div className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black transition-all",
                  step === 2 ? "bg-primary text-neutral-dark" : "bg-white/5 text-white/70"
                )}>2</div>
                <span className={cn("text-[10px] font-black uppercase tracking-widest", step === 2 ? "text-white" : "text-white/60")}>Odeslání</span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white/5 backdrop-blur-xl rounded-[2rem] border-2 border-white/10 p-6 md:p-8 shadow-2xl relative">
            {!isSubmitted ? (
              <div key={step === 1 ? 'step1' : 'step2'}>
                {step === 1 ? (
                  <div className="space-y-8">
                    <div className="grid lg:grid-cols-5 gap-10">
                      {/* Left Side: Inputs (60%) */}
                      <div className="lg:col-span-3 space-y-8">
                        {/* Rozměry – u poptávky zednických prací (cena dohodou) nedávají smysl. */}
                        {!isInquiry && (
                        <div className="space-y-6">
                          <div>
                            <div className="flex justify-between items-end mb-3">
                              <label htmlFor="thickness-range" className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic cursor-pointer">1. Tloušťka zdiva</label>
                              <span className="text-2xl font-black text-white italic leading-none">{thickness} <span className="text-xs font-bold text-white/60 not-italic uppercase tracking-widest ml-1">cm</span></span>
                            </div>
                            <input id="thickness-range" type="range" min="15" max="150" step="5" value={thickness} onChange={(e) => setThickness(parseInt(e.target.value))} className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-primary" />
                          </div>
                          <div>
                            <div className="flex justify-between items-end mb-3">
                              <label htmlFor="length-range" className="text-[10px] font-black text-primary uppercase tracking-[0.2em] italic cursor-pointer">2. Délka zdi</label>
                              <span className="text-2xl font-black text-white italic leading-none">{length} <span className="text-xs font-bold text-white/60 not-italic uppercase tracking-widest ml-1">m</span></span>
                            </div>
                            <input id="length-range" type="range" min="1" max="100" step="1" value={length} onChange={(e) => setLength(parseInt(e.target.value))} className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-primary" />
                          </div>
                          <div className="flex justify-between items-center pt-1 text-[10px] font-black uppercase tracking-[0.2em] italic">
                            <span className="text-white/40">Řezná plocha</span>
                            <span className="text-primary not-italic tracking-widest">{areaLabel} m²</span>
                          </div>
                        </div>
                        )}

                        {/* Selections side-by-side */}
                        <div className="grid md:grid-cols-2 gap-6 pt-6 border-t border-white/5">
                          <div className="space-y-3">
                            <h3 className="text-[9px] font-black text-primary uppercase tracking-[0.2em] mb-2 italic">3. Typ zdiva</h3>
                            <div className="flex flex-col gap-2">
                              {calculatorData.map((m) => (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => handleMaterialChange(m.id)}
                                  className={cn(
                                    "p-2.5 rounded-xl border-2 text-left transition-all",
                                    materialId === m.id ? "border-primary bg-primary/10" : "border-white/10 hover:border-white/30"
                                  )}
                                >
                                  <div className={cn("font-black text-xs uppercase tracking-tight leading-none", materialId === m.id ? "text-primary" : "text-white")}>{m.label}</div>
                                </button>
                              ))}
                              {/* Doplňková služba – cena dohodou, přepne kalkulačku do poptávkového módu. */}
                              <button
                                type="button"
                                onClick={() => handleMaterialChange(INQUIRY_ID)}
                                className={cn(
                                  "p-2.5 rounded-xl border-2 border-dashed text-left transition-all",
                                  isInquiry ? "border-primary bg-primary/10" : "border-white/10 hover:border-white/30"
                                )}
                              >
                                <div className={cn("font-black text-xs uppercase tracking-tight leading-none", isInquiry ? "text-primary" : "text-white")}>{INQUIRY_LABEL}</div>
                                <div className="text-[8px] font-bold uppercase tracking-widest text-white/40 mt-1">Cena dohodou</div>
                              </button>
                            </div>
                          </div>

                          <div className="space-y-3 lg:border-l lg:border-white/5 lg:pl-6">
                            <h3 className="text-[9px] font-black text-primary uppercase tracking-[0.2em] mb-2 italic">4. Technologie</h3>
                            <div className="flex flex-col gap-2">
                              {isInquiry ? (
                                <div className="p-3 rounded-xl border-2 border-dashed border-primary/30 text-white/70 text-[9px] font-bold uppercase tracking-widest leading-relaxed">
                                  Cena dohodou – pokračujte k nezávazné poptávce a popište, o jaké práce jde.
                                </div>
                              ) : !materialId ? (
                                <div className="p-3 rounded-xl border-2 border-dashed border-white/5 text-white/70 text-[9px] font-bold uppercase tracking-widest leading-tight">
                                  Vyberte zdivo
                                </div>
                              ) : (
                                selectedMaterial?.availableServices.map((s) => (
                                  <button
                                    key={s.id}
                                    type="button"
                                    onClick={() => setServiceId(s.id)}
                                    className={cn(
                                      "p-2.5 rounded-xl border-2 text-left transition-all text-xs font-black uppercase tracking-widest",
                                      serviceId === s.id ? "border-primary bg-primary text-neutral-dark" : "border-white/10 text-white/60 hover:border-white/30"
                                    )}
                                  >
                                    {s.label}
                                  </button>
                                ))
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right Side: Result (40%) */}
                      <div className="lg:col-span-2 flex flex-col justify-center lg:border-l lg:border-white/5 lg:pl-10">
                        {isInquiry ? (
                        <div className="bg-primary/10 rounded-2xl p-8 border-2 border-primary/20 text-center relative overflow-hidden h-fit">
                          <div className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-3 italic leading-none">Zednické a obkladačské práce</div>
                          <div className="text-4xl md:text-5xl font-black text-white italic tracking-tighter leading-none mb-4">Cena dohodou</div>
                          <div className="inline-block px-3 py-1 bg-white/5 rounded-full text-[9px] text-white/60 font-black uppercase tracking-widest leading-none">Nezávazná poptávka</div>
                          <p className="mt-4 text-[9px] text-white/70 font-bold leading-relaxed">Rozsah, cenu, dopravu i prohlídku domluvíme individuálně. Pokračujte k poptávce a popište, o jaké práce jde a kde (působíme do cca 50 km od Nových Hradů).</p>
                        </div>
                        ) : (
                        <div className="bg-primary/10 rounded-2xl p-8 border-2 border-primary/20 text-center relative overflow-hidden h-fit">
                          <div className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-3 italic leading-none">
                            {!materialId ? "Rozpětí všech technologií" : !serviceId ? "Rozpětí pro dané zdivo" : "Odhad ceny pro vaši volbu"}
                          </div>
                          <div className="flex flex-col items-center mb-4">
                            <div className="text-4xl md:text-5xl font-black text-white italic tracking-tighter leading-none">
                              {range.min.toLocaleString('cs-CZ')} <span className="text-lg not-italic font-bold text-white/60 uppercase">Kč</span>
                            </div>
                            <div className="text-primary font-black text-2xl my-1">–</div>
                            <div className="text-4xl md:text-5xl font-black text-white italic tracking-tighter leading-none">
                              {range.max.toLocaleString('cs-CZ')} <span className="text-lg not-italic font-bold text-white/60 uppercase">Kč</span>
                            </div>
                          </div>
                          <div className="inline-block px-3 py-1 bg-white/5 rounded-full text-[9px] text-white/60 font-black uppercase tracking-widest leading-none">
                            Nejsme plátci DPH | {selectedService?.label || (selectedMaterial ? "Všechny dostupné metody" : "Všechny varianty")}
                          </div>
                          <p className="mt-4 text-[9px] text-white/70 font-bold leading-relaxed">
                            Orientační odhad pro {length} m zdi o tloušťce {thickness} cm, tedy {areaLabel} m² řezné plochy. Ceny vycházejí ze sazby za m² řezné plochy; u silnějšího zdiva se cena úměrně navyšuje. Cenu zakázky, dopravu i prohlídku domluvíme individuálně. Pro samostatné řezy a nestandardní konstrukce si nechte vypracovat cenovou nabídku.
                          </p>
                        </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-4">
                      <button onClick={() => setStep(2)} className="w-full btn-primary py-6 text-xl uppercase tracking-[0.2em] flex items-center justify-center gap-3 shadow-xl shadow-primary/10 transition-transform active:scale-[0.98]">
                        Pokračovat k odeslání <Icons.ChevronRight className="w-6 h-6" />
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Step 2: Contact Form */
                  <form ref={formRef} onSubmit={handleSubmit} noValidate className="max-w-xl mx-auto space-y-6 py-2">
                    <div className="flex items-center gap-4 mb-6">
                      <button type="button" onClick={() => setStep(1)} className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-white hover:bg-primary hover:text-neutral-dark transition-all">
                        <Icons.ArrowLeft className="w-4 h-4" />
                      </button>
                      <h3 className="text-xl font-black text-white uppercase italic tracking-tight leading-none">Kontaktní údaje</h3>
                    </div>

                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="calc-name" className="block text-[9px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Jméno a příjmení *</label>
                        <input 
                          id="calc-name"
                          aria-required="true"
                          aria-invalid={errors.name ? true : undefined}
                          aria-describedby={errors.name ? 'calc-name-error' : undefined}
                          type="text" value={formData.name} onChange={(e) => { setFormData({ ...formData, name: e.target.value }); if(errors.name) setErrors({...errors, name: undefined}); }}
                          className={cn("w-full bg-white/5 border-2 rounded-xl px-5 py-3.5 outline-none transition-colors text-white font-bold text-sm", errors.name ? "border-red-500/50" : "border-white/10 focus:border-primary")}
                          placeholder="Jan Novák"
                        />
                        {errors.name && <span id="calc-name-error" role="alert" className="text-[9px] text-red-500 font-bold uppercase tracking-widest ml-2">{errors.name}</span>}
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="calc-phone" className="block text-[9px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Telefon *</label>
                        <input 
                          id="calc-phone"
                          aria-required="true"
                          aria-invalid={errors.phone ? true : undefined}
                          aria-describedby={errors.phone ? 'calc-phone-error' : undefined}
                          type="tel" value={formData.phone} onChange={(e) => { setFormData({ ...formData, phone: e.target.value }); if(errors.phone) setErrors({...errors, phone: undefined}); }}
                          className={cn("w-full bg-white/5 border-2 rounded-xl px-5 py-3.5 outline-none transition-colors text-white font-bold text-sm", errors.phone ? "border-red-500/50" : "border-white/10 focus:border-primary")}
                          placeholder="+420 777 888 999"
                        />
                        {errors.phone && <span id="calc-phone-error" role="alert" className="text-[9px] text-red-500 font-bold uppercase tracking-widest ml-2">{errors.phone}</span>}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="calc-email" className="block text-[9px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">E-mail (volitelně)</label>
                      <input 
                        id="calc-email"
                        type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full bg-white/5 border-2 border-white/10 rounded-xl px-5 py-3.5 outline-none focus:border-primary transition-colors text-white font-bold text-sm"
                        placeholder="vas@email.cz"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="calc-message" className="block text-[9px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Doplňující zpráva (volitelně)</label>
                      <textarea 
                        id="calc-message"
                        rows={2} value={formData.message} onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                        className="w-full bg-white/5 border-2 border-white/10 rounded-xl px-5 py-3.5 outline-none focus:border-primary transition-colors text-white font-bold resize-none text-sm"
                        placeholder="Místo realizace, termín..."
                      />
                    </div>

                    {TURNSTILE_ENABLED && <Turnstile onVerify={handleVerify} />}
                    <button type="submit" disabled={isSubmitting} className="w-full btn-primary py-5 text-lg uppercase tracking-[0.2em] flex items-center justify-center gap-3 disabled:opacity-50 shadow-xl shadow-primary/10">
                      {isSubmitting ? 'Odesílám...' : 'Odeslat nezávaznou poptávku'}
                      <Icons.Send className="w-5 h-5" />
                    </button>
                    <p className="text-xs text-neutral-dark/50 font-medium leading-relaxed text-center">
                      Odesláním poptávky berete na vědomí, že vaše údaje zpracováváme za účelem vyřízení poptávky. Podrobnosti najdete v <Link href="/ochrana-udaju" className="underline hover:text-primary">zásadách ochrany osobních údajů</Link>.
                    </p>
                  </form>
                )}
              </div>
            ) : (
              <div key="success" className="flex flex-col items-center justify-center text-center py-16 text-white">
                <div className="w-20 h-20 bg-primary text-neutral-dark rounded-full flex items-center justify-center mb-8 shadow-xl shadow-primary/20">
                  <Icons.CheckCircle2 className="w-10 h-10" />
                </div>
                <h3 className="text-4xl font-black uppercase tracking-tighter italic mb-4 leading-none">Poptávka <br /> úspěšně odeslána!</h3>
                <p className="text-lg text-white/60 font-medium max-w-sm mx-auto mb-10 leading-relaxed">Děkujeme. Brzy se vám ozveme s detailním rozpisem práce a přesnou cenou.</p>
                <button onClick={() => {setIsSubmitted(false); setStep(1); setMaterialId(null); setServiceId(null);}} className="btn-outline border-white/20 hover:bg-white/10 text-white py-3.5 px-10 text-sm">Nová kalkulace</button>
              </div>
            )}
          
        </div>
      </div>
    </section>
  );
}
