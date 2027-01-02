import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "smisene-zdivo-izolace";
const TITLE = "Smíšené zdivo: jak izolovat zeď z cihel a kamene";
const META_TITLE = "Smíšené zdivo: izolace proti vlhkosti";
const DESC = "Smíšené zdivo z cihel a kamene: jak ho poznáte, kdy řezat lanem, kdy přidat injektáž a jak izolaci spojit. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["smíšené zdivo", "izolace smíšeného zdiva", "zeď z cihel a kamene", "vlhké smíšené zdivo", "dodatečná izolace starého domu"],
};

const SERVICES = [
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i smíšené zdivo bez limitu tloušťky." },
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné úseky s pravidelnou ložnou spárou." },
  { href: "/sluzby/chemicka-injektaz", label: "Chemická injektáž", note: "Rohy, prahy a místa, kde nelze mechanicky řezat." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-03-14"
      related={["podrezani-kamenneho-zdiva", "lano-vs-retezova-pila", "podrezani-nebo-injektaz"]}
      intro={<>Dole kámen, nad ním cihly, v rohu kus betonu z pozdější opravy. Staré domy se stavěly z toho, co bylo po ruce, a dalšími přestavbami se materiály promíchaly. Když <strong className="text-neutral-dark">smíšené zdivo</strong> vlhne od země, dá se dodatečně izolovat. Jen je potřeba zjistit, co se ve zdi skrývá, a podle toho zvolit metodu.</>}
    >
      <H2>Jak smíšené zdivo poznáte</H2>
      <P>Pod omítkou to většinou vidět není. Napoví stáří domu, různá tloušťka zdí a místa, kde se dům přistavoval nebo kde se zazdívaly otvory. Jistotu dá až pohled na samotnou zeď:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>u soklu, kde omítka opadala nebo zní dutě,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>ve sklepě a na půdě, kde zdi často zůstaly neomítnuté,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>v malých sondách, kde se omítka odstraní až na zdivo.</span></li>
      </ul>
      <P>Jedna sonda nestačí. Materiál se může měnit stěnu od stěny, proto se vyplatí podívat se na každou zeď, kterou chcete izolovat, a to ve výšce budoucího řezu.</P>

      <H2>Proč na materiálu záleží</H2>
      <P>Řetězová pila potřebuje měkčí zdivo a průběžnou ložnou spáru, tedy rovnou vodorovnou vrstvu malty mezi cihlami. Kámen ve zdi tuto spáru přeruší a pila na něj nestačí. Chemická injektáž se zase plní do vrtů. Zdivo s dutinami je potřeba předem posoudit, aby látka neutekla mimo místo, kde má vytvořit clonu.</P>
      <P>Různé materiály také různě sají vodu. Vlhká mapa na smíšené zdi proto bývá nepravidelná a z její výšky samotné se příčina určit nedá. Jak vlhkost ověřit, popisujeme v článku o <Link href="/clanky/mereni-vlhkosti-zdiva" className="text-primary-ink font-bold hover:underline">měření vlhkosti zdiva</Link>.</P>

      <H2>Když se cihly a kámen střídají: diamantové lano</H2>
      <P>Pokud jsou materiály promíchané v jedné zdi, používáme <Link href="/sluzby/diamantove-lano" className="text-primary-ink font-bold hover:underline">diamantové lano</Link>. Projde cihlou, kamenem i betonem v jednom řezu a pravidelnou spáru nepotřebuje. Řeže pod stálým chlazením vodou a bez otřesů, což je u starých zdí důležité.</P>
      <P>Takto jsme izolovali dům ve <Link href="/reference/stare-zdanice" className="text-primary-ink font-bold hover:underline">Starých Ždánicích</Link>, kde se ve zdech střídala cihla s tvrdým opracovaným kamenem. Podřezali jsme 45 běžných metrů, do spáry vložili sklolaminátové desky a zbytek vyplnili cementovou směsí pod tlakem. Práce trvala 4 pracovní dny.</P>

      <H2>Když má každá část domu jiné zdi: kombinace metod</H2>
      <P>Jiná situace je dům, kde je jedna stěna cihelná a druhá kamenná. Tam dává smysl vybrat metodu pro každý úsek zvlášť. V <Link href="/reference/sycina" className="text-primary-ink font-bold hover:underline">Sýčině</Link> jsme na jednom domě použili všechny tři:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>řetězovou pilu na cihelné zdi s průběžnou spárou,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>diamantové lano na kámen a beton,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>injektáž v rozích a pod prahy, kam se s řezem nedalo dostat.</span></li>
      </ul>
      <P>Dohromady šlo o 24 m² řezné plochy a 4 až 5 pracovních dnů.</P>

      <H2>Nejdůležitější jsou místa napojení</H2>
      <P>Izolace funguje, jen když je souvislá. Kde se mění metoda nebo výška řezu, musí na sebe jednotlivé úseky navázat. Vynechané místo by vodě nechalo cestu do zdi nad izolací. Napojení proto plánujeme ještě před prvním řezem, hlavně v rozích, u prahů a tam, kde se na obvodovou zeď připojuje příčka.</P>
      <P>Pomáhá také držet řez v jedné rovině. Ve <Link href="/reference/ricany" className="text-primary-ink font-bold hover:underline">Říčanech</Link> jsme trasu v nepravidelném kamenném a smíšeném zdivu vytyčili laserem a podle něj ji průběžně kontrolovali.</P>

      <H2>Co se děje se zdí během řezu</H2>
      <P>Zeď se neřeže celá najednou. Postupujeme po úsecích, do spáry hned vkládáme hydroizolaci a klíny, které přenášejí zatížení. Nakonec spáru pod tlakem vyplníme cementovou směsí. Staré zdivo může být rozvolněné nebo popraskané, proto jeho stav posuzujeme předem. Při pochybnostech o únosnosti patří ke slovu statik.</P>

      <H2>Omítky a vysychání</H2>
      <P>Po přerušení vlhkosti zeď teprve začíná schnout. Trvá to řadu měsíců, u silných zdí rok i déle, a kamenné a cihelné části nemusí schnout stejně rychle. Zasolené omítky je potřeba otlouct a na vlhké zdivo použít sanační. Více najdete v článku o tom, <Link href="/clanky/vysychani-zdiva" className="text-primary-ink font-bold hover:underline">jak dlouho zdivo vysychá</Link>.</P>

      <H2>Co si připravit před poptávkou</H2>
      <P>Pošlete nám délku a tloušťku zdí, fotky míst bez omítky a fotky vlhkých map zevnitř i zvenku. Připište, kdy se dům přistavoval, pokud to víte. Konečný postup určíme po prohlídce a měření na místě. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
