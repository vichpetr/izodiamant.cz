import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Icons } from "@/components/Icons";
import Link from "next/link";
import Image from "next/image";
import servicesData from "@/data/services.json";
import referencesData from "@/data/references.json";
import { pageMetadata, breadcrumbSchema } from "@/lib/seo";
import { minPriceLabel, minPricePerM2, serviceOffer } from "@/lib/pricing";
import ServiceArticles from "@/components/ServiceArticles";

const PATH = "/sluzby/sanace-vlhkeho-zdiva";

const METHODS = [
  {
    id: "retezova-pila",
    name: "Podřezání řetězovou pilou",
    material: "Cihelné zdivo s průběžnou ložnou spárou",
    principle: "Řez a vložená hydroizolační fólie",
  },
  {
    id: "diamantove-lano",
    name: "Podřezání diamantovým lanem",
    material: "Kámen, beton, smíšené a velmi silné zdivo",
    principle: "Řez bez limitu tloušťky a vložená izolace",
  },
  {
    id: "chemicka-injektaz",
    name: "Chemická injektáž zdiva",
    material: "Místa, kde zdivo nelze proříznout",
    principle: "Vodoodpudivá clona v pórech zdiva",
  },
] as const;

const LOWEST_PRICE = Math.min(...METHODS.map((m) => minPricePerM2(m.id) ?? Infinity));
const LOWEST_METHOD = METHODS.find((m) => minPricePerM2(m.id) === LOWEST_PRICE) ?? METHODS[0];
const FROM = minPriceLabel(LOWEST_METHOD.id);

const RELATED_REFERENCES = ["sycina", "zleby", "most"];

export const metadata: Metadata = {
  ...pageMetadata({
    path: PATH,
    title: "Sanace vlhkého zdiva: metody, postup a cena",
    description: `Sanace vlhkého zdiva podřezáním nebo chemickou injektáží po celé ČR. Porovnání metod, postup a ceny od ${FROM} Kč/m² řezné plochy. Vracíme zdraví vaší stavbě.`,
  }),
  keywords: ["sanace vlhkého zdiva", "sanace zdiva", "odvlhčení zdiva", "odvlhčení domu", "vlhké zdivo řešení", "metody sanace zdiva", "sanace vlhkého zdiva cena"],
};

const SYMPTOMS = [
  "Vlhký pás nebo mapy od podlahy zhruba do výšky 0,5 až 1,5 metru",
  "Opadávající a bublající omítka u soklu",
  "Bílé solné výkvěty na povrchu zdi",
  "Zatuchlý vzduch nebo plíseň u podlahy, které nezmizí ani po větrání",
];

const STEPS = [
  { title: "Prohlídka a měření", desc: "Změříme vlhkost, posoudíme materiál a tloušťku zdí a zjistíme, odkud voda přichází." },
  { title: "Řez, nebo vrty", desc: "Zdivo po krátkých úsecích podřežeme. Kde řezat nejde, navrtáme otvory pro injektáž." },
  { title: "Nová vodorovná izolace", desc: "Do řezu vložíme hydroizolaci, do vrtů aplikujeme injektážní krém nebo gel." },
  { title: "Zajištění zdiva", desc: "Řez vyklínujeme a tlakově vyplníme cementovou směsí. Vrty po injektáži zapravíme." },
  { title: "Vyschnutí a omítky", desc: "Zdivo postupně přirozeně vysychá. Zasolené omítky se nahradí sanačními." },
];

