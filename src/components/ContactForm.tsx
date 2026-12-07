'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { Icons } from './Icons';
import { cn } from '@/lib/utils';
import { trackLead } from '@/lib/analytics';
import Turnstile, { TURNSTILE_ENABLED } from './Turnstile';
import { getAttribution } from '@/lib/attribution';

interface FormErrors {
  name?: string;
  phone?: string;
  message?: string;
}

export default function ContactForm() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    message: '',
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

  const validate = () => {
    const newErrors: FormErrors = {};
    if (!formData.name.trim()) newErrors.name = 'Jméno je povinné';
    if (!formData.phone.trim()) newErrors.phone = 'Telefon je povinný';
    if (!formData.message.trim()) newErrors.message = 'Popis projektu je povinný';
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
      const response = await fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          material: 'Obecný dotaz',
          thickness: 0,
          length: 0,
          price: 0,
          turnstileToken: captchaToken,
          attribution: getAttribution(),
        }),
      });

      if (response.ok) {
        setIsSubmitted(true);
        trackLead('kontaktni-formular');
      } else {
        alert('Něco se nepovedlo.');
      }
    } catch {
      alert('Chyba při odesílání.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-24 bg-white relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid lg:grid-cols-2 gap-20 items-start">
          {/* Info Side */}
          <div className="space-y-12 text-foreground">
            <div>
              <h2 className="text-4xl md:text-5xl font-black text-neutral-dark uppercase tracking-tighter italic mb-6 leading-tight">
                Nezávazná <br /><span className="text-primary-ink">poptávka</span>
              </h2>
              <p className="text-lg text-neutral-dark/70 font-medium">
                Máte dotaz nebo chcete domluvit obhlídku? Napište nám.
              </p>
            </div>

            <div className="space-y-8">
              <div className="flex items-center gap-6 group">
                <div className="w-14 h-14 bg-primary flex items-center justify-center rounded-xl shadow-lg shadow-primary/20 transform transition-transform group-hover:scale-110 text-neutral-dark">
                  <Icons.Phone className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[10px] font-black text-primary-ink uppercase tracking-[0.2em] mb-1 italic">Zavolejte nám</div>
                  <div className="flex flex-col">
                    <a href="tel:+420737017012" className="text-xl font-black text-neutral-dark hover:text-primary transition-colors">+420 737 017 012</a>
                    <a href="tel:+420732902754" className="text-xl font-black text-neutral-dark hover:text-primary transition-colors">+420 732 902 754</a>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-6 group">
                <div className="w-14 h-14 bg-primary flex items-center justify-center rounded-xl shadow-lg shadow-primary/20 transform transition-transform group-hover:scale-110 text-neutral-dark">
                  <Icons.Mail className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[10px] font-black text-primary-ink uppercase tracking-[0.2em] mb-1 italic">Napište nám</div>
                  <a href="mailto:info@izodiamant.cz" rel="nofollow" className="text-xl font-black text-neutral-dark hover:text-primary transition-colors">info@izodiamant.cz</a>
                </div>
              </div>

              <div className="flex items-center gap-6 group">
                <div className="w-14 h-14 bg-primary flex items-center justify-center rounded-xl shadow-lg shadow-primary/20 transform transition-transform group-hover:scale-110 text-neutral-dark">
                  <Icons.MapPin className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-[10px] font-black text-primary-ink uppercase tracking-[0.2em] mb-1 italic">Sídlo firmy</div>
                  <address className="text-xl font-black text-neutral-dark not-italic uppercase tracking-tight leading-tight">
                    Mokrá Lhota 26<br />539 44 Nové Hrady
                  </address>
                </div>
              </div>
            </div>

            <div className="p-8 bg-neutral-light rounded-3xl border-2 border-neutral-dark/5">
              <h3 className="font-black uppercase tracking-tight mb-4 italic text-neutral-dark">Prohlídka a cenová nabídka</h3>
              <p className="text-neutral-dark/70 text-sm font-medium leading-relaxed">
                Při sanaci vlhkého zdiva vás navštívíme, změříme vlhkost a navrhneme vhodný postup. Cenu, dopravu i prohlídku domluvíme individuálně předem. Předběžnou cenu zjistíte v kalkulačce, nebo si nechte vypracovat cenovou nabídku.
              </p>
            </div>
          </div>

          {/* Form Side */}
          <div className="bg-neutral-dark rounded-3xl p-8 md:p-12 shadow-2xl relative">
              {!isSubmitted ? (
                <form key="contact-form" ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-6">
                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <label htmlFor="contact-name" className="block text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Jméno a příjmení *</label>
                      <input
                        id="contact-name"
                        aria-required="true"
                        aria-invalid={errors.name ? true : undefined}
                        aria-describedby={errors.name ? 'contact-name-error' : undefined}
                        type="text" value={formData.name} 
                        onChange={(e) => { setFormData({ ...formData, name: e.target.value }); if(errors.name) setErrors({...errors, name: undefined}); }}
                        className={cn("w-full bg-white/5 border-2 rounded-xl px-6 py-4 outline-none transition-colors text-white font-bold", errors.name ? "border-red-500/50" : "border-white/10 focus:border-primary")}
                      />
                      {errors.name && <span id="contact-name-error" role="alert" className="text-[10px] text-red-500 font-bold uppercase tracking-widest ml-2">{errors.name}</span>}
                    </div>
                    <div className="space-y-2">
                      <label htmlFor="contact-phone" className="block text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Telefon *</label>
                      <input
                        id="contact-phone"
                        aria-required="true"
                        aria-invalid={errors.phone ? true : undefined}
                        aria-describedby={errors.phone ? 'contact-phone-error' : undefined}
                        type="tel" value={formData.phone} 
                        onChange={(e) => { setFormData({ ...formData, phone: e.target.value }); if(errors.phone) setErrors({...errors, phone: undefined}); }}
                        className={cn("w-full bg-white/5 border-2 rounded-xl px-6 py-4 outline-none transition-colors text-white font-bold", errors.phone ? "border-red-500/50" : "border-white/10 focus:border-primary")}
                      />
                      {errors.phone && <span id="contact-phone-error" role="alert" className="text-[10px] text-red-500 font-bold uppercase tracking-widest ml-2">{errors.phone}</span>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="contact-email" className="block text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">E-mail (volitelně)</label>
                    <input
                      id="contact-email"
                      type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full bg-white/5 border-2 border-white/10 rounded-xl px-6 py-4 outline-none focus:border-primary transition-colors text-white font-bold"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="contact-message" className="block text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2 italic cursor-pointer">Zpráva / Popis projektu *</label>
                    <textarea
                      id="contact-message"
                      aria-required="true"
                      aria-invalid={errors.message ? true : undefined}
                      aria-describedby={errors.message ? 'contact-message-error' : undefined}
                      rows={4} value={formData.message} 
                      onChange={(e) => { setFormData({ ...formData, message: e.target.value }); if(errors.message) setErrors({...errors, message: undefined}); }}
                      className={cn("w-full bg-white/5 border-2 rounded-xl px-6 py-4 outline-none transition-colors text-white font-bold resize-none", errors.message ? "border-red-500/50" : "border-white/10 focus:border-primary")}
                    ></textarea>
                    {errors.message && <span id="contact-message-error" role="alert" className="text-[10px] text-red-500 font-bold uppercase tracking-widest ml-2">{errors.message}</span>}
                  </div>
                  {TURNSTILE_ENABLED && <Turnstile onVerify={handleVerify} />}
                  <button type="submit" disabled={isSubmitting} className="w-full btn-primary py-6 text-xl uppercase tracking-[0.2em] flex items-center justify-center gap-3 disabled:opacity-50">
                    {isSubmitting ? 'Odesílám...' : 'Odeslat zprávu'}
                    <Icons.Send className="w-6 h-6" />
                  </button>
                  <p className="text-xs text-neutral-dark/50 font-medium leading-relaxed text-center">
                    Odesláním zprávy berete na vědomí, že vaše údaje zpracováváme za účelem vyřízení poptávky. Podrobnosti najdete v <a href="/ochrana-udaju" className="underline hover:text-primary">zásadách ochrany osobních údajů</a>.
                  </p>
                </form>
              ) : (
                <div key="success-contact" className="flex flex-col items-center justify-center text-center py-20 text-white">
                  <div className="w-24 h-24 bg-primary text-neutral-dark rounded-full flex items-center justify-center mb-10 shadow-xl shadow-primary/20">
                    <Icons.CheckCircle2 className="w-12 h-12" />
                  </div>
                  <h3 className="text-4xl font-black uppercase tracking-tighter italic mb-6 leading-none">Zpráva <br /> odeslána!</h3>
                  <p className="text-xl text-white/60 font-medium max-w-md mx-auto leading-relaxed">Děkujeme. Budeme vás kontaktovat co nejdříve.</p>
                </div>
              )}
            
          </div>
        </div>
      </div>
    </section>
  );
}
