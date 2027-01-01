import type { Metadata } from "next";
import { Icons } from "@/components/Icons";
import Link from "next/link";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "plisen-na-zdech";
const TITLE = "Plíseň na zdi: příčiny a trvalé odstranění";
const DESC = "Plíseň na zdi se vrací, dokud trvá vlhkost. Jak poznat, jestli jde o kondenzaci nebo vzlínání, a jak ji odstranit natrvalo. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["plíseň na zdi","plíseň na zdech","plíseň v bytě","jak odstranit plíseň","plíseň ze zdi","černá plíseň zdivo","plíseň a vlhkost"],
};

const SERVICES = [
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i silné zdivo bez limitu tloušťky." },
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné zdivo s pravidelnou ložnou spárou." },
  { href: "/sluzby/chemicka-injektaz", label: "Chemická injektáž", note: "Tam, kde nelze mechanicky řezat." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2026-09-27"
      intro={<><strong className="text-neutral-dark">Plíseň na zdi</strong> se vrací, dokud je zeď vlhká. Skvrny nahoře v rozích a za nábytkem obvykle způsobuje kondenzace, skvrny v pásu nad podlahou vzlínající vlhkost. Podle toho se liší i řešení.</>}
    >
      <H2>Kondenzace, nebo vzlínající vlhkost?</H2>
      <P>Kondenzační plíseň se typicky objevuje v horních rozích místností, za skříněmi u vnějších stěn a kolem okenních rámů, tedy v místech tepelných mostů a špatného proudění vzduchu. Souvisí s vysokou vlhkostí v interiéru, nedostatečným větráním a chladnými povrchy.</P>
      <P>Vzlínající vlhkost naopak postihuje spodní část stěn, pás při podlaze, sokly a suterény. Bývá provázená opadávající omítkou a solnými výkvěty. Určení správné příčiny je zásadní, protože řešení kondenzace vzlínající vlhkost nevyřeší a naopak.</P>

      <H2>Proč plíseň na zdi vzniká</H2>
      <P>Plíseň potřebuje k růstu tři věci: vlhkost, živiny a vhodnou teplotu. Živiny najde téměř na každém povrchu, v prachu i v omítce, a teplota v obytných místnostech jí vyhovuje. Rozhodujícím a jediným ovlivnitelným faktorem je proto vlhkost.</P>
      <P>Při kondenzaci se vzdušná vlhkost sráží na chladných a málo větraných plochách. Vzlínající vlhkost stoupá zdivem od základů. Méně častou příčinou je zatékání nebo prasklé potrubí.</P>

      <H2>Zdravotní rizika plísně</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Plísně uvolňují do vzduchu spory, které se snadno vdechují.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Mohou spouštět a zhoršovat alergie a projevovat se rýmou, kašlem či podrážděnýma očima.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>U citlivých osob a astmatiků zhoršují dýchací potíže.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Dlouhodobý pobyt ve zaplísněném prostředí zatěžuje imunitní i dýchací systém, nejvíce u dětí a seniorů.</span></li>
      </ul>

      <H2>Jak odstranit plíseň krok za krokem</H2>
      <ol className="list-decimal pl-6 space-y-2 text-neutral-dark/80">
        <li>Zjistěte, odkud se vlhkost bere. Bez toho se plíseň vrátí.</li>
        <li>Nasaďte si respirátor, rukavice a ochranné brýle. Otevřete okno a zavřete dveře do ostatních místností.</li>
        <li>Plochu postříkejte přípravkem proti plísním a nechte ho působit podle návodu. Různé čisticí prostředky nikdy nemíchejte, přípravky s chlorem mohou s jinými uvolnit jedovatý plyn.</li>
        <li>Porost setřete vlhkým hadrem nebo kartáčem. Suchou plíseň nekartáčujte, spory by se rozvířily do vzduchu.</li>
        <li>Prorostlou malbu a opadávající omítku odstraňte a plochu ošetřete znovu.</li>
        <li>Nechte zeď vyschnout. Novou malbu nanášejte až na suchý podklad.</li>
        <li>Odstraňte příčinu vlhkosti, jak popisujeme níže.</li>
      </ol>
      <P>Sami zvládnete menší místo, zhruba do jednoho metru čtverečního. Větší plochu nebo plíseň v domácnosti s astmatikem či alergikem raději svěřte odborné firmě.</P>

      <H2>Proč fungicidní nátěr nestačí</H2>
      <P>Přetření plesnivé plochy fungicidním přípravkem odstraní viditelný porost, ale neřeší jeho příčinu. Dokud zůstává povrch vlhký, plíseň se během několika týdnů vrátí na stejné místo.</P>
      <P>Chemické ošetření má smysl jako první krok, který zlikviduje stávající porost. Trvalý účinek ale přijde teprve tehdy, když se odstraní zdroj vlhkosti, díky němuž plíseň roste.</P>

      <H2>Trvalé řešení podle příčiny</H2>
      <P>U kondenzační plísně je cílem snížit vlhkost vzduchu a zajistit, aby povrchy nebyly chladné. Pomáhá pravidelné a intenzivní větrání, vytápění bez velkých teplotních výkyvů, odsun nábytku od vnějších stěn a odstranění tepelných mostů. To vše je v rukou majitele nebo se řeší úpravou konstrukce.</P>
      <P>U vzlínající vlhkosti je nutná <Link href="/sluzby/sanace-vlhkeho-zdiva" className="text-primary-ink font-bold hover:underline">sanace vlhkého zdiva</Link>. Přeruší se přísun vody vytvořením vodorovné hydroizolační bariéry mechanickým podřezáním, nebo chemickou injektáží tam, kde řezat nelze. Poté se vymění zasolené omítky za sanační a zdivo postupně přirozeně vyschne. Bez odstranění vlhkosti u zdroje je jakýkoli zásah do povrchu jen dočasný.</P>

      <H2>Jak zjistit příčinu a začít</H2>
      <P>Podle umístění a rozsahu plísně lze odhadnout, zda jde o kondenzaci, nebo o vzlínající vlhkost, spolehlivé určení ale patří do rukou odborníka přímo na místě. Podle příčiny se pak volí správný postup, aby se plíseň nevracela.</P>
      <P>Pokud za plísní stojí vlhké zdivo, cenu, dopravu i prohlídku domluvíme individuálně předem. Orientační cenu sanace podle metody a rozsahu si můžete spočítat v naší online kalkulačce.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