const FAQ_ITEMS = [
  {
    q: "Jaký je rozdíl mezi odvlhčením a sanací zdiva?",
    a: "Odvlhčení znamená, že se ze zdiva dostane voda, která v něm už je. Sanace řeší i to, proč se tam dostala. Bez přerušení přívodu vody se vlhkost do zdi vrací, proto začínáme novou izolací a zdivo pak vysychá přirozeně.",
  },
  {
    q: "Pomůže na vlhké zdivo odvlhčovač vzduchu?",
    a: "Odvlhčovač sníží vlhkost vzduchu v místnosti, ale nezastaví vodu, která do zdi vzlíná ze země. Po vypnutí se vlhkost vrátí. Pomoci může tam, kde je příčinou kondenzace, nebo jako doplněk po sanaci.",
  },
  {
    q: "Jak dlouho zdivo po sanaci schne?",
    a: "Orientačně počítejte asi s 1 cm tloušťky zdiva za měsíc. U tenké příčky jde o týdny, u silné obvodové stěny o řadu měsíců. Rychlost závisí na materiálu, zasolení a větrání.",
  },
  {
    q: "Musí se po sanaci vyměnit omítky?",
    a: "Omítky, které jsou prosycené solemi nebo opadávají, je potřeba odstranit. Soli totiž vážou vzdušnou vlhkost a stěna by zůstala vlhká i po přerušení vzlínání. Nahrazují se sanačními omítkami, které propouštějí vodní páru.",
  },
  {
    q: "Dá se na jednom domě použít víc metod?",
    a: "Ano. U členitých staveb metody běžně kombinujeme, například podřezání obvodových zdí s injektáží v místech, kam se s technikou nedostaneme. Rozsah navrhneme po prohlídce a měření vlhkosti.",
  },
];

const LINK = "text-primary-ink font-bold hover:underline";
const H2 = "text-3xl font-black uppercase italic text-neutral-dark mb-6";

