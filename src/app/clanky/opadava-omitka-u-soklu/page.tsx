import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "opadava-omitka-u-soklu";
const TITLE = "Opadává omítka u soklu: příčiny a oprava";
const META_TITLE = "Opadává omítka u soklu? Příčiny";
const DESC = "Opadává omítka u soklu? Jak poznat, zda za to může vlhkost, soli, nebo odstřikující voda, a jak sokl opravit. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["opadává omítka u soklu", "oprava soklu domu", "opadávající omítka", "vlhký sokl", "omítka na sokl"],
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
      published="2027-06-06"
      related={["sanacni-omitky", "bile-vykvety-salpetr", "priciny-vlhkeho-zdiva"]}
      intro={<>Na jaře sokl opravíte a po zimě z něj omítka znovu opadá. Pokud vám <strong className="text-neutral-dark">opadává omítka u soklu</strong> opakovaně, nebude chyba jen v maltě. Sokl je místo, kde se potkává voda ze země, déšť, sníh a sůl z chodníku. Ukážeme vám, jak příčinu poznat a opravit sokl ve správném pořadí.</>}
    >
      <H2>Proč trpí právě sokl</H2>
      <P>Spodních několik desítek centimetrů fasády dostává vodu ze všech stran. Zespodu ji nasává zdivo, zvenku odstřikuje déšť od dlažby, v zimě u zdi leží sníh. Voda v omítce mrzne, zvětšuje objem a omítku odtrhává po vrstvách. Přidají se soli, které při vysychání krystalizují a dělají totéž zevnitř.</P>

      <H2>Čtyři nejčastější příčiny</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vzlínající vlhkost: poškození běží v souvislém pásu podél zdi a bývá i uvnitř domu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odstřikující voda a sníh: omítka trpí nejvíc u zpevněné plochy a u rohů, vnitřek zůstává suchý.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Soli: na povrchu jsou bílé výkvěty a omítka se mění v písek.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nevhodný materiál: příliš hutná cementová omítka nebo neprodyšný nátěr drží vodu ve zdi a odlupuje se ve velkých deskách.</span></li>
      </ul>
      <P>Často jich najdete několik najednou. Podívejte se proto i na druhou stranu zdi. Když je vlhký pás venku i uvnitř ve stejné výšce, ukazuje to na vzlínání.</P>

      <H2>Co nefunguje</H2>
      <P>Častou chybou je nahodit vlhký sokl hutnou cementovou omítkou, aby něco vydržel. Ta ale může omezit vysychání zdi. Vlhkost se pak projeví výš a začne opadávat omítka nad soklem.</P>
      <P>Podobně dopadne obklad nebo marmolit na vlhké zdi. Chvíli vypadá dobře, potom se odlepí i s podkladem. Dekorativní povrch patří až na suché zdivo.</P>

      <H2>Oprava ve správném pořadí</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zjistit příčinu a změřit vlhkost zdiva.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Opravit okapy, svody a spád terénu, aby voda tekla od domu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Otlouct poškozenou omítku, u vzlínání nejméně 80 cm nad hranici vlhkosti.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Pokud voda vzlíná, přerušit ji ve zdi podřezáním nebo injektáží.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vyškrábat zasolené spáry a zdivo očistit nasucho.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odkryté zdivo chránit před deštěm a mrazem a nové výkvěty odstraňovat nasucho.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nanést sanační omítku vhodnou pro sokl podle technického listu a nezatahovat ji pod terén, pokud to výrobce nedovoluje.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Po vyzrání ji natřít vysoce prodyšnou barvou, kterou výrobce k omítce doporučuje, například silikátovou.</span></li>
      </ul>
      <P>Suť z otlučené omítky odvezte hned. Obsahuje soli a déšť by je spláchl zpátky k základům.</P>

      <H2>Jak jsme opravovali sokl v Pardubicích</H2>
      <P>V <Link href="/reference/uspesna-vymena-omitky-za-sanacni-pardubice-07-2023" className="text-primary-ink font-bold hover:underline">centru Pardubic</Link> se omítka na soklu odlupovala a byly na ní výkvěty a vlhké mapy. Otloukli jsme ji až na cihlu, vyškrábali zasolené spáry a po očištění nahodili sanační omítku. Práce trvala 2 pracovní dny.</P>
      <P>Sanační omítka řeší zbytkovou vlhkost a soli. Trvalý výsledek má tehdy, když je přerušený přísun vody. Proč tomu tak je, vysvětlujeme v článku o <Link href="/clanky/sanacni-omitky" className="text-primary-ink font-bold hover:underline">sanačních omítkách</Link>.</P>

      <H2>Kdy stačí jen nová omítka</H2>
      <P>Pokud je zdivo suché, na zdi nejsou výkvěty a poškození způsobil odstřik nebo mráz, zásah do zdiva není potřeba. Stačí upravit okolí a zvolit omítku určenou pro sokl. Pomůže pás kačírku podél domu, který tlumí odstřik lépe než dlažba dotažená až ke zdi.</P>
      <P>S rozhodnutím pomůže měření vlhkosti spolu s prohlídkou zdiva a okolí domu. Jak na to a co hodnoty znamenají, najdete v článku o <Link href="/clanky/mereni-vlhkosti-zdiva" className="text-primary-ink font-bold hover:underline">měření vlhkosti zdiva</Link>.</P>

      <H2>Jak sokl udržet v pořádku</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Neskládejte ke zdi dřevo, hlínu ani listí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>V zimě odhrnujte sníh od domu a u zdi nesolte, použijte písek nebo drť.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Jednou ročně zkontrolujte svody a okapy.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Trhliny opravte dřív, než do nich zateče a přijde mráz.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Neprodyšné nátěry na starém zdivu vynechte.</span></li>
      </ul>
      <P>Pošlete nám fotku soklu zvenku a stejného místa zevnitř. Poznáme z ní, na co se při prohlídce zaměřit. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
