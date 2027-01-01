import Link from 'next/link';
import { Icons } from './Icons';
import HeroBadges from './HeroBadges';
import HeroPhoto, { type HeroPhotoItem } from './HeroPhoto';
import { allReferences } from '@/lib/references';
import type { ReviewSummary } from '@/lib/reviewSummary';

const FIRST_PHOTO: HeroPhotoItem = {
  id: 'most',
  src: '/images/references/04-2026_most/1.jpeg',
  alt: 'Podřezání cihelného zdiva řetězovou pilou v Mostě s vloženou hydroizolací ve vodorovném řezu',
  title: 'Sanace cihelného zdiva, Most',
};

const HERO_PHOTOS: HeroPhotoItem[] = [
  FIRST_PHOTO,
  ...allReferences
    .filter((ref) => (ref.category ?? 'sanace') === 'sanace' && ref.image !== FIRST_PHOTO.src)
    .map((ref) => ({ id: ref.id, src: ref.image, alt: `${ref.technology}: ${ref.title}`, title: ref.title })),
];

export default function Hero({ initialSummary }: { initialSummary?: ReviewSummary }) {
  const content = {
    h1: "Podřezání zdiva a sanace vlhkosti. Váš dům si zaslouží suché základy.",
    desc: "Odborně podřezáváme a izolujeme vlhké zdivo diamantovým lanem, řetězovou pilou i chemickou injektáží po celé ČR. Dům trvale zbavíme vzlínající vlhkosti a plísní. Vracíme zdraví vaší stavbě.",
    cta_calc: "Orientační kalkulace",
  };

  return (
    <section className="relative pt-24 pb-10 sm:pt-28 sm:pb-12 lg:pt-32 lg:pb-16 overflow-hidden bg-neutral-light">
      <div className="absolute inset-0 z-0">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-neutral-light z-10" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-transparent to-transparent" />
        <div className="w-full h-full opacity-[0.02] pointer-events-none" style={{ backgroundImage: 'radial-gradient(#000 0.5px, transparent 0.5px), radial-gradient(#000 0.5px, #f8f9fa 0.5px)', backgroundSize: '20px 20px', backgroundPosition: '0 0, 10px 10px' }} />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="grid lg:grid-cols-2 items-start gap-8 sm:gap-10 lg:gap-12">
          <div className="order-1 lg:text-left">
            <h1 className="text-3xl sm:text-5xl xl:text-6xl font-black text-neutral-dark tracking-tight sm:tracking-tighter mb-5 sm:mb-6 text-balance uppercase italic leading-[1.1] sm:leading-[0.95]">
              {content.h1.split('. ')[0]}. <br className="hidden sm:block" />
              <span className="text-primary-ink">{content.h1.split('. ')[1]}</span>
            </h1>

            {/* Bez vstupní framer-motion animace: tento blok obsahuje LCP prvek (popisek).
                Gating přes opacity:0 do hydratace posouval LCP na mobilu na ~10 s. */}
            <div>
              <p className="max-w-2xl mx-auto lg:mx-0 text-base sm:text-lg text-neutral-dark/70 mb-7 sm:mb-8 text-balance font-medium leading-relaxed">
                {content.desc}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap justify-center lg:justify-start gap-3">
                <Link
                  href="/#calculator"
                  className="w-full sm:w-auto btn-primary min-h-12 py-3.5 sm:py-4 px-6 text-base uppercase tracking-widest shadow-xl shadow-primary/20 inline-flex items-center justify-center gap-3 group"
                >
                  {content.cta_calc}
                  <Icons.ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                </Link>
                <a
                  href="tel:+420737017012"
                  className="w-full sm:w-auto min-h-12 inline-flex items-center justify-center gap-2 py-3.5 sm:py-4 px-8 rounded-xl border-2 border-neutral-dark/10 font-black uppercase tracking-widest text-base text-neutral-dark hover:border-primary/40 transition-colors"
                >
                  <Icons.Phone className="w-5 h-5 text-primary-ink" />
                  Zavolat
                </a>
              </div>
            </div>
          </div>
          <div className="order-2 lg:order-3 lg:col-span-2">
            <HeroBadges initialSummary={initialSummary} />
          </div>
          <div className="order-3 lg:order-2 lg:self-center">
            <HeroPhoto photos={HERO_PHOTOS} />
          </div>
        </div>
      </div>
    </section>
  );
}
