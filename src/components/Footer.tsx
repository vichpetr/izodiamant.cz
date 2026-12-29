import Link from 'next/link';
import { Icons } from './Icons';
import Image from 'next/image';
import { FACEBOOK_URL } from '@/lib/social';
import CookieSettingsButton from './CookieSettingsButton';
import FirmyBadge from './FirmyBadge';
import type { ReviewSummary } from '@/lib/reviewSummary';

export default function Footer({ initialSummary }: { initialSummary?: ReviewSummary }) {
  const currentYear = new Date().getFullYear();
  const profileUrl = process.env.NEXT_PUBLIC_FIRMY_PROFILE_URL;
  // Přímý odkaz na napsání Google recenze (rovnou otevře okno hodnocení).
  // Oficiální zkrácený odkaz z GBP („Získat více recenzí"). Override přes
  // NEXT_PUBLIC_GOOGLE_REVIEW_URL.
  const googleReviewUrl =
    process.env.NEXT_PUBLIC_GOOGLE_REVIEW_URL ||
    "https://g.page/r/CUCprMsY1UeiEBM/review";
  // Odkaz na hodnocení na Firmy.cz (kotva rovnou na sekci recenzí).
  // Override přes NEXT_PUBLIC_FIRMY_REVIEW_URL.
  const firmyReviewUrl =
    process.env.NEXT_PUBLIC_FIRMY_REVIEW_URL ||
    "https://www.firmy.cz/detail/13505805-izodiamant-nove-hrady-mokra-lhota.html#hodnoceni";

  if (!process.env.NEXT_PUBLIC_FIRMY_PROFILE_URL) {
    console.warn("Varování: NEXT_PUBLIC_FIRMY_PROFILE_URL není definována v .env");
  }

  const content = {
    desc: "Podřezání a sanace vlhkého zdiva, diamantové řezání, řezání pilou a chemická injektáž po celé ČR. Cena, doprava a prohlídka individuálně po dohodě. Vracíme zdraví vaší stavbě.",
    nav: "Navigace",
    services: "Služby",
    contact: "Kontakt",
    rights: "Všechna práva vyhrazena.",
    privacy: "Ochrana osobních údajů",
    cookies: "Zásady cookies",
  };

  return (
    <footer className="bg-neutral-dark text-white pt-20 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-12 mb-16">
          <div className="space-y-6">
            <Link href="/" className="relative h-16 w-full block group transition-transform hover:scale-105">
              <div className="relative w-10 h-10 shrink-0">
                <Image 
                  src="/logo.png"
                  alt="IZODIAMANT"
                  fill
                  sizes="40px"
                  className="object-contain"
                />
              </div>
              <div className="flex flex-col leading-none">
                <span className="font-black text-xl text-white tracking-tighter uppercase">
                  IZO<span className="text-primary">DIAMANT</span>
                </span>
                <span className="text-[10px] font-bold text-white/60 tracking-[0.2em] uppercase pl-1">
                  Sanace zdiva
                </span>
              </div>
            </Link>
            <p className="text-sm text-white/50 leading-relaxed pt-2">
              {content.desc}
            </p>
            <div className="pt-2">
              <FirmyBadge initialSummary={initialSummary} />
            </div>
            <div className="pt-4 space-y-3 border-t border-white/5">
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-white/70">
                <Icons.User className="w-3 h-3 text-primary" />
                Václav Ropek
              </div>
              <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-white/70">
                <Icons.FileText className="w-3 h-3 text-primary" />
                IČO: 74650726
              </div>
              <div className="text-xs font-medium normal-case tracking-normal text-white/60">
                Fyzická osoba zapsaná v živnostenském rejstříku
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-primary font-bold uppercase tracking-widest text-sm mb-8">{content.nav}</h3>
            <ul className="space-y-4 font-bold text-sm">
              <li><Link href="/#sluzby" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Služby</Link></li>
              <li><Link href="/#calculator" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Kalkulátor</Link></li>
              <li><Link href="/reference" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Reference</Link></li>
              <li><Link href="/clanky" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Články</Link></li>
              <li><Link href="/kde-pusobime" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Kde působíme</Link></li>
              <li><a href={profileUrl} target="_blank" rel="noopener noreferrer" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Hodnocení</a></li>
              <li><a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Facebook</a></li>
              <li><Link href="/#faq" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Časté dotazy</Link></li>
              <li><Link href="/doporuc-a-ziskej-odmenu" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">Doporuč a získej odměnu</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-primary font-bold uppercase tracking-widest text-sm mb-8">{content.services}</h3>
            <ul className="space-y-4 text-sm font-bold">
              <li>
                <Link href="/sluzby/sanace-vlhkeho-zdiva" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">
                  Sanace vlhkého zdiva
                </Link>
              </li>
              <li>
                <Link href="/sluzby/diamantove-lano" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">
                  Podřezání diamantovým lanem
                </Link>
              </li>
              <li>
                <Link href="/sluzby/retezova-pila" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">
                  Podřezání řetězovou pilou
                </Link>
              </li>
              <li>
                <Link href="/sluzby/chemicka-injektaz" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">
                  Chemická injektáž
                </Link>
              </li>
              <li>
                <Link href="/sluzby/zednicke-a-obkladacske-prace" className="text-white/70 hover:text-primary transition-colors uppercase tracking-wider">
                  Zednické a obkladačské práce
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-primary font-bold uppercase tracking-widest text-sm mb-8">{content.contact}</h3>
            <ul className="space-y-4">
              <li className="flex items-start gap-3 group">
                <Icons.Phone className="w-5 h-5 text-primary shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                <div className="flex flex-col gap-1">
                  <a href="tel:+420737017012" className="text-white/70 hover:text-white transition-colors font-bold">+420 737 017 012</a>
                  <a href="tel:+420732902754" className="text-white/70 hover:text-white transition-colors font-bold">+420 732 902 754</a>
                </div>
              </li>
              <li className="flex items-start gap-3 group">
                <Icons.Mail className="w-5 h-5 text-primary shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                <a href="mailto:info@izodiamant.cz" rel="nofollow" className="text-white/70 hover:text-white transition-colors font-bold">info@izodiamant.cz</a>
              </li>
              <li className="flex items-start gap-3">
                <Icons.MapPin className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <span className="text-white/50 text-sm leading-relaxed font-bold uppercase tracking-tight">
                  Mokrá Lhota 26<br />
                  539 44 Nové Hrady
                </span>
              </li>
            </ul>

            <div className="mt-8 pt-6 border-t border-white/5">
              <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-white/40 mb-3">Ohodnoťte nás</span>
              <div className="flex flex-col gap-2">
                <a
                  href={googleReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-white/70 hover:text-primary transition-colors font-bold text-sm uppercase tracking-wider"
                >
                  <Icons.Star className="w-4 h-4 text-primary shrink-0" />
                  Recenze na Google
                  <Icons.ExternalLink className="w-3.5 h-3.5 opacity-60" />
                </a>
                <a
                  href={firmyReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-white/70 hover:text-primary transition-colors font-bold text-sm uppercase tracking-wider"
                >
                  <Icons.Star className="w-4 h-4 text-primary shrink-0" />
                  Recenze na Mapy.com
                  <Icons.ExternalLink className="w-3.5 h-3.5 opacity-60" />
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-8 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-4 text-[10px] font-bold uppercase tracking-[0.2em] text-white/60">
          <p>&copy; {currentYear} IZODIAMANT. {content.rights} Nejsme plátci DPH.</p>
          <div className="flex flex-wrap justify-center gap-x-8 gap-y-3">
            <Link href="/ochrana-udaju" className="hover:text-primary transition-colors">{content.privacy}</Link>
            <Link href="/cookies" className="hover:text-primary transition-colors">{content.cookies}</Link>
            <CookieSettingsButton />
            <a href="https://logo-manual.izodiamant.cz" target="_blank" rel="noopener nofollow" className="text-white/30 hover:text-primary transition-colors">Logo manuál</a>
            <Link href="/sprava" rel="nofollow" className="text-white/30 hover:text-primary transition-colors">Správa</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
