import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "hydroizolace-zakladu-stareho-domu";
const TITLE = "Hydroizolace základů starého domu: svislá a vodorovná";
const META_TITLE = "Hydroizolace základů starého domu";
const DESC = "Hydroizolace základů starého domu: rozdíl mezi svislou a vodorovnou izolací, jak na sebe navazují a co dělat dřív. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["hydroizolace základů", "hydroizolace základů starého domu", "svislá hydroizolace", "vodorovná hydroizolace", "dodatečná izolace domu"],
};

const SERVICES = [
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné zdivo s pravidelnou ložnou spárou." },
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i silné zdivo bez limitu tloušťky." },
  { href: "/sluzby/chemicka-injektaz", label: "Chemická injektáž", note: "Tam, kde nelze mechanicky řezat." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-02-28"
      related={["drenaz-kolem-domu", "jak-probiha-podrezani-domu", "betonaz-zakladu"]}
      intro={<>U novostavby se izolace vloží pod zdi dřív, než začnou růst. U starého domu je potřeba ji doplnit do stavby, která už stojí. <strong className="text-neutral-dark">Hydroizolace základů</strong> přitom znamená dvě různé věci, které lidé často zaměňují: svislou a vodorovnou. Ukážeme, co která řeší a jak je spojit.</>}
    >
      <H2>Dvě izolace, dva různé směry vody</H2>
      <P>Voda ze zeminy se do zdi dostává dvěma cestami. Ze strany do ní proniká z okolní zeminy, zespodu ji zdivo nasává kapilárami. Každé cestě brání jiná izolace.</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Svislá izolace chrání stěnu, která je pod terénem. Nanáší se nebo lepí z vnější strany a zadrží vodu ze zeminy vedle domu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vodorovná izolace leží napříč celou tloušťkou zdi. Zastaví vodu, která stoupá od základů nahoru.</span></li>
      </ul>
      <P>Domy z první poloviny minulého století a starší často nemají ani jednu. Někdy v nich najdete vrstvu dehtované lepenky, která po desetiletích už neplní svůj účel.</P>

      <H2>Kdy stačí jedna a kdy jsou potřeba obě</H2>
      <P>Nepodsklepený dům s podlahou nad terénem potřebuje hlavně vodorovnou izolaci. Pod terénem jsou jen základy a hlavní problém bývá vzlínání.</P>
      <P>Dům se sklepem nebo zapuštěný do svahu potřebuje zpravidla obě. Samotná svislá izolace zeď zvenku uzavře, ale voda do ní může dál stoupat zespodu a část se jí odpaří do místnosti. Samotná vodorovná izolace zase neochrání část stěny, na kterou voda působí z boku.</P>

      <H2>Jak se doplňuje vodorovná izolace</H2>
      <P>Zdivo se po úsecích prořízne v celé tloušťce, do spáry se vloží pás hydroizolace, zeď se zajistí klíny a spára se tlakově vyplní cementovou směsí. Cihelné zdivo s pravidelnou spárou řežeme <Link href="/sluzby/retezova-pila" className="text-primary-ink font-bold hover:underline">řetězovou pilou</Link>, kámen, beton a silné zdivo <Link href="/sluzby/diamantove-lano" className="text-primary-ink font-bold hover:underline">diamantovým lanem</Link>. Celý postup popisuje článek <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">Jak probíhá podřezání domu</Link>.</P>
      <P>U sklepních a opěrných stěn, na které z boku tlačí zemina, a u zdí zatížených klenbou musí o řezu rozhodnout statik. Vložená izolace je hladká a stěna by se po ní mohla posunout.</P>
      <P>Kde se řezat nedá, může vodorovnou clonu vytvořit <Link href="/sluzby/chemicka-injektaz" className="text-primary-ink font-bold hover:underline">chemická injektáž</Link>. Záleží na materiálu zdi, stavu spár a případných dutinách. Řezání i injektáž se dají na jednom domě kombinovat. V <Link href="/reference/sycina" className="text-primary-ink font-bold hover:underline">Sýčině</Link> jsme cihelné zdivo podřezali pilou, kámen a beton lanem a rohy s místy pod prahy doplnili injektáží. Úseky na sebe navazují a tvoří souvislou bariéru.</P>

      <H2>Jak se doplňuje svislá izolace</H2>
      <P>Zeď se odkryje, očistí a vyrovná, aby izolace měla souvislý podklad. Na něj přijde asfaltový pás, fólie nebo stěrka podle toho, jaká voda na stěnu působí. Izolaci je potřeba chránit před poškozením při zásypu, podle použitého systému například nenasákavou izolační deskou nebo nopovou fólií s ochrannou geotextilií, aby se nopy do izolace neprotlačily.</P>
      <P>Běžná nopová fólie sama o sobě hydroizolaci nenahradí. Je to ochranná a oddělovací vrstva a zeď bez vlastní izolace za ní může dál vlhnout.</P>
      <P>U starých domů pozor na výkop. Základy bývají mělké a nevhodný výkop je může narušit. Hloubku výkopu i délku jednotlivých úseků proto nechte předem posoudit statikem. Víc o výkopech píšeme v článku o <Link href="/clanky/drenaz-kolem-domu" className="text-primary-ink font-bold hover:underline">drenáži kolem starého domu</Link>.</P>

      <H2>Nejdůležitější je napojení</H2>
      <P>Izolace funguje jen tehdy, když na sebe všechny části navazují. Slabá místa bývají stále stejná:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>přechod svislé izolace na vodorovnou ve zdi,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>styk izolace podlahy se stěnou,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>rohy a prahy dveří,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>prostupy potrubí a kabelů,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>horní okraj svislé izolace u soklu.</span></li>
      </ul>
      <P>Proto se výška řezu plánuje podle terénu venku i podlahy uvnitř. Svislá izolace musí souvisle navázat na vodorovnou a pokračovat nad terén do oblasti soklu, u sklepních stěn obvykle aspoň 30 cm. Když mezi nimi zůstane mezera, voda jí projde.</P>

      <H2>Co dělat dřív</H2>
      <P>Pořadí závisí na domě. Obvykle se nejdřív vyřeší odvod dešťové vody a vybourají se staré podlahy a vlhké omítky, potom vodorovná izolace ve zdech a svislá izolace, která se na ni napojí. Nové omítky a podlahy přijdou až nakonec. Pokud jsou základy oslabené nebo popraskané, je na prvním místě statik.</P>
      <P>Podzemní část stěny, na kterou působí tlaková voda, vyžaduje projekt. Tady nestačí odhad podle vzhledu zdi.</P>
      <P>Z obou izolací děláme tu vodorovnou, podřezáním nebo injektáží. Svislou izolaci a výkopy svěřte firmě, která se na ně zaměřuje, a domluvte s ní i s námi výšku napojení. Zdivo vašeho domu posoudíme při prohlídce a navrhneme, kde řezat a kde injektovat. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
