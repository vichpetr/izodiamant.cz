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
    path: '/sluzby/chemicka-injektaz',
    title: `Chemická injektáž zdiva: cena od ${minPriceLabel("chemicka-injektaz") ?? "2 500"} Kč/m²`,
    // Konkurence v SERPu inzeruje „od 690 Kč/bm" – proto u naší sazby vždy jednotka
    // (m² řezné plochy) a informace o DPH, jinak číslo vypadá násobně dražší.
    description: `Chemická injektáž zdiva proti vzlínající vlhkosti – cena od ${minPriceLabel("chemicka-injektaz") ?? "2 500"} Kč/m² řezné plochy. Nejsme plátci DPH. Šetrná metoda tam, kde zdivo nelze podřezat.`,
    images: ['/images/sluzby/chemicka-injektaz.jpg'],
  }),
  keywords: ["chemická injektáž zdiva", "chemická injektáž zdiva cena", "injektáž zdiva cena", "injektáž zdiva", "injektáž zdiva proti vlhkosti", "krémová injektáž zdiva", "kolik stojí injektáž zdiva", "sanace vlhkosti", "hydrofobní gel", "Nové Hrady", "ČR"],
};

export default function ChemicalInjectionPage() {
  const data = servicesData["chemicka-injektaz"];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "serviceType": "Chemická injektáž zdiva",
    "provider": {
      "@type": "LocalBusiness",
      "name": "IZODIAMANT"
    },
    "description": "Šetrná metoda vytvoření dodatečné izolace proti vlhkosti pomocí infuzní nebo nízkotlaké injektáže.",
    "offers": serviceOffer("chemicka-injektaz", data.priceRange)
  };

  const features = [
    "Minimální zásah do statiky objektu",
    "Vhodné pro cihelné i smíšené zdivo",
    "Možnost realizace z interiéru i exteriéru",
    "Rychlá a čistá aplikace bez prachu",
    "Dlouhodobý hydrofobní účinek",
    "Řešení tam, kde nelze mechanicky řezat"
  ];

  const breadcrumb = breadcrumbSchema([
    { name: "Domů", path: "/" },
    { name: "Služby", path: "/#sluzby" },
    { name: "Chemická injektáž", path: "/sluzby/chemicka-injektaz" },
  ]);

  // Cílené na dotazy „injektáž zdiva cena“ / „kolik stojí injektáž“ (dnes 4. strana).
  const faqItems = [
    {
      q: "Kolik stojí chemická injektáž zdiva?",
      a: `${data.priceRange} řezné plochy, tedy délky zdi vynásobené tloušťkou zdiva – u 10 m dlouhé stěny silné 45 cm jde o 4,5 m². Nejsme plátci DPH, uvedená částka se tedy o daň dále nenavyšuje. Nezávaznou kalkulaci si spočítáte online, závaznou nabídku zpracujeme po prohlídce objektu.`,
    },
    {
      q: "Jak dlouho vydrží chemická injektáž zdiva?",
      a: "Používáme certifikované injektážní krémy a gely na bázi silanů a siloxanů s deklarovanou životností přesahující 50 let. Na provedené práce poskytujeme zákonnou záruku; její rozsah uvádíme ve smlouvě ke konkrétní zakázce.",
    },
    {
      q: "Kdy zvolit injektáž místo podřezání zdiva?",
      a: "Chemickou injektáž volíme tam, kde zdivo nelze mechanicky proříznout – u velmi silného, členitého nebo špatně přístupného zdiva, v rozích, u vnitřních příček nebo v blízkosti inženýrských sítí. Nejvhodnější metodu doporučíme podle materiálu a stavu konkrétní stavby.",
    },
    {
      q: "Jak dlouho trvá, než zdivo po injektáži vyschne?",
      a: "Clona zastaví vzlínání hned po aplikaci, voda ze stěny ale mizí postupně. Obvodová stěna schne řadu měsíců, silné zdi rok i déle. Záleží na tloušťce, materiálu a větrání. Vysychání urychlí sanační omítky a pravidelné větrání.",
    },
    {
      q: "Děláte chemickou injektáž i mimo východní Čechy?",
      a: "Ano, sanaci vlhkého zdiva včetně injektáže děláme po celé České republice – realizace máme od Prahy a Kladna přes Most až po Vysočinu a Pardubicko. Cenu, dopravu i prohlídku domluvíme individuálně předem.",
    },
  ];

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqItems.map((f) => ({
      "@type": "Question",
      "name": f.q,
      "acceptedAnswer": { "@type": "Answer", "text": f.a },
    })),
  };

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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <Header />
      
      <section className="pt-32 pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center mb-20">
            <div>
              <div className="inline-flex items-center gap-3 bg-primary/10 px-4 py-2 rounded-lg text-primary-ink font-black text-xs uppercase tracking-widest mb-6">
                <Icons.Zap className="w-4 h-4" />
                Šetrná metoda
              </div>
              <h1 className="text-5xl md:text-7xl font-black text-neutral-dark uppercase tracking-tighter italic leading-[0.9] mb-8">
                Chemická <br /><span className="text-primary-ink">injektáž zdiva</span>
              </h1>
              <p className="text-xl text-neutral-dark/70 font-medium leading-relaxed mb-10">
                Chemická injektáž je skvělou alternativou pro sanaci všude tam, kde z technických či prostorových důvodů nelze zdivo mechanicky podřezat. Do zdiva aplikujeme speciální injektážní krém, který uvnitř pórů vytvoří vodoodpudivou bariéru a spolehlivě ochrání stěnu před stoupající vlhkostí.
              </p>
              <p className="text-lg text-neutral-dark/80 font-medium leading-relaxed mb-8">
                Chemickou injektáž nabízíme i jako samostatnou zakázku po celé ČR. Rozsah a postup stanovíme podle stavu a materiálu zdiva. Cenu, dopravu i prohlídku domluvíme individuálně.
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
                src="/images/sluzby/chemicka-injektaz.jpg"
                alt="Chemická injektáž zdiva - šetrná sanace vlhkosti"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-neutral-dark/80 via-transparent to-transparent" />
            </div>
          </div>

          <div className="prose prose-lg max-w-none mb-20 text-neutral-dark/80">
            <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-6">Jak funguje chemická injektáž zdiva?</h2>
            <p>
              Chemická injektáž je skvělou alternativou pro sanaci všude tam, kde z technických či prostorových důvodů nelze zdivo mechanicky podřezat. Postup spočívá ve vyvrtání řady otvorů, do kterých aplikujeme speciální injektážní hmotu. Ta se v pórech materiálu rovnoměrně rozprostře a vytvoří vodoodpudivou clonu. Stěna je tak spolehlivě chráněna před stoupající vlhkostí.
            </p>
            <p>
              Do zdiva aplikujeme speciální injektážní krém, který uvnitř pórů vytvoří vodoodpudivou bariéru. Ta účinně zabrání dalšímu pronikání vody a zdivo může začít přirozeně vysychat. Odborníci z IZODIAMANT využívají při práci moderní injektážní zařízení, která zaručují rovnoměrné nasycení zdiva hydroizolačním materiálem. Tato metoda je zvláště účinná u silně zavlhlého zdiva, kde mechanické metody narážejí na technické obtíže.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-16 mb-20">
            <div className="space-y-8">
              <h2 className="text-3xl font-black uppercase italic text-neutral-dark">Průběh chemické injektáže</h2>
              <div className="space-y-6">
                {[
                  { step: "01", title: "Příprava a vrtání", desc: "Vyvrtání otvorů s optimálním průměrem a rozestupem podle typu a tloušťky zdiva." },
                  { step: "02", title: "Vyčištění otvorů", desc: "Odstranění prachu a nečistot z vrtů pomocí stlačeného vzduchu pro maximální nasákavost." },
                  { step: "03", title: "Aplikace materiálu", desc: "Tlakové nebo gravitační plnění otvorů hydroizolačním gelem či krémem." },
                  { step: "04", title: "Zapravení", desc: "Odborné uzavření vrtů sanační maltou a příprava na finální úpravu povrchu." }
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
              <h3 className="text-2xl font-black uppercase italic mb-6 relative z-10">Hlavní přednosti metody</h3>
              <ul className="space-y-4 relative z-10">
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Realizace bez nutnosti těžké techniky</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Vhodné pro cihelné, kamenné i smíšené zdivo</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Absolutně bez vibrací a rizika pro statiku</span>
                </li>
                <li className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" />
                  <span>Ideální pro špatně přístupná místa a rohy</span>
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
              <h3 className="text-xl font-black text-neutral-dark uppercase mb-2">Účinnost</h3>
              <p className="text-neutral-dark/70 font-medium">Garantujeme vytvoření souvislé vodoodpudivé clony.</p>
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
                    <p className="text-white/70 font-medium">Osekaní poškozených omítek v pásu nad budoucí injektážní linií.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">2</div>
                    <p className="text-white/70 font-medium">Navrtání injektážních otvorů ve sklonu nebo vodorovně dle typu materiálu.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">3</div>
                    <p className="text-white/70 font-medium">Vyfouknutí prachu z vrtů pro zajištění maximálního kontaktu gelu se zdivem.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">4</div>
                    <p className="text-white/70 font-medium">Aplikace hydroizolační látky až do úplného nasycení struktury zdiva.</p>
                  </div>
                  <div className="flex gap-4">
                    <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-neutral-dark font-black shrink-0">5</div>
                    <p className="text-white/70 font-medium">Povrchové uzavření vrtů sanační maltou.</p>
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
                    Kdy doporučujeme injektáž?
                  </h3>
                  <p className="text-sm text-white/50 leading-relaxed font-medium">
                    Tuto metodu doporučujeme zejména u členitého zdiva, v rozích, u vnitřních příček nebo tam, kde by mechanické podřezání bylo staticky riskantní.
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
            <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-8">Kdy zvolit chemickou injektáž?</h2>
            <p className="mb-6 leading-relaxed">
              Chemická injektáž představuje vysoce efektivní a minimálně invazivní způsob, jak vytvořit dodatečnou hydroizolaci v místech, kde nelze použít mechanické podřezání. Tato technologie je ideální pro objekty se špatně přístupným zdivem, nepravidelnou spárou nebo pro historické stavby, kde je prioritou maximální ochrana statiky bez jakýchkoliv vibrací.
            </p>
            <p className="mb-6 leading-relaxed">
              Principem metody je nasycení struktury zdiva speciální hydrofobní látkou (krémem nebo gelem) na bázi silanů a siloxanů. Tato látka proniká i do těch nejmenších pórů a kapilár, kde po vytvrdnutí vytvoří souvislou vodoodpudivou clonu. Voda tak ztrácí schopnost vzlínat vzhůru a zdivo nad injektážní linií začíná postupně vysychat.
            </p>
            <p className="mb-6 leading-relaxed">
              Jednou z největších výhod chemické injektáže je její univerzálnost a čistota provedení. Realizace může probíhat jak z exteriéru, tak z interiéru, což oceníte zejména u řadových domů nebo sklepních prostor. Injektáž nevyžaduje žádné těžké stroje a zásah do konstrukce domu se omezuje pouze na sérii malých navrtaných otvorů, které se po skončení prací odborně zapraví.
            </p>
            <p className="mb-10 leading-relaxed">
              V IZODIAMANT používáme výhradně certifikované materiály s garantovanou účinností. Správně provedená injektáž zajistí vašemu domu spolehlivou vodoodpudivou bariéru na desítky let, zlepší tepelný odpor zdiva a navrátí do vašich prostor zdravé bydlení bez plísní.
            </p>

            <div className="bg-neutral-light p-10 rounded-3xl border-2 border-primary/20">
              <h4 className="text-xl font-black uppercase italic text-neutral-dark mb-4">Shrnutí výhod chemické injektáže:</h4>
              <ul className="space-y-3 font-medium">
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Maximální ohled na statiku objektu (nulové otřesy).</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Možnost sanace i velmi nepravidelného a smíšeného zdiva.</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Minimální prašnost a nepořádek během realizace.</li>
                <li className="flex items-start gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-1" /> Trvale suché zdi díky dlouhé životnosti clony.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-neutral-light border-t border-neutral-dark/5">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-6">Kolik stojí chemická injektáž zdiva?</h2>
          <p className="text-lg text-neutral-dark/70 font-medium leading-relaxed mb-8">
            {data.priceRange} řezné plochy, tedy délky zdi vynásobené tloušťkou zdiva – u 10 m dlouhé
            stěny silné 45 cm jde o 4,5 m². Tloušťka je tak v ceně už započítaná.
            Nejsme plátci DPH, uvedená částka se tedy o daň dále nenavyšuje. Jde o orientační cenu –
            závaznou nabídku zpracujeme po nezávazné prohlídce objektu.
          </p>
          <Link href="/#calculator" className="btn-primary py-4 px-8 uppercase tracking-widest shadow-xl shadow-primary/20 inline-flex items-center gap-3">
            Spočítat cenu injektáže
            <Icons.Calculator className="w-5 h-5" />
          </Link>

          <div className="mt-16">
            <h2 className="text-3xl font-black uppercase italic text-neutral-dark mb-8">Časté dotazy k chemické injektáži</h2>
            <div className="space-y-4">
              {faqItems.map((f, i) => (
                <div key={i} className="bg-white rounded-2xl p-6 border border-neutral-dark/5 shadow-sm">
                  <h3 className="font-black uppercase italic text-neutral-dark mb-2">{f.q}</h3>
                  <p className="text-neutral-dark/70 font-medium leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-neutral-light overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <h2 className="text-3xl font-black uppercase italic mb-2">Nedávné realizace</h2>
            <p className="text-neutral-dark/70 font-medium">Prohlédněte si naše projekty, kde jsme využili chemickou injektáž.</p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {servicesData["chemicka-injektaz"].relatedIds?.map(id => {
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
            <Link href="/sluzby/diamantove-lano" className="group flex items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-neutral-dark/5 shadow-sm hover:shadow-xl hover:border-primary/30 transition-all">
              <span className="font-black uppercase italic text-neutral-dark group-hover:text-primary transition-colors">Podřezávání diamantovým lanem</span>
              <Icons.ArrowRight className="w-5 h-5 text-primary shrink-0 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link href="/sluzby/retezova-pila" className="group flex items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-neutral-dark/5 shadow-sm hover:shadow-xl hover:border-primary/30 transition-all">
              <span className="font-black uppercase italic text-neutral-dark group-hover:text-primary transition-colors">Podřezávání řetězovou pilou</span>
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
          "podrezani-nebo-injektaz",
          "jak-poznat-vzlinajici-vlhkost",
          "cena-sanace-vlhkeho-zdiva",
          "priciny-vlhkeho-zdiva",
        ]}
      />

      <Footer />
    </main>
  );
}
