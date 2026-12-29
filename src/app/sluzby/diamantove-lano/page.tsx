import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Icons } from "@/components/Icons";
import Link from "next/link";
import Image from "next/image";
import servicesData from "@/data/services.json";
import referencesData from '@/data/references.json';
import { pageMetadata, breadcrumbSchema } from "@/lib/seo";
import { minPriceLabel, serviceOffer } from "@/lib/pricing";
import ServiceArticles from "@/components/ServiceArticles";

export const metadata: Metadata = {
  ...pageMetadata({
    path: '/sluzby/diamantove-lano',
    title: "Podřezání zdiva diamantovým lanem: kámen, beton",
    description: `Podřezání a izolace vlhkého zdiva diamantovým lanem – kámen, beton i smíšené zdivo bez limitu tloušťky. Od ${minPriceLabel("diamantove-lano")} Kč/m² řezné plochy (délka × tloušťka zdi).`,
    images: ['/images/sluzby/diamantove-lano.jpg'],
  }),
  keywords: ["diamantové lano", "podřezání zdiva diamantovým lanem", "izolace vlhkého zdiva diamantovým lanem", "podřezání kamenného zdiva", "podřezání smíšeného zdiva", "podřezání betonu", "řezání betonu", "řezání železobetonu", "sanace kamenného zdiva", "izolace betonu", "podřezání zdiva cena", "Nové Hrady", "ČR"],
};

