import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "priprava-domu-na-podrezani";
const TITLE = "Jak připravit dům na podřezání: co zařídit předem";
const META_TITLE = "Jak připravit dům na podřezání";
const DESC = "Jak připravit dům na podřezání zdiva: přístup ke zdem, rozvody, elektřina, voda, sousedé a co čekat během prací. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["příprava na podřezání domu", "podřezání domu", "podřezání zdiva příprava", "podřezání zdiva postup", "dodatečná izolace domu"],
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
      published="2027-06-20"
      related={["jak-probiha-podrezani-domu", "vysychani-zdiva", "opadava-omitka-u-soklu"]}
      intro={<>Termín máte domluvený a přemýšlíte, co je potřeba udělat, než přijedeme. Když víte, <strong className="text-neutral-dark">jak připravit dům na podřezání</strong>, práce začnou hned první den a nic se nezdrží. Sepsali jsme věci, které se vyplatí zařídit předem, a co čekat, až začneme řezat.</>}
    >
      <H2>Přístup ke zdem</H2>
      <P>Technika potřebuje místo podél zdi, kterou budeme řezat. Kolik přesně, záleží na metodě a řekneme vám to při prohlídce. Obecně platí:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Venku odkliďte dřevo, květináče, popelnice a zahradní nábytek.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Seřízněte keře a popínavé rostliny u zdi.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Uvnitř odsuňte nábytek od obvodových stěn a sundejte lišty.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Kuchyňskou linku nebo vanu u řezané zdi řešte předem, domluvíme se, zda musí pryč.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Uvolněte cestu od brány k domu pro nářadí a materiál.</span></li>
      </ul>
      <P>Pokud plánujete vyměnit podlahy, udělejte jejich bourání před naším příjezdem. K patě zdi se pak dostaneme snáz.</P>

      <H2>Rozvody ve zdi</H2>
      <P>Tohle je nejdůležitější bod. V rovině řezu může vést voda, plyn, elektřina, topení nebo odpad. Připravte si:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>plány domu, pokud je máte, i ručně kreslené,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>fotky z předchozích oprav, kde jsou rozvody vidět,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>informaci, kudy do domu vstupují přípojky,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>místo hlavního uzávěru vody a plynu a hlavního jističe.</span></li>
      </ul>
      <P>Řekněte nám i o tom, co na plánech není: zazděný komín, stará studna, zrušené potrubí. Co se nedá přeložit, obejdeme a v daném místě zvolíme jiný postup.</P>

      <H2>Elektřina, voda a parkování</H2>
      <P>Pila i lano se chladí vodou, proto potřebujeme přívod vody a elektřinu. Jaký výkon a jistič budou nutné, upřesníme při prohlídce. Kde přípojka chybí, například u prázdného domu, dejte nám vědět dopředu.</P>
      <P>Připravte také místo pro auto s technikou co nejblíž domu. Pokud stojí dům přímo u chodníku nebo silnice, může být na zábor potřeba souhlas obce. Vyřizuje se předem, nenechávejte ho na poslední týden.</P>

      <H2>Ochrana věcí a prach</H2>
      <P>Řez s vodou práší málo, ale vznikne při něm kal. Osekávání omítek práší hodně. Z místností u řezaných zdí proto odneste, co by se mohlo zašpinit, zbytek zakryjte fólií a zalepte dveře do obytné části. Venku myslete na dlažbu a okna sklepa.</P>
      <P>Zásuvky na řezané zdi mohou být během prací bez proudu. Pokud v domě bydlíte, naplánujte si, kde budete vařit a pracovat.</P>

      <H2>Sousedé</H2>
      <P>U řadového domu nebo dvojdomku mluvte se sousedem včas. Společná zeď patří často oběma a její řezání je potřeba domluvit předem, ideálně písemně. I u samostatného domu potěší, když sousedé vědí, že pár dní uslyší techniku.</P>

      <H2>Co čekat během prací</H2>
      <P>Rodinný dům zabere obvykle 2 až 4 pracovní dny. Zeď se řeže po úsecích: každý se prořízne, vloží se izolace, zajistí klíny a vyplní směsí, teprve potom se pokračuje dál. V domě se dá zpravidla bydlet. Jednotlivé kroky popisuje článek <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">jak probíhá podřezání domu</Link>.</P>
      <P>Dobré je, když je první den na místě někdo, kdo dům zná a může rozhodnout, kdyby se ve zdi objevilo něco nečekaného.</P>

      <H2>Co si naplánovat na potom</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Otlučení zasolených omítek, pokud neproběhlo předem, a odvoz suti.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Napojení izolace podlahy na novou izolaci ve zdi.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span><Link href="/clanky/sanacni-omitky" className="text-primary-ink font-bold hover:underline">Sanační omítky</Link> na poškozené části stěn.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Čas na schnutí. Orientačně se počítá asi měsíc na centimetr tloušťky zdi, více v článku o <Link href="/clanky/vysychani-zdiva" className="text-primary-ink font-bold hover:underline">vysychání zdiva</Link>.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Obklady, neprodyšné nátěry a nábytek natěsno ke zdi až nakonec.</span></li>
      </ul>
      <P>Léto a začátek podzimu jsou pro navazující práce příjemné, protože se dá hodně větrat. Řezat se dá i v jiných obdobích, omítky ale nemají rády mráz.</P>

      <H2>Krátký seznam před příjezdem</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zdi jsou přístupné zvenku i zevnitř.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Rozvody jsou známé a označené.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Voda, elektřina a parkování jsou připravené.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Sousedé a případně obec vědí o termínu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Věci v místnostech jsou odnesené nebo zakryté.</span></li>
      </ul>
      <P>Teprve o podřezání uvažujete? Rozsah si orientačně spočítáte v <Link href="/#calculator" className="text-primary-ink font-bold hover:underline">kalkulačce</Link>. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
