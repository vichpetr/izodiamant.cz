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
      intro={<>Nová kuchyň, okna, fasáda, podlahy. U starého domu je seznam dlouhý a rozpočet omezený. Vlhké zdi lidé často nechávají na později a pak otloukají čerstvé omítky. <strong className="text-neutral-dark">Rekonstrukce starého domu</strong> má pořadí, které vám ušetří práci i peníze. Příčinu vlhkosti zjistěte hned při první prohlídce, samotná sanace přijde na řadu po statice a střeše.</>}
    >
      <H2>Proč pořadí rozhoduje</H2>
      <P>Vlhkost ze zdiva ovlivní skoro všechno, co na něj přijde: omítky, malby, obklady, podlahy i kuchyňskou linku u obvodové stěny. Když ji vyřešíte až nakonec, budete nové povrchy u podlahy znovu opravovat.</P>
      <P>Naopak zásah do zdiva se nejlépe dělá v prázdném domě. Podlahy jsou venku, omítky osekané, ke zdem je přístup a trochu nepořádku nikomu nevadí.</P>

      <H2>Doporučené pořadí prací</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prohlídka a průzkum: statika, střecha, vlhkost, dřevo, rozvody.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Projekt a vyřízení povolení, pokud je potřeba.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Statické zajištění a oprava střechy včetně okapů.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Bourání včetně nových otvorů, odstranění starých podlah a vlhkých omítek.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odstranění zjištěných příčin vlhkosti: odvodnění okolí, doplnění izolace ve zdech.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Hrubé rozvody vody, odpadů a elektřiny.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Okna a podkladní vrstvy podlah s hydroizolací.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Omítky: sanační na vlhké a zasolené zdivo, běžné jen na suché zdi.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zateplení a fasáda až po domluvě s projektantem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Obklady, podlahové krytiny, malby a vybavení.</span></li>
      </ul>
      <P>Některé kroky se dají prohodit nebo překrýt. Dvě pravidla ale dodržte: nejdřív opravit střechu, potom interiér, a nejdřív vyřešit vlhkost, potom povrchy.</P>

      <H2>Co si zjistit na začátku</H2>
      <P>Než začnete plánovat rozpočet, nechte dům prohlédnout. U vlhkosti vás zajímá, odkud voda přichází a kolika zdí se týká. Základní přehled si uděláte sami podle článku o <Link href="/clanky/mereni-vlhkosti-zdiva" className="text-primary-ink font-bold hover:underline">měření vlhkosti zdiva</Link>. Pokud dům teprve kupujete, projděte si nejdřív <Link href="/clanky/skryta-vlhkost-pred-koupi" className="text-primary-ink font-bold hover:underline">znaky skryté vlhkosti</Link>.</P>
      <P>Zjistěte také, z čeho zdi jsou. Cihla, opuka, nepálená cihla a smíšené zdivo se chovají různě a ne každá metoda se hodí všude.</P>

      <H2>Jak sanace zapadne do harmonogramu</H2>
      <P>Vodorovnou izolaci doplníme podřezáním nebo injektáží. Podřezání běžného rodinného domu zabere obvykle 2 až 4 pracovní dny, samotná injektáž 1 až 2, takže harmonogram stavby výrazně nezdrží. Víc času potřebuje zdivo na vyschnutí. Schne řadu měsíců, silné zdi rok i déle.</P>
      <P>To neznamená, že stavba musí stát. Práce na rozvodech a podle stavu zdiva i na podlahách a sanačních omítkách mohou pokračovat. Vždy ale dodržte, jakou vlhkost podkladu výrobce materiálu dovoluje. Počkat má hlavně to, co zeď uzavře: neprodyšné nátěry, obklady přes celou stěnu a vestavěný nábytek natěsno k obvodové zdi. Podrobnosti najdete v článku o <Link href="/clanky/vysychani-zdiva" className="text-primary-ink font-bold hover:underline">vysychání zdiva</Link>.</P>

      <H2>Pozor na nová okna a zateplení</H2>
      <P>Stará netěsná okna dům nechtěně větrala. Po výměně se vzduch v místnostech vyměňuje mnohem méně a vlhkost, která dřív odcházela spárami, se hromadí uvnitř. Od prvního dne s novými okny je proto potřeba pravidelně větrat, případně počítat s řízeným větráním.</P>
      <P>Nevhodně zvolené zateplení může vysychání vlhké zdi zpomalit. Nejdřív přerušte přísun vody, nechte zdivo schnout a skladbu fasády řešte s projektantem.</P>

      <H2>Kde se nevyplatí šetřit</H2>
      <P>S povrchy se dá počkat. Nový obklad nebo podlahovou krytinu můžete odložit. Izolace zdí a rozvody jsou schované a jejich pozdější oprava znamená bourat. Zatékající střecha zase ničí všechno pod sebou. Pokud rozpočet nestačí na všechno, udělejte nejdřív tyto práce a část místností nechte na další etapu. Co může stát odkládání, rozebíráme v článku <Link href="/clanky/vyplati-se-sanace" className="text-primary-ink font-bold hover:underline">Vyplatí se sanace vlhkého zdiva</Link>.</P>

      <H2>Kdy se ozvat</H2>
      <P>Ideálně ve chvíli, kdy plánujete bourání podlah. Dohodneme výšku řezu podle budoucí podlahy a termín sladíme s ostatními řemesly. Rozsah si můžete předem orientačně spočítat v <Link href="/#calculator" className="text-primary-ink font-bold hover:underline">kalkulačce</Link>. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