export default function DiamondWirePage() {
  const data = servicesData["diamantove-lano"];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "serviceType": "Podřezávání zdiva diamantovým lanem",
    "provider": {
      "@type": "LocalBusiness",
      "name": "IZODIAMANT"
    },
    "description": "Univerzální metoda sanace vlhkého zdiva. Poradí si s tvrdými materiály od smíšeného zdiva až po kámen či železobeton, bez praktického omezení tloušťky.",
    "offers": serviceOffer("diamantove-lano", data.priceRange)
  };
  
  const features = [
    "Vhodné pro extrémně tvrdé materiály (kámen, beton)",
    "Bez omezení tloušťky zdiva",
    "Minimální otřesy chránící statiku objektu",
    "Milimetrová přesnost řezu",
    "Životnost izolace přesahující 50 let",
    "Ideální pro historické a památkové objekty"
  ];

  const breadcrumb = breadcrumbSchema([
    { name: "Domů", path: "/" },
    { name: "Služby", path: "/#sluzby" },
    { name: "Diamantové lano", path: "/sluzby/diamantove-lano" },
  ]);

  return (
    <main className="min-h-screen bg-neutral-light">
      {/* JSON-LD renderujeme jako běžný <script>, aby byl v serverovém HTML i pro crawlery bez JS. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
      <Header />
      
      <section className="pt-32 pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center mb-20">
            <div>
              <div className="inline-flex items-center gap-3 bg-primary/10 px-4 py-2 rounded-lg text-primary-ink font-black text-xs uppercase tracking-widest mb-6">
                <Icons.Gem className="w-4 h-4" />
                Prémiová technologie
              </div>
              <h1 className="text-5xl md:text-7xl font-black text-neutral-dark uppercase tracking-tighter italic leading-[0.9] mb-8">
                Podřezání zdiva <br /><span className="text-primary-ink">diamantovým lanem</span>
              </h1>
              <p className="text-xl text-neutral-dark/70 font-medium leading-relaxed mb-10">
                Podřezání zdiva diamantovým lanem je vysoce šetrnou volbou pro sanaci kamenného, smíšeného nebo velmi tvrdého zdiva, kde už běžná pila nestačí. Budova se tak staticky bezpečně odřízne od vzlínající zemní vlhkosti.
              </p>
              <p className="text-lg text-neutral-dark/80 font-medium leading-relaxed mb-8">
                Orientační cena od {minPriceLabel("diamantove-lano")} Kč/m² řezné plochy.
                Plochu spočítáte jako délku zdi × její tloušťku v metrech:
                zeď dlouhá 10 m a silná 45 cm má 4,5 m² řezné plochy.
                Konečnou cenu určíme po prohlídce podle materiálu a přístupnosti zdiva. Nejsme plátci DPH.
              </p>
              <p className="text-lg text-neutral-dark/80 font-medium leading-relaxed mb-8">
                Diamantové řezání nabízíme i jako samostatnou zakázku po celé ČR, například pro otvory ve zdivu nebo řezání betonových skruží. Proveditelnost posoudíme podle konkrétní konstrukce. Cenu, dopravu i prohlídku domluvíme individuálně.
                Předběžný odhad sanace zjistíte v kalkulačce, pro konkrétní zakázku si můžete
                <Link href="/#contact" className="underline font-bold"> vyžádat cenovou nabídku</Link>.
              </p>
              <div className="flex flex-wrap gap-4">
                <Link href="/#calculator" className="btn-primary py-4 px-8 uppercase tracking-widest shadow-xl shadow-primary/20">
                  Orientační kalkulace
                </Link>
              </div>
            </div>
            <div className="relative aspect-square rounded-3xl overflow-hidden shadow-2xl">
              <Image 
                src="/images/sluzby/diamantove-lano.jpg"
                alt="Podřezávání zdiva diamantovým lanem - profesionální sanace"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-neutral-dark/80 via-transparent to-transparent" />
            </div>
          </div>

          <div className="prose prose-lg max-w-none mb-20 text-neutral-dark/80">
            <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-6">Podřezání kamenného, betonového i smíšeného zdiva diamantovým lanem</h2>
            <p>
              Podřezání zdiva diamantovým lanem je ideální a vysoce šetrnou volbou pro sanaci kamenného, smíšeného nebo velmi tvrdého zdiva, kde už běžná pila nestačí. Postup spočívá v mimořádně přesném proříznutí vodorovné spáry bez zbytečných otřesů. Do vzniklého řezu ihned vkládáme pevnou hydroizolační bariéru. Budova se tak staticky bezpečně odřízne od vzlínající zemní vlhkosti.
            </p>
            <p>
              IZODIAMANT se na tuto technologii specializuje právě pro její univerzálnost. Na rozdíl od běžných metod diamantové lano nemá praktický limit hloubky řezu – prořízneme i základy o šířce dvou a více metrů, což je u masivních kamenných staveb často jediná schůdná cesta. Celý proces sanace zdiva je navržen tak, aby byl co nejšetrnější k původní konstrukci, přičemž vodní chlazení lana výrazně omezuje prašnost, což je klíčové při práci v obydlených prostorech.
            </p>
            <p>
              Po provedení řezu do spáry okamžitě vkládáme novou, vysoce odolnou hydroizolaci, která tvoří souvislou bariéru proti vzlínající vlhkosti. Celý proces je zakončen statickým zajištěním a tlakovou injektáží. Tato komplexní sanace zdiva spolehlivě přeruší vzlínání zemní vlhkosti a při správně navazujících opatřeních (odvodnění, sanační omítky) zůstane zdivo dlouhodobě suché.
            </p>
            <p>
              Izolace vlhkého zdiva diamantovým lanem má oproti ostatním metodám jednu zásadní přednost: funguje bez ohledu na materiál i tloušťku stěny. Tam, kde je izolace vlhkého zdiva podřezáním u kamene nebo betonu jinou technikou neproveditelná, lano řez zvládne – a dům dostane celistvou hydroizolační vrstvu, ne jen chemicky ošetřený pás zdiva.
            </p>

            <h3 className="text-2xl font-black uppercase italic text-neutral-dark mt-12 mb-6">Šetrnější než metoda pomocí řetězové pily</h3>
            <p>
              Zatímco řetězová pila je vynikající pro cihelné zdivo, u kamene, betonu nebo smíšeného zdiva s tvrdými vložkami naráží na své fyzikální limity. Podřezávání diamantovým lanem tyto limity odstraňuje. Lano si poradí s armovaným betonem, čedičem i žulou. Dalším zásadním rozdílem je bezpečnost – lano nepřenáší do zdiva vibrace, které by mohly způsobit praskliny v omítkách nebo narušit klenby.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-16 mb-20">
            <div className="space-y-8">
              <h2 className="text-3xl font-black uppercase italic text-neutral-dark">Průběh realizace diamantovým lanem</h2>
              <div className="space-y-6">
                {[
                  { step: "01", title: "Příprava a diagnostika", desc: "Zaměření objektu, kontrola tloušťky a materiálu zdiva pro optimální nastavení řezného lana." },
                  { step: "02", title: "Instalace techniky", desc: "Osazení vodicích kladek a upevnění agregátu pro pohon diamantového lana." },
                  { step: "03", title: "Samotný řez", desc: "Plynulé prořezávání zdiva pod neustálým chlazením, které výrazně omezuje prašnost." },
                  { step: "04", title: "Izolace a statika", desc: "Vložení izolačního materiálu, statické vyklínování a tlaková výplň spáry." }
                ].map((s, i) => (
                  <div key={i} className="flex gap-6 items-start">
                    <div className="text-4xl font-black text-primary-ink/70 italic shrink-0 leading-none">{s.step}</div>
                    <div>
                      <div className="text-lg font-black uppercase italic text-neutral-dark mb-1">{s.title}</div>
                      <p className="text-neutral-dark/70 font-medium">{s.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-neutral-dark text-white p-10 rounded-3xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 -rotate-12 translate-x-10 -translate-y-10" />
              <h3 className="text-2xl font-black uppercase italic mb-6 relative z-10">Kdy je tato metoda nejlepší volbou?</h3>
              <ul className="space-y-4 relative z-10">
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Tvrdý kámen, železobeton nebo prolitý beton – i u tenkých stěn</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Smíšené zdivo s tvrdými vložkami bez průběžné spáry</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>I pro extrémní tloušťky zdiva – nad 100 cm i přes dva metry</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Stavby s narušenou statikou vyžadující minimální otřesy</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Členité historické budovy a hrady</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-8 mb-20">
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-neutral-dark/5">
              <Icons.Coins className="w-10 h-10 text-primary mb-6" />
              <h3 className="text-xl font-black text-neutral-dark uppercase mb-2">Cena</h3>
              <p className="text-neutral-dark/70 font-medium">{data.priceRange}</p>
            </div>
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-neutral-dark/5">
              <Icons.Clock className="w-10 h-10 text-primary mb-6" />
              <h3 className="text-xl font-black text-neutral-dark uppercase mb-2">Rychlost</h3>
              <p className="text-neutral-dark/70 font-medium">{data.duration}</p>
            </div>
            <div className="bg-white p-8 rounded-3xl shadow-sm border border-neutral-dark/5">
              <Icons.ShieldCheck className="w-10 h-10 text-primary mb-6" />
              <h3 className="text-xl font-black text-neutral-dark uppercase mb-2">Záruka</h3>
              <p className="text-neutral-dark/70 font-medium">Zákonná záruka na vloženou hydroizolaci a funkčnost podřezání. Deklarovaná životnost sklolaminátových desek přesahuje 50 let.</p>
            </div>
          </div>

          <div className="bg-neutral-dark rounded-[3rem] p-8 md:p-16 text-white relative overflow-hidden">
            <div className="absolute top-0 right-0 w-1/3 h-full bg-primary opacity-5 -skew-x-12 translate-x-20" />
            <div className="relative z-10 grid lg:grid-cols-2 gap-16">
              <div>
                <h2 className="text-3xl font-black uppercase italic mb-8">Technický postup</h2>
                <div className="space-y-6">
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">1</div>
                    <p className="text-white/70 font-medium">Navrtání vodicích otvorů v rozích a po obvodu zdiva.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">2</div>
                    <p className="text-white/70 font-medium">Provlečení diamantového lana a zapojení do vodicích kladek stroje.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">3</div>
                    <p className="text-white/70 font-medium">Postupné řezání zdiva s chlazením lana vodou pro eliminaci prašnosti.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">4</div>
                    <p className="text-white/70 font-medium">Vložení hydroizolační vrstvy (PE fólie nebo sklolaminátové desky).</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">5</div>
                    <p className="text-white/70 font-medium">Zajištění statiky pomocí speciálních klínů a tlaková injektáž cementovou směsí.</p>
                  </div>
                </div>
              </div>
              <div>
                <h2 className="text-3xl font-black uppercase italic mb-8">Hlavní výhody</h2>
                <ul className="space-y-4">
                  {features.map((item, i) => (
                    <li key={i} className="flex items-center gap-4 text-white/80 font-bold uppercase text-sm">
                      <Icons.CheckCircle2 className="w-6 h-6 text-primary shrink-0" />
                      {item}
                    </li>
                  ))}
                </ul>
                <div className="mt-12 p-8 bg-white/5 rounded-2xl border border-white/10">
                  <h3 className="flex items-center gap-2 font-black uppercase text-xs mb-4 text-primary italic">
                    <Icons.Construction className="w-4 h-4" />
                    Požadavek pro realizaci
                  </h3>
                  <p className="text-sm text-white/50 leading-relaxed font-medium">
                    Pro manipulaci se strojem a kladkami je nutný manipulační prostor minimálně 1 metr od zdi (v případě omezení lze pracovat i v 50 cm prostoru).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="prose prose-lg max-w-none text-neutral-dark/80">
            <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-8">Kdy zvolit podřezávání diamantovým lanem?</h2>
            <p className="mb-6 leading-relaxed">
              Podřezávání zdiva diamantovým lanem patří k nejuniverzálnějším metodám sanace vlhkého zdiva. Tato technologie je určena pro situace, kde standardní řetězové pily narážejí na své limity. Pokud váš objekt stojí na základech z tvrdého kamene, opracovaných kvádrů nebo železobetonu, je diamantové lano zpravidla nejspolehlivější cestou k suchému domu. Rozhodujícím kritériem přitom není tloušťka zdiva, ale jeho materiál – lano nasadíme i u tenčí kamenné či betonové stěny.
            </p>
            <p className="mb-6 leading-relaxed">
              Hlavní výhodou této metody je její univerzálnost. Lano osazené diamantovými segmenty prochází materiálem čistým řezem, aniž by do konstrukce vnášelo nebezpečné vibrace nebo otřesy. To je klíčové zejména u historických budov a památkově chráněných objektů, kde by hrubý mechanický zásah mohl nenávratně poškodit statiku nebo dekorativní prvky fasády.
            </p>
            
            <h3 className="text-2xl font-black uppercase italic text-neutral-dark mt-12 mb-6">Jak probíhá sanace diamantovým lanem</h3>
            <p className="mb-6 leading-relaxed">
              Proces sanace začíná detailním technickým průzkumem. Náš tým navrhne optimální trasu řezu tak, aby byla nová hydroizolace vložena v nejvhodnějším místě nad úrovní terénu. Po proříznutí části zdiva vkládáme vysoce odolné izolační desky (sklolaminátové nebo PE) s životností přesahující 50 let, které tvoří souvislou bariéru proti vzlínající vlhkosti.
            </p>
            <p className="mb-10 leading-relaxed">
              Investice do podřezání diamantovým lanem se dlouhodobě vyplatí. Odstraněním vlhkosti nejen zlepšíte vnitřní mikroklima a zbavíte se plísní, ale také výrazně snížíte náklady na vytápění objektu. Suché zdivo má mnohem lepší tepelně-izolační vlastnosti než zdivo nasycené vodou.
            </p>

            <div className="bg-neutral-light p-10 rounded-3xl border-2 border-primary/20">
              <h4 className="text-xl font-black uppercase italic text-neutral-dark mb-4">Shrnutí výhod diamantového lana:</h4>
              <ul className="space-y-3 font-medium">
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Schopnost řezat jakýkoliv stavební materiál včetně armovaného betonu.</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Práce bez omezení tloušťky stěn – od běžných příček po metrové hradní zdi.</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Čistý a přesný řez s minimální prašností díky vodnímu chlazení.</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Dlouhodobá životnost vložené izolace přesahující 50 let.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-neutral-light overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <h2 className="text-3xl font-black uppercase italic mb-2">Nedávné realizace</h2>
            <p className="text-neutral-dark/70 font-medium">Prohlédněte si naše projekty, kde jsme využili diamantové lano.</p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {servicesData["diamantove-lano"].relatedIds?.map(id => {
              const project = referencesData.find(p => p.id === id);
              if (!project) return null;
              return (
                <Link key={id} href={`/reference/${id}`} className="group bg-white rounded-2xl overflow-hidden border border-neutral-dark/5 shadow-sm hover:shadow-xl transition-all">
                  <div className="relative aspect-video">
                    <Image src={project.image} alt={project.title} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                  </div>
                  <div className="p-6">
                    <h3 className="font-black uppercase italic text-sm mb-2 group-hover:text-primary transition-colors">{project.title}</h3>
                    <div className="flex items-center gap-2 text-xs text-neutral-dark/60 font-bold uppercase">
                      <Icons.MapPin className="w-3 h-3 text-primary" />
                      {project.location}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          
          <div className="mt-12 text-center">
            <Link href="/#reference" className="inline-flex items-center gap-2 text-primary-ink font-black uppercase tracking-widest text-xs hover:text-neutral-dark transition-colors group">
              Všechny reference
              <Icons.ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
      </section>
      
      <section className="py-20 bg-white border-t border-neutral-dark/5">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl md:text-3xl font-black uppercase italic text-neutral-dark mb-8 text-center">Další metody sanace zdiva</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <Link href="/sluzby/retezova-pila" className="group flex items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-neutral-dark/5 shadow-sm hover:shadow-xl hover:border-primary/30 transition-all">
              <span className="font-black uppercase italic text-neutral-dark group-hover:text-primary transition-colors">Podřezávání řetězovou pilou</span>
              <Icons.ArrowRight className="w-5 h-5 text-primary shrink-0 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link href="/sluzby/chemicka-injektaz" className="group flex items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-neutral-dark/5 shadow-sm hover:shadow-xl hover:border-primary/30 transition-all">
              <span className="font-black uppercase italic text-neutral-dark group-hover:text-primary transition-colors">Chemická injektáž</span>
              <Icons.ArrowRight className="w-5 h-5 text-primary shrink-0 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
          <p className="text-center text-neutral-dark/70 font-medium mt-8">
            Nevíte, která metoda je pro vaše zdivo vhodná? Porovnání najdete na stránce <Link href="/sluzby/sanace-vlhkeho-zdiva" className="text-primary-ink font-bold hover:underline">sanace vlhkého zdiva</Link>. <Link href="/#calculator" className="text-primary-ink font-bold hover:underline">Spočítejte si cenu v kalkulačce</Link> nebo nám napište – poradíme.
          </p>
        </div>
      </section>

      <ServiceArticles
        slugs={[
          "podrezani-kamenneho-zdiva",
          "podrezani-betonu",
          "lano-vs-retezova-pila",
          "kolik-stoji-podrezani-zdiva",
        ]}
      />

      <Footer />
    </main>
  );
}
