import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "kremova-injektaz-zdiva";
const TITLE = "Krémová injektáž zdiva: jak funguje a kam se hodí";
const META_TITLE = "Krémová injektáž zdiva";
const DESC = "Krémová injektáž zdiva: jak krém ve zdi vytvoří clonu proti vzlínání, jak práce probíhají a kde má metoda limity. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["krémová injektáž zdiva", "injektážní krém", "injektáž zdiva", "chemická injektáž", "injektáž proti vlhkosti"],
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
      published="2027-04-11"
      related={["podrezani-nebo-injektaz", "mereni-vlhkosti-zdiva", "vysychani-zdiva"]}
      intro={<>Ne každou zeď jde podřezat. V rohu, u schodiště nebo v příčce mezi dvěma koupelnami se pila ani lano nedostanou. Tam přichází na řadu <strong className="text-neutral-dark">krémová injektáž zdiva</strong>: řada vrtů, do kterých se vtlačí krém. Vysvětlíme, co se ve zdi stane a kdy tato metoda není správná volba.</>}
    >
      <H2>Co krém ve zdivu udělá</H2>
      <P>Vlhkost stoupá zdivem díky kapilárám, tenkým pórům v cihle a maltě. Injektážní krém obsahuje silany a siloxany. Z vrtů se postupně rozptýlí do okolních pórů, zreaguje a jejich stěny změní na vodoodpudivé. Póry zůstanou otevřené, ale voda v nich už nevzlíná.</P>
      <P>Krém má oproti řídkým roztokům jednu výhodu: z vrtu nevyteče. Zůstane na místě a vsakuje se postupně, i do zdiva, které je silně zavlhčené.</P>

      <H2>Jak práce probíhají</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>V pásu, kde povede clona, se osekají poškozené omítky.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Do ložné spáry nebo těsně nad ni se vyvrtá řada otvorů.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Z vrtů se vyfouká prach, jinak by krém nepřilnul ke zdivu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Otvory se od konce ke kraji souvisle vyplní krémem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vrty se uzavřou sanační maltou.</span></li>
      </ul>
      <P>Rozteč, průměr a hloubku vrtů předepisuje technický list konkrétního krému. Běžně jsou otvory asi 10 až 12 cm od sebe a končí několik centimetrů před protějším lícem zdi. Šetřit se na roztečích nedá, mezi vzdálenými vrty by zůstaly nenasycené mezery a voda by si jimi našla cestu.</P>
      <P>Samotná injektáž trvá obvykle 1 až 2 pracovní dny podle délky zdiva.</P>

      <H2>Kam se injektáž hodí</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Rohy, kouty a místa kolem schodišť.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vnitřní příčky a zdi s přístupem jen z jedné strany.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zdivo bez průběžné spáry, kde by byl řez staticky rizikový.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prahy, niky a krátké úseky mezi podřezanými částmi.</span></li>
      </ul>
      <P>Často ji kombinujeme s podřezáním. U domu v <Link href="/reference/sycina" className="text-primary-ink font-bold hover:underline">Sýčině</Link> jsme cihlu řezali pilou, kámen a beton lanem a rohy s partiemi pod prahy doplnili injektáží. Vznikla jedna souvislá bariéra.</P>

      <H2>Kde má metoda limity</H2>
      <P>Krém potřebuje materiál, do kterého se může vsáknout. Ve zdivu s dutinami nebo vypadanou maltou odteče do prázdna a clona nevznikne celá. Takové zdivo se musí nejdřív vyplnit, nebo zvolit jinou metodu. Hutný kámen a beton krém téměř nenasají, proto se u kamenné zdi vrtá do malty ve spárách.</P>
      <P>Injektáž také není řešení na všechnu vodu. Nepomůže, když:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>do zdi zatéká ze střechy nebo z prasklého potrubí,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>na stěnu tlačí voda z boku přes neizolovaný sklep,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>se vlhkost na studené zdi sráží ze vzduchu.</span></li>
      </ul>
      <P>V těchto případech je potřeba řešit jinou příčinu. Pomůže vám přehled <Link href="/clanky/priciny-vlhkeho-zdiva" className="text-primary-ink font-bold hover:underline">příčin vlhkého zdiva</Link>.</P>

      <H2>Injektáž, nebo podřezání</H2>
      <P>Řez s vloženou izolací vytvoří viditelnou fyzickou bariéru v celé tloušťce zdi. Injektáž mění vlastnosti samotného zdiva a její výsledek záleží na jeho složení a na pečlivosti provedení. Kde je možné zdivo mechanicky podřezat, bývá to první volba. Kde to nejde, je injektáž rozumná a šetrná cesta. Podrobné srovnání najdete v článku <Link href="/clanky/podrezani-nebo-injektaz" className="text-primary-ink font-bold hover:underline">podřezání, nebo injektáž</Link>.</P>

      <H2>Co následuje po injektáži</H2>
      <P>Clona potřebuje čas, aby se vytvořila, a zdivo nad ní čas na vyschnutí. Orientačně se počítá asi měsíc na centimetr tloušťky. Zasolené omítky je potřeba otlouct a nahradit <Link href="/clanky/sanacni-omitky" className="text-primary-ink font-bold hover:underline">sanačními</Link>, protože injektáž soli ze zdi neodstraní.</P>
      <P>Zda se zdivo vašeho domu k injektáži hodí, poznáme při prohlídce. Podíváme se na materiál, spáry a případné dutiny. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
