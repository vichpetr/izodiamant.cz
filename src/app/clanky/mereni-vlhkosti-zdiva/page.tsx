import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "mereni-vlhkosti-zdiva";
const TITLE = "Měření vlhkosti zdiva: čím se měří a co čísla znamenají";
const META_TITLE = "Měření vlhkosti zdiva: jak na to";
const DESC = "Měření vlhkosti zdiva příložným vlhkoměrem i ze vzorku: co která metoda ukáže, kde měřit a jak číst výsledky. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["měření vlhkosti zdiva", "vlhkoměr na zdivo", "jak změřit vlhkost zdi", "vlhkost zdiva v procentech", "karbidová metoda"],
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
      published="2027-01-31"
      related={["jak-poznat-vzlinajici-vlhkost", "priciny-vlhkeho-zdiva", "vysychani-zdiva"]}
      intro={<>Vlhkoměr z hobby marketu ukáže číslo během vteřiny. Co ale to číslo znamená, už na displeji nestojí. <strong className="text-neutral-dark">Měření vlhkosti zdiva</strong> má smysl, když víte, čím měříte, kde měříte a s čím výsledek porovnáváte. Projdeme běžné metody a řekneme vám, na co si dát pozor.</>}
    >
      <H2>Příložný vlhkoměr: rychlý, ale jen orientační</H2>
      <P>Příložné a hrotové přístroje neměří vodu přímo. Sledují, jak materiál vede proud nebo jak se chová v elektrickém poli, a z toho vlhkost odhadují. Hodí se na rychlé porovnání míst mezi sebou: kde je zeď vlhčí a kde sušší.</P>
      <P>Na přesné procento se spolehnout nedá. Výsledek ovlivní druh materiálu, kov ve zdi a hlavně soli. Ve starém zasoleném zdivu mohou přístroje, hlavně hrotové, hlásit vysokou vlhkost i tam, kde je vody méně. Běžný přístroj s krátkými hroty navíc měří jen blízko povrchu, ne v hloubce stěny.</P>

      <H2>Měření ze vzorku: přesnější cesta</H2>
      <P>Spolehlivější je odebrat ze zdi vzorek a změřit vodu přímo v něm. Používají se dvě metody:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Karbidová metoda: rozdrcený vzorek se v tlakové nádobě smíchá s karbidem vápníku. Ten reaguje s vodou a z tlaku vzniklého plynu se odečte vlhkost. Výsledek je na místě za několik minut.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Gravimetrická metoda: vzorek se zváží, vysuší v laboratorní sušárně do ustálené hmotnosti a zváží znovu. Z rozdílu se vypočítá obsah vody. Trvá déle, ale je referenční: ostatní metody se srovnávají s ní.</span></li>
      </ul>
      <P>Vzorek odeberte z hloubky stěny, ne jen z omítky, a vrtejte pomalu. Při rychlém vrtání se materiál zahřeje a část vody se odpaří dřív, než ji změříte.</P>

      <H2>Kde na zdi měřit</H2>
      <P>Jedno měření na jednom místě neřekne skoro nic. Vypovídá až srovnání několika míst:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>těsně nad podlahou,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>ve stejné svislé linii asi metr nad podlahou,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>na suchém úseku zdi ze stejného materiálu a se stejným povrchem.</span></li>
      </ul>
      <P>Různé materiály neporovnávejte, rozdíl by mohl způsobit jen druh cihly nebo omítky. Když je zeď dole výrazně vlhčí než nahoře, odpovídá to vzlínání ze základů. Vlhké místo uprostřed stěny nebo pod stropem ukazuje spíš na zatékání nebo potrubí. Měřte ve více svislých řadách. U každé hodnoty si zapište místo a datum, abyste mohli měření za pár měsíců zopakovat.</P>

      <H2>Co znamenají procenta</H2>
      <P>Vlhkost zdiva se udává v procentech hmotnosti, tedy kolik váží voda v poměru k suchému materiálu. U zdiva z plných pálených cihel se používá tato orientační stupnice podle normy ČSN P 73 0610:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>pod 3 %: velmi nízká vlhkost,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>od 3 do 5 %: nízká,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>od 5 do 7,5 %: zvýšená,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>od 7,5 do 10 %: vysoká,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>nad 10 %: velmi vysoká.</span></li>
      </ul>
      <P>Stupnice platí pro měření ze vzorku. Hutný kámen nebo beton pojmou mnohem méně vody, u kamenné zdi se proto vzorek bere z malty ve spárách. Příložné přístroje často ukazují vlastní dílky, které s procenty hmotnosti nesouvisí, i když vypadají podobně. Vždy si v návodu ověřte, co přístroj zobrazuje.</P>

      <H2>Nezapomeňte na soli</H2>
      <P>Kde voda vzlíná dlouho, tam se nahromadily i soli. Některé z nich na sebe vážou vlhkost ze vzduchu, takže zeď může zůstat vlhká i poté, co se přísun vody zastaví. U zasoleného zdiva se proto vyplatí nechat ze vzorku zjistit také obsah solí. Pomůže to rozhodnout, kolik omítky otlouct a jakou použít novou. Jak soli poznáte na pohled, popisuje článek o <Link href="/clanky/bile-vykvety-salpetr" className="text-primary-ink font-bold hover:underline">bílých výkvětech</Link>.</P>

      <H2>Číslo ukáže kolik, ne odkud</H2>
      <P>Sebepřesnější měření řekne jen to, kolik vody ve zdi je. Nepoví, jestli přišla ze základů, ze střechy, nebo zkondenzovala ze vzduchu. K tomu je potřeba prohlédnout dům: výšku vlhkého pásu, okapy, terén, rozvody i skladbu zdiva. Příčinu pomůže určit přehled <Link href="/clanky/priciny-vlhkeho-zdiva" className="text-primary-ink font-bold hover:underline">příčin vlhkého zdiva</Link> a <Link href="/clanky/jak-poznat-vzlinajici-vlhkost" className="text-primary-ink font-bold hover:underline">jednoduchý fóliový test</Link>.</P>
      <P>Měření má smysl i po sanaci. Po zastavení přísunu vody zdivo vysychá postupně a opakované měření na stejných místech ukáže, zda vlhkost opravdu klesá. Víc o tom píšeme v článku o <Link href="/clanky/vysychani-zdiva" className="text-primary-ink font-bold hover:underline">vysychání zdiva</Link>.</P>

      <H2>Kdy si nechat zdivo změřit</H2>
      <P>Pokud plánujete novou omítku, podlahu nebo koupi domu a zeď vypadá podezřele, nechte ji posoudit dřív, než začnete utrácet. Při prohlídce změříme vlhkost, podíváme se na materiál a tloušťku zdí a doporučíme postup. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