export default function DampMasonryPage() {
  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    "name": "Sanace vlhkého zdiva",
    "serviceType": "Sanace vlhkého zdiva",
    "url": `https://izodiamant.cz${PATH}`,
    "provider": { "@type": "LocalBusiness", "name": "IZODIAMANT" },
    "areaServed": { "@type": "Country", "name": "Česká republika" },
    "description": "Přerušení vzlínající vlhkosti novou vodorovnou izolací: podřezání zdiva řetězovou pilou nebo diamantovým lanem, případně chemická injektáž.",
    "offers": METHODS.map((m) => ({
      ...serviceOffer(m.id, servicesData[m.id].priceRange),
      "name": m.name,
      "url": `https://izodiamant.cz/sluzby/${m.id}`,
    })),
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": FAQ_ITEMS.map((f) => ({
      "@type": "Question",
      "name": f.q,
      "acceptedAnswer": { "@type": "Answer", "text": f.a },
    })),
  };

  const breadcrumb = breadcrumbSchema([
    { name: "Domů", path: "/" },
    { name: "Služby", path: "/#sluzby" },
    { name: "Sanace vlhkého zdiva", path: PATH },
  ]);

  return (
    <main className="min-h-screen bg-neutral-light">
      {[serviceSchema, breadcrumb, faqSchema].map((schema, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}
      <Header />

      <section className="pt-32 pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <h1 className="text-5xl md:text-7xl font-black text-neutral-dark uppercase tracking-tighter italic leading-[0.9] mb-8">
              Sanace <br /><span className="text-primary-ink">vlhkého zdiva</span>
            </h1>
            <p className="text-xl text-neutral-dark/70 font-medium leading-relaxed mb-6">
              Sanace vlhkého zdiva odstraní příčinu vlhkosti, ne jen mokrou omítku. U starších domů bývá nejčastější
              příčinou voda, která do stěn vzlíná ze země.
            </p>
            <p className="text-xl text-neutral-dark/70 font-medium leading-relaxed mb-10">
              Zastavíme ji novou vodorovnou izolací: zdivo podřežeme, nebo tam, kde řezat nejde, použijeme chemickou
              injektáž. Pracujeme po celé ČR.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link href="/#calculator" className="btn-primary py-4 px-8 uppercase tracking-widest shadow-xl shadow-primary/20">
                Orientační kalkulace
              </Link>
              <a href="tel:+420737017012" className="inline-flex items-center gap-2 py-4 px-8 rounded-xl border-2 border-neutral-dark/15 font-black uppercase tracking-widest text-sm text-neutral-dark hover:border-primary transition-colors">
                <Icons.Phone className="w-4 h-4 text-primary-ink" /> Zavolat
              </a>
            </div>
          </div>
          <div className="relative aspect-[4/3] rounded-3xl overflow-hidden shadow-2xl">
            <Image
              src="/images/references/07-2026_sycina/01.jpeg"
              alt="Sanace vlhkého zdiva rodinného domu v Sýčině podřezáním"
              fill
              priority
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          <div>
            <h2 className={H2}>Jak poznáte, že zdivo potřebuje sanaci</h2>
            <ul className="space-y-3 text-neutral-dark/80 font-medium mb-6">
              {SYMPTOMS.map((s) => (
                <li key={s} className="flex items-start gap-3">
                  <Icons.CheckCircle2 className="w-5 h-5 text-primary-ink shrink-0 mt-0.5" />
                  {s}
                </li>
              ))}
            </ul>
            <p className="text-neutral-dark/80 leading-relaxed">
              Podobně se může projevit i kondenzace nebo zatékání, a ty se řeší jinak. Rozdíly popisuje článek{" "}
              <Link href="/clanky/jak-poznat-vzlinajici-vlhkost" className={LINK}>jak poznat vzlínající vlhkost</Link>.
            </p>
          </div>

          <div>
            <h2 className={H2}>Odvlhčení zdiva: co pomůže natrvalo</h2>
            <p className="text-neutral-dark/80 leading-relaxed mb-4">
              Trvalé odvlhčení zdiva má dva kroky v pevném pořadí. Nejdřív se přeruší přívod vody ze země, potom zdivo
              přirozeně vyschne. Když se první krok vynechá, zeď znovu nasákne.
            </p>
            <p className="text-neutral-dark/80 leading-relaxed">
              Elektroosmózu ani nucené vysoušení neděláme, protože samy přívod vody mechanicky nepřeruší. Pokud vodu
              do zdi přivádí i okap, terén nebo chybějící drenáž, řekneme vám to při prohlídce.
            </p>
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={H2}>Kterou metodu sanace zvolit</h2>
          <p className="text-neutral-dark/80 leading-relaxed mb-8">
            Rozhoduje hlavně materiál zdiva a to, jestli se k němu dostaneme s řezací technikou.
          </p>
          <div className="overflow-x-auto bg-white rounded-3xl border border-neutral-dark/5 shadow-sm" tabIndex={0} role="region" aria-label="Porovnání metod sanace">
            <table className="w-full min-w-[640px] text-left text-neutral-dark/80">
              <thead className="bg-neutral-dark text-white text-sm">
                <tr>
                  <th scope="col" className="p-5">Metoda</th>
                  <th scope="col" className="p-5">Pro jaké zdivo</th>
                  <th scope="col" className="p-5">Jak funguje</th>
                  <th scope="col" className="p-5">Cena za m² řezné plochy</th>
                  <th scope="col" className="p-5">Doba prací</th>
                </tr>
              </thead>
              <tbody>
                {METHODS.map((m) => (
                  <tr key={m.id} className="border-t border-neutral-dark/10 align-top">
                    <th scope="row" className="p-5">
                      <Link href={`/sluzby/${m.id}`} className={LINK}>{m.name}</Link>
                    </th>
                    <td className="p-5">{m.material}</td>
                    <td className="p-5">{m.principle}</td>
                    <td className="p-5 whitespace-nowrap font-bold">od {minPriceLabel(m.id)} Kč/m²</td>
                    <td className="p-5">{servicesData[m.id].duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-neutral-dark/80 leading-relaxed mt-8">
            Váháte mezi řezem a injektáží? Přečtěte si srovnání{" "}
            <Link href="/clanky/podrezani-nebo-injektaz" className={LINK}>podřezání zdiva, nebo chemická injektáž</Link>.
          </p>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          <div>
            <h2 className={H2}>Jak sanace zdiva probíhá</h2>
            <ol className="space-y-6">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-6 items-start">
                  <span aria-hidden="true" className="text-4xl font-black text-primary-ink/70 italic leading-none w-8 shrink-0">{i + 1}</span>
                  <div>
                    <h3 className="text-lg font-black uppercase italic text-neutral-dark mb-1">{s.title}</h3>
                    <p className="text-neutral-dark/70 font-medium">{s.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="text-neutral-dark/80 leading-relaxed mt-8">
              Podrobný postup najdete v článku{" "}
              <Link href="/clanky/jak-probiha-podrezani-domu" className={LINK}>podřezání domu krok za krokem</Link>.
            </p>
          </div>

          <div>
            <h2 className={H2}>Kolik sanace vlhkého zdiva stojí</h2>
            <p className="text-neutral-dark/80 leading-relaxed mb-4">
              Cena se počítá za m² řezné plochy, tedy délku zdi vynásobenou její tloušťkou. Zeď dlouhá 10 m a silná
              45 cm má 4,5 m² řezné plochy. Sazby začínají na {FROM} Kč/m² a nejsme plátci DPH.
            </p>
            <p className="text-neutral-dark/80 leading-relaxed mb-8">
              Sanační omítky a další navazující práce se počítají zvlášť. Celý rozpočet rozebírá článek{" "}
              <Link href="/clanky/cena-sanace-vlhkeho-zdiva" className={LINK}>cena sanace zdiva</Link>. Závaznou
              nabídku připravíme po prohlídce, její podmínky domluvíme předem.
            </p>
            <Link href="/#calculator" className="btn-primary py-4 px-8 uppercase tracking-widest shadow-xl shadow-primary/20 inline-flex items-center gap-3">
              Spočítat cenu sanace
              <Icons.Calculator className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={H2}>Realizace sanací</h2>
          <div className="grid md:grid-cols-3 gap-8">
            {RELATED_REFERENCES.map((id) => {
              const project = referencesData.find((p) => p.id === id);
              if (!project) return null;
              return (
                <Link key={id} href={`/reference/${id}`} className="group bg-white rounded-2xl overflow-hidden border border-neutral-dark/5 shadow-sm hover:shadow-xl transition-all">
                  <div className="relative aspect-video">
                    <Image src={project.image} alt={`${project.title} – ${project.technology}`} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover" />
                  </div>
                  <div className="p-6">
                    <h3 className="font-black uppercase italic text-sm mb-2">{project.title}</h3>
                    <p className="text-sm text-neutral-dark/70 font-medium">{project.technology}</p>
                  </div>
                </Link>
              );
            })}
          </div>
          <Link href="/reference" className={`${LINK} inline-block mt-8`}>Všechny reference</Link>
        </div>
      </section>

      <section className="py-20 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className={H2}>Časté dotazy k sanaci vlhkého zdiva</h2>
          <div className="space-y-4">
            {FAQ_ITEMS.map((f) => (
              <div key={f.q} className="bg-neutral-light rounded-2xl p-6 border border-neutral-dark/5">
                <h3 className="font-black uppercase italic text-neutral-dark mb-2">{f.q}</h3>
                <p className="text-neutral-dark/70 font-medium leading-relaxed">{f.a}</p>
              </div>
            ))}
          </div>
          <p className="text-neutral-dark/80 leading-relaxed mt-8">
            Nevíte si rady s vlastní zdí?{" "}
            <Link href="/#contact" className={LINK}>Napište nám</Link> a pošlete fotky, poradíme s dalším postupem.
          </p>
        </div>
      </section>

      <ServiceArticles slugs={["priciny-vlhkeho-zdiva", "vysychani-zdiva", "sanacni-omitky"]} />

      <Footer />
    </main>
  );
}
