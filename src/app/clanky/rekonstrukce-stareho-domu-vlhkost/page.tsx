import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "rekonstrukce-stareho-domu-vlhkost";
const TITLE = "Rekonstrukce starého domu: kdy přijde na řadu vlhkost";
const META_TITLE = "Rekonstrukce starého domu a vlhkost";
const DESC = "Rekonstrukce starého domu má své pořadí. Kdy řešit vlhkost, co udělat před ní a s čím počkat, než zdi vyschnou. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["rekonstrukce starého domu", "rekonstrukce domu postup", "vlhkost starý dům", "oprava starého domu", "sanace zdiva při rekonstrukci"],
};

const SERVICES = [
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné zdivo s pravidelnou ložnou spárou." },
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i silné zdivo bez limitu tloušťky." },
  { href: "/sluzby/chemicka-injektaz", label: "Chemická injektáž", note: "Tam, kde nelze mechanicky řezat." },
  { href: "/sluzby/zednicke-a-obkladacske-prace", label: "Zednické a obkladačské práce", note: "Do cca 50 km od Nových Hradů." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-03-28"
      related={["vyplati-se-sanace", "rekonstrukce-podlahy-stary-dum", "mereni-vlhkosti-zdiva"]}
      intro={<>Nová kuchyň, okna, fasáda, podlahy. U starého domu je seznam dlouhý a rozpočet omezený. Vlhké zdi v něm lidé často nechávají na později, a pak rozebírají hotové věci. <strong className="text-neutral-dark">Rekonstrukce starého domu</strong> má pořadí, které vám ušetří práci i peníze. Vlhkost v něm patří hned za střechu a statiku.</>}
    >
      <H2>Proč pořadí rozhoduje</H2>
      <P>Vlhkost ze zdiva ovlivní skoro všechno, co na něj přijde: omítky, malby, obklady, podlahy i kuchyňskou linku u obvodové stěny. Když ji vyřešíte až nakonec, budou se nové povrchy u podlahy znovu otloukat.</P>
      <P>Naopak zásah do zdiva se nejlépe dělá v prázdném domě. Podlahy jsou venku, omítky osekané, ke zdem je přístup a trochu nepořádku nikomu nevadí.</P>

      <H2>Doporučené pořadí prací</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prohlídka a průzkum: statika, střecha, vlhkost, dřevo, rozvody.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Projekt a vyřízení povolení, pokud je potřeba.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Statické zajištění a oprava střechy včetně okapů.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Bourání, odstranění starých podlah a vlhkých omítek.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odvodnění okolí domu a přerušení vlhkosti ve zdech.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nové otvory, hrubé rozvody vody, odpadů a elektřiny.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Okna a podkladní vrstvy podlah s hydroizolací.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Omítky: sanační na zasolené zdivo, běžné jinde.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zateplení a fasáda až po domluvě s projektantem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Obklady, podlahové krytiny, malby a vybavení.</span></li>
      </ul>
      <P>Některé kroky se dají prohodit nebo překrýt. Dva ale neměňte: střecha před vnitřkem a vlhkost před povrchy.</P>

      <H2>Co si zjistit na začátku</H2>
      <P>Než začnete plánovat rozpočet, nechte dům prohlédnout. U vlhkosti vás zajímá, odkud voda přichází a kolik zdí se týká. Základní přehled si uděláte sami podle článku o <Link href="/clanky/mereni-vlhkosti-zdiva" className="text-primary-ink font-bold hover:underline">měření vlhkosti zdiva</Link>. Pokud dům teprve kupujete, projděte si nejdřív <Link href="/clanky/skryta-vlhkost-pred-koupi" className="text-primary-ink font-bold hover:underline">znaky skryté vlhkosti</Link>.</P>
      <P>Zjistěte také, z čeho zdi jsou. Cihla, opuka, nepálená cihla a smíšené zdivo se chovají jinak a ne každá metoda se hodí všude.</P>

      <H2>Jak vlhkost zapadne do stavby</H2>
      <P>Vodorovnou izolaci doplníme podřezáním, nebo injektáží. U běžného rodinného domu to zabere obvykle 2 až 4 pracovní dny, takže harmonogram stavby výrazně nezdrží. Víc času potřebuje zdivo na vyschnutí. Orientačně se počítá asi měsíc na centimetr tloušťky, silná zeď proto schne řadu měsíců.</P>
      <P>To neznamená, že stavba musí stát. Rozvody, podlahové vrstvy i sanační omítky mohou pokračovat. Počkat mají jen povrchy, které zeď uzavřou: neprodyšné nátěry, obklady přes celou stěnu a vestavěný nábytek natěsno k obvodové zdi. Podrobnosti najdete v článku o <Link href="/clanky/vysychani-zdiva" className="text-primary-ink font-bold hover:underline">vysychání zdiva</Link>.</P>

      <H2>Pozor na nová okna a zateplení</H2>
      <P>Stará netěsná okna dům nechtěně větrala. Po výměně se vzduch v místnostech přestane sám měnit a vlhkost, která dřív odešla spárami, zůstane uvnitř. Od prvního dne s novými okny je proto potřeba pravidelně větrat, případně počítat s řízeným větráním.</P>
      <P>Zateplení fasády na vlhkou zeď zhorší její vysychání. Nejdřív přerušte přísun vody, nechte zdivo schnout a skladbu fasády řešte s projektantem.</P>

      <H2>Kde se nevyplatí šetřit</H2>
      <P>Na povrchy se dá počkat. Obklad nebo podlahu vyměníte za pár let bez zásahu do domu. Izolace zdí, střecha a rozvody jsou schované a jejich pozdější oprava znamená bourat. Pokud rozpočet nestačí na všechno, udělejte nejdřív je a část místností nechte na další etapu. O tom, co znamená vlhkost odkládat, píšeme v článku <Link href="/clanky/vyplati-se-sanace" className="text-primary-ink font-bold hover:underline">vyplatí se sanace vlhkého zdiva</Link>.</P>

      <H2>Kdy se ozvat</H2>
      <P>Ideálně ve chvíli, kdy plánujete bourání podlah. Dohodneme výšku řezu podle budoucí podlahy a termín zařadíme mezi ostatní řemesla. Rozsah si můžete předem orientačně spočítat v <Link href="/#calculator" className="text-primary-ink font-bold hover:underline">kalkulačce</Link>. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
