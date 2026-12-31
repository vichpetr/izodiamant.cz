import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "vlhkost-ve-sklepe-v-lete";
const TITLE = "Vlhkost ve sklepě v létě: kdy větrat a kdy raději ne";
const META_TITLE = "Vlhkost ve sklepě v létě";
const DESC = "Vlhkost ve sklepě v létě často přinese větrání. Kdy okno otevřít, kdy ho nechat zavřené a kdy je příčina ve zdech. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["vlhkost ve sklepě v létě", "větrání sklepa v létě", "kondenzace ve sklepě", "rosení stěn ve sklepě", "vlhký sklep"],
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
      published="2027-05-23"
      related={["jak-vysusit-vlhky-sklep", "mereni-vlhkosti-zdiva", "skvele-vyuziti-sklepnich-prostor"]}
      intro={<>Venku je třicet stupňů, tak otevřete sklepní okno, ať to dole proschne. Za pár hodin jsou stěny orosené a vzduch těžší než předtím. <strong className="text-neutral-dark">Vlhkost ve sklepě v létě</strong> si často pustíme dovnitř sami. Stačí přitom vědět, kdy okno otevřít a kdy ho nechat zavřené.</>}
    >
      <H2>Proč se sklep v létě rosí</H2>
      <P>Teplý vzduch unese mnohem víc vody než studený. Když se dostane do chladného sklepa, ochladí se a vodu, kterou už neudrží, odloží na nejstudenější plochu. Tou bývá stěna u podlahy, podlaha nebo potrubí se studenou vodou.</P>
      <P>Příklad v číslech: venkovní vzduch o teplotě 30 °C a vlhkosti 50 % nese přibližně 13 gramů vody v kilogramu vzduchu. Sklepní vzduch o teplotě 10 °C a vlhkosti 90 % jen asi 7 gramů. Vlhkoměr dole ukazuje vyšší procento, a přesto si větráním přinesete skoro dvojnásobek vody.</P>

      <H2>Kdy větrat</H2>
      <P>Rozhoduje, kolik vody vzduch opravdu nese, ne procenta na displeji. Pro praxi stačí jednoduchá pravidla:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Větrejte v noci a brzy ráno, kdy je venku nejchladněji.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Když je venku chladněji než ve sklepě, větrání téměř vždy pomůže.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>V horkém dni a před bouřkou nechte okna i dveře do sklepa zavřené.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Větrejte krátce a průvanem. Celodenně pootevřené okénko pouští teplý vzduch dovnitř nepřetržitě.</span></li>
      </ul>
      <P>Pokud chcete přesnější odpověď, pořiďte si dva teploměry s vlhkoměrem, jeden dolů a jeden ven do stínu. Mnohé z nich ukazují i rosný bod. Větrejte, když je rosný bod venku nižší než uvnitř.</P>

      <H2>Co si dole pohlídat</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prádlo nesušte ve sklepě, všechna voda z něj skončí ve vzduchu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Skříně a regály odsuňte několik centimetrů od stěny a postavte na nožky.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Papírové krabice nahraďte plastovými boxy s víkem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zakryjte větrací otvory do teplé strany během veder, pokud nejsou nutné pro kotel nebo plyn.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Studené potrubí obalte izolací, aby se na něm voda nesrážela.</span></li>
      </ul>
      <P>Větrací otvory, které slouží kotli nebo plynovému spotřebiči, nikdy nezakrývejte. Na nich závisí bezpečnost.</P>

      <H2>Pomůže odvlhčovač</H2>
      <P>Při kondenzaci v létě umí odvlhčovač pomoct, když jsou okna zavřená. Bere totiž vodu, která už ve vzduchu je. Jakmile okno zůstane otevřené, odvlhčujete celou ulici. Pokud do sklepa voda přichází zdmi, poběží přístroj pořád a příčina zůstane.</P>

      <H2>Jak poznat, že nejde jen o vzduch</H2>
      <P>Kondenzace se objevuje v teplých dnech a mizí s ochlazením. Vzlínající nebo prosakující voda se chová jinak:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>vlhký pás u podlahy zůstává i na podzim a v zimě,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>na zdi jsou bílé výkvěty a omítka se drolí,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>voda se objeví po dešti na stále stejném místě,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>maltu ve spárách vydrolíte prstem.</span></li>
      </ul>
      <P>Pomůže jednoduchá zkouška. Na suchý povrch stěny přilepte po celém obvodu kus průhledné fólie a nechte ji několik dní. Kapky na straně do místnosti znamenají vlhkost ze vzduchu. Vlhko pod fólií ukazuje, že voda přichází ze zdi.</P>

      <H2>Když jsou příčinou zdi</H2>
      <P>Potom větrání samo nestačí. Vzlínání zastaví <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">podřezání</Link> nebo <Link href="/clanky/kremova-injektaz-zdiva" className="text-primary-ink font-bold hover:underline">injektáž</Link>, zatékání z okolí oprava svodů, izolace stěny nebo <Link href="/clanky/drenaz-kolem-domu" className="text-primary-ink font-bold hover:underline">drenáž</Link>. Celý postup od příčiny po omítky popisuje článek <Link href="/clanky/jak-vysusit-vlhky-sklep" className="text-primary-ink font-bold hover:underline">jak vysušit vlhký sklep</Link>.</P>
      <P>Často se obě příčiny sejdou: zdi jsou vlhké od země a v létě se na nich ještě sráží voda ze vzduchu. Pak má smysl začít zdmi a režim větrání nastavit hned.</P>
      <P>Pokud si nejste jistí, sledujte sklep několik týdnů a poznamenejte si teplotu, vlhkost a počasí. Tyto záznamy nám při prohlídce hodně napoví. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
