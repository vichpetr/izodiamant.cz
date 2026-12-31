import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "rekonstrukce-podlahy-stary-dum";
const TITLE = "Rekonstrukce podlahy ve starém domě: nejdřív vlhkost, pak podlaha";
const META_TITLE = "Rekonstrukce podlahy ve starém domě";
const DESC = "Rekonstrukce podlahy ve starém domě: proč nejdřív řešit vlhkost, jak napojit izolaci na zdi a v jakém pořadí postupovat. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["rekonstrukce podlahy ve starém domě","podlaha ve starém domě","vlhká podlaha","hydroizolace podlahy starý dům","podlaha na zemině skladba"],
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
      published="2027-01-17"
      related={["skryta-vlhkost-pred-koupi", "pokladka-obkladu", "jak-probiha-podrezani-domu"]}
      intro={<>Nová podlaha bývá při opravě staršího domu jedna z prvních věcí na seznamu. Pokud ale do domu vzlíná vlhkost, <strong className="text-neutral-dark">rekonstrukce podlahy</strong> ji nevyřeší, jen ji na čas zakryje. Ukážeme vám, jak vlhkost poznat a v jakém pořadí postupovat, abyste podlahu nemuseli dělat dvakrát.</>}
    >
      <H2>Proč nezačínat podlahou</H2>
      <P>Domy postavené před několika desítkami let často nemají pod podlahou ani ve zdech funkční hydroizolaci. Zemní vlhkost proto stoupá kapilárami do zdiva a zároveň prostupuje podlahou. Původní prkna na polštářích nebo dlažba kladená do písku část vlhkosti propustily do místnosti, kde se odvětrala.</P>
      <P>Nová skladba s fólií a betonem je mnohem těsnější. Vlhkosti v ploše podlahy zabrání, ale voda ve zdech zůstává. Vyplatí se proto nejdřív zjistit, v jakém stavu je zdivo, a teprve potom vybírat krytinu.</P>

      <H2>Jak poznat, že je problém ve vlhkosti</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zvlněná prkna, nadzvednutá plovoucí podlaha nebo odlepený vinyl.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Ztrouchnivělé dřevěné polštáře nebo prahy, hlavně u obvodových zdí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zatuchlý pach, který po vyvětrání znovu nastoupí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Tmavé spáry a bílé výkvěty solí na dlažbě.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vlhký pás, opadávající omítka nebo výkvěty na zdi těsně nad podlahou.</span></li>
      </ul>
      <P>Pás vlhkosti od podlahy nahoru ukazuje na vzlínání. Mokrá skvrna na jednom místě může znamenat i prasklé potrubí. Jednotlivé možnosti popisujeme v článku o <Link href="/clanky/priciny-vlhkeho-zdiva" className="text-primary-ink font-bold hover:underline">příčinách vlhkého zdiva</Link>. Jistotu dá až prohlídka a měření na místě.</P>

      <H2>Podlaha a zdi patří k sobě</H2>
      <P>Hydroizolace podlahy chrání jen podlahu. Aby byl dům chráněný celý, musí na ni navazovat vodorovná izolace ve zdech. Když mezi nimi zůstane mezera, vlhkost si cestu najde právě v koutě mezi podlahou a stěnou.</P>
      <P>Pokud vodorovná izolace ve zdech chybí nebo dosloužila, doplní se <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">podřezáním zdiva</Link>: do proříznuté spáry se vloží hydroizolace, zdivo se zajistí klíny a spára se tlakově vyplní cementovou směsí. Kde řezat nejde, pomůže chemická injektáž.</P>
      <P>Výšku řezu je dobré naplánovat společně s výškou budoucí podlahy. Obě izolace pak jdou spolehlivě spojit a nový pás ve zdi neskončí pod úrovní, kde by ho podlaha obešla.</P>

      <H2>Správné pořadí prací</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Prohlídka, měření vlhkosti a určení příčiny.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odstranění staré podlahy a obnažení paty zdí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Podřezání nebo injektáž zdiva v dohodnuté výšce.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Podkladní vrstvy a hydroizolace podlahy napojená na izolaci ve zdech.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Tepelná izolace, rozvody a roznášecí vrstva, například betonový potěr.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Sanační omítky na zasolené a vlhkostí poškozené části stěn.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vyrovnání podkladu a pokládka krytiny až po vyschnutí potěru.</span></li>
      </ul>
      <P>Vybouraná podlaha je pro podřezání zevnitř výhoda. K patě zdi je lepší přístup a nemusíte se bát o novou krytinu. Když se pořadí otočí, může se hotová podlaha u stěn znovu otevírat.</P>

      <H2>Co čekat od skladby podlahy na zemině</H2>
      <P>Obvyklá skladba má odspodu zhutněný podklad, podkladní beton, hydroizolaci, tepelnou izolaci, roznášecí vrstvu a krytinu. Tloušťky a materiály závisí na výšce místnosti, únosnosti podloží a na tom, zda chcete podlahové vytápění. Navrhnout by je měl projektant.</P>
      <P>Dvě věci je dobré ověřit předem. První je radon: v místech s vyšším výskytem má izolace podlahy zároveň bránit jeho pronikání do domu. Druhou je hloubka základů, protože při snižování podlahy se nesmí základy podkopat.</P>

      <H2>Kdy je podklad připravený na krytinu</H2>
      <P>Nový potěr musí vyzrát a vyschnout. Kolik zbytkové vlhkosti je přípustné, určuje výrobce krytiny a liší se podle toho, zda pokládáte dřevo, vinyl, nebo dlažbu. Před pokládkou se proto vlhkost měří ze vzorku potěru karbidovou metodou. Příložný vlhkoměr dá jen orientační údaj.</P>
      <P>Podklad musí být také rovný, pevný a čistý. V rodinném domě v <Link href="/reference/kunetice-podlaha" className="text-primary-ink font-bold hover:underline">Kuněticích</Link> jsme starou betonovou podlahu očistili, napenetrovali a vyrovnali samonivelační stěrkou. Po jejím vyzrání jsme položili krytinu v dekoru dřeva. Celá práce zabrala 2 pracovní dny. Pod dlažbou platí podobná pravidla, více v článku o <Link href="/clanky/pokladka-obkladu" className="text-primary-ink font-bold hover:underline">přípravě podkladu pod obklady</Link>.</P>

      <H2>Kdy stačí opravit jen povrch</H2>
      <P>Ne každá stará podlaha se musí bourat. Když je beton pevný, suchý a zdi kolem nejeví známky vlhkosti, často stačí vyrovnání a nová krytina. Rozhoduje měření, ne stáří domu.</P>
      <P>Podřezání zdiva a injektáž děláme po celé republice. Podlahářské a zednické práce zajišťujeme do cca 50 km od Nových Hradů. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
