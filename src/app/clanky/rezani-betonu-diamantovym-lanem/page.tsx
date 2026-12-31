import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "rezani-betonu-diamantovym-lanem";
const TITLE = "Řezání betonu diamantovým lanem: kdy se hodí a co ovlivní cenu";
const META_TITLE = "Řezání betonu diamantovým lanem";
const DESC = "Řezání betonu diamantovým lanem: kdy má výhodu před kotoučem a bouráním, jak práce probíhá a co ovlivní cenu. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["řezání betonu diamantovým lanem", "řezání betonu", "řezání železobetonu", "lanová pila na beton", "řezání betonu cena"],
};

const SERVICES = [
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i silné zdivo bez limitu tloušťky." },
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné zdivo s pravidelnou ložnou spárou." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-04-25"
      related={["podrezani-betonu", "lano-vs-retezova-pila", "podrezani-kamenneho-zdiva"]}
      intro={<>Betonová skruž je o třicet centimetrů vyšší, než má být. Základ překáží nové přípojce. Bourací kladivo by pomohlo, ale zároveň by roztřáslo všechno kolem. <strong className="text-neutral-dark">Řezání betonu diamantovým lanem</strong> dělí i silný a vyztužený beton v přesné rovině. Ukážeme, kdy se vyplatí a podle čeho se počítá cena.</>}
    >
      <H2>Jak lano řeže</H2>
      <P>Ocelové lano s diamantovými segmenty se obtočí kolem konstrukce nebo provlékne vrty. Pohon ho napíná a žene dokola, voda ho chladí a odplavuje prach. Lano postupně projde celým průřezem včetně ocelové výztuže.</P>
      <P>Tloušťka tu není omezením, protože lano obepíná celý kus. Kotouč naproti tomu řeže jen do hloubky, kterou mu dovolí jeho průměr.</P>

      <H2>Kdy má lano smysl</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Beton je silnější, než kam dosáhne kotouč.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>V betonu je hustá výztuž.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vedle řezu je něco, co se nesmí roztřást: potrubí, zdivo, zařízení.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Řez musí mít rovnou plochu, na kterou se bude hned navazovat.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Ke kusu se nedostanete s velkým strojem.</span></li>
      </ul>
      <P>Na tenkou desku nebo dlažbu je lano zbytečné, tam poslouží kotoučová pila rychleji a levněji. Kulatý prostup pro trubku se zase vrtá jádrovou vrtačkou. Pokud vám nezáleží na okolí ani na hraně řezu, může stačit obyčejné bourání.</P>

      <H2>Dva příklady z praxe</H2>
      <P>Na <Link href="/reference/kladno-skruze" className="text-primary-ink font-bold hover:underline">Kladensku</Link> bylo potřeba zkrátit čtyři betonové skruže na výšku budoucího terénu. Byly už zabetonované a napojené na potrubí, takže kladivo nepřipadalo v úvahu. Kolem každé jsme rozmístili kladky, nastavili rovinu a skruž seřízli. Všechny čtyři byly hotové za 1 pracovní den a napojení zůstalo neporušené.</P>
      <P>V <Link href="/reference/praha-socha" className="text-primary-ink font-bold hover:underline">Praze</Link> jsme stejnou technikou oddělili betonovou sochu od základu, aby se dal navýšit její podstavec. I tam rozhodovalo, že lano pracuje bez rázů a vede řez přesně v naměřené rovině.</P>

      <H2>Jak zakázka probíhá</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prohlídka nebo fotky s rozměry: tloušťka, přístup, co je v okolí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Určení roviny řezu a kontrola, co drží odřezávaná část.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Rozmístění kladek a pohonu, případně vyvrtání otvorů pro lano.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Řez s vodním chlazením.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zajištění, odebrání a odvoz odříznutého kusu podle domluvy.</span></li>
      </ul>
      <P>Na místě potřebujeme elektřinu, vodu a prostor pro pohon. Voda z chlazení odnáší jemný betonový kal, proto je dobré předem určit, kam odteče a co zakrýt.</P>

      <H2>Co ovlivní cenu</H2>
      <P>Základem je plocha řezu, tedy délka krát tloušťka. Dva metry dlouhý řez betonem silným půl metru má plochu 1 m². Kromě ní cenu mění:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>množství výztuže a tvrdost kameniva,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>přístup ke konstrukci a výška, ve které se pracuje,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>počet samostatných řezů, protože techniku je nutné pokaždé přestavit,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>potřeba jeřábu nebo jiné techniky na odebrání kusu,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>vzdálenost a doprava.</span></li>
      </ul>
      <P>Několik malých řezů tak může vyjít na metr dráž než jeden velký. Vyplatí se proto sloučit všechny práce do jedné návštěvy. Orientační částku pro podřezání zdiva spočítáte v <Link href="/#calculator" className="text-primary-ink font-bold hover:underline">kalkulačce</Link>, u betonových konstrukcí připravíme nabídku podle rozměrů a fotek.</P>

      <H2>Na co myslet předem</H2>
      <P>Řez do nosné konstrukce patří do rukou statika. Než se cokoli oddělí, musí být jasné, co kus drží a kam se po odříznutí přenese zatížení. U předpjatého betonu, který se používá u některých stropních panelů a mostů, platí zvláštní postup a bez projektu se do něj řezat nesmí.</P>
      <P>Zjistěte také, zda v betonu nevede elektřina, voda nebo podlahové topení. Pokud chcete v betonovém soklu přerušit vlhkost, přečtěte si článek o <Link href="/clanky/podrezani-betonu" className="text-primary-ink font-bold hover:underline">podřezání betonu</Link>.</P>
      <P>Pošlete nám rozměry, pár fotek a popis, co má po řezu zůstat. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
