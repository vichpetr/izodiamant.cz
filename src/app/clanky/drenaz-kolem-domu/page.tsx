import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "drenaz-kolem-domu";
const TITLE = "Drenáž kolem starého domu: kdy pomůže a kdy nestačí";
const META_TITLE = "Drenáž kolem starého domu";
const DESC = "Drenáž kolem starého domu odvede vodu od základů, vzlínání ve zdech ale nezastaví. Kdy má smysl a na co si dát pozor. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["drenáž kolem domu", "drenáž starého domu", "drenáž základů", "odvodnění základů", "vlhké základy"],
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
      published="2027-02-14"
      related={["priciny-vlhkeho-zdiva", "mereni-vlhkosti-zdiva", "betonaz-zakladu"]}
      intro={<>Zeď u země je vlhká a první rada zní: udělejte drenáž. Někdy je to správně, jindy vykopete kolem domu rýhu a zdi zůstanou mokré. <strong className="text-neutral-dark">Drenáž kolem domu</strong> totiž řeší jen jeden druh vody. Vysvětlíme, kdy pomůže, kdy nestačí a proč je u starých domů potřeba kopat opatrně.</>}
    >
      <H2>Co drenáž umí</H2>
      <P>Drenáž je děrované potrubí uložené ve štěrku podél základů. Sbírá vodu, která se u domu hromadí v zemi, a odvádí ji pryč. Zemina kolem základů pak není tak nasáklá a voda na zeď netlačí.</P>
      <P>Smysl má hlavně tehdy, když:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>dům stojí ve svahu a voda k němu stéká,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>zemina je jílovitá a po dešti dlouho drží vodu,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>do sklepa po deštích nebo tání prosakuje voda,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>terén se zvedl a dům je dnes zapuštěný hlouběji než dřív.</span></li>
      </ul>

      <H2>Co drenáž neumí</H2>
      <P>Drenáž nezastaví vzlínání. Zdivo nasává vodu kapilárami i z běžně vlhké zeminy, nemusí u něj stát žádná voda. Půda pod základy zůstane vlhká i s drenáží a do zdi bez vodorovné izolace poputuje voda dál.</P>
      <P>Poznáte to podle pásu vlhkosti, který se drží u podlahy celý rok bez ohledu na déšť, často s výkvěty solí. Takovou vlhkost je potřeba přerušit přímo ve zdi. Dělá se to <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">podřezáním</Link> s vložením hydroizolace, nebo <Link href="/clanky/podrezani-nebo-injektaz" className="text-primary-ink font-bold hover:underline">injektáží</Link> tam, kde řezat nejde.</P>
      <P>Drenáž nepomůže ani na kondenzaci. Když se ve sklepě v létě rosí stěny, voda přichází ze vzduchu, ne ze země.</P>

      <H2>Nejdřív zkontrolujte levnější příčiny</H2>
      <P>Než objednáte výkop, projděte věci, které se dají opravit rychleji:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>ucpané nebo děravé okapy a svody,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>svod, který ústí hned u zdi,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>terén nebo dlažbu spádovanou k domu,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>prasklou dešťovou kanalizaci,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>záhon nebo navezenou zeminu nad úrovní původní izolace.</span></li>
      </ul>
      <P>Voda ze střechy, která končí u základů, dokáže zeď namočit víc než spodní voda. Pokud se vlhkost po opravě svodů během několika měsíců zlepší, možná drenáž nebude potřeba.</P>

      <H2>Na co dát pozor u starého domu</H2>
      <P>Staré domy bývají založené mělce, někdy jen na kamenech uložených v hlíně. Výkop pod úroveň základové spáry může zeminu pod zdí uvolnit a dům začne sedat. Proto platí několik zásad:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nejdřív kopanou sondou zjistěte, jak hluboko základy sahají a z čeho jsou.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Drenáž neukládejte hlouběji než základovou spáru, pokud to neposoudil statik.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Kopejte po úsecích, ne celý obvod najednou.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Výkop nenechávejte dlouho otevřený a chraňte ho před deštěm.</span></li>
      </ul>

      <H2>Jak má drenáž vypadat</H2>
      <P>Potrubí leží na zhutněném podkladu v rovnoměrném spádu a je obsypané štěrkem. Celý obsyp obaluje geotextilie, aby se do něj nevyplavovala hlína a trubka se nezanesla. U základů se používají spíš tuhé tyčové trubky, protože u měkké hadice z role se spád hůř hlídá.</P>
      <P>V rozích patří kontrolní šachty, aby se dalo potrubí propláchnout. A hlavně musí být kam vodu odvést: do vsaku v dostatečné vzdálenosti, do potoka nebo do dešťové kanalizace. Drenáž bez odtoku vodu u domu jen shromažďuje. Podmínky odvodu vody si předem ověřte na stavebním nebo vodoprávním úřadě.</P>
      <P>Když už jsou základy odkryté, je to vhodná chvíle zkontrolovat jejich stav a svislou izolaci. Podruhé už zahradu otevírat nechcete.</P>

      <H2>Drenáž a izolace zdí dohromady</H2>
      <P>U domu ve svahu často potřebujete obojí. Drenáž odvede vodu, která na zeď tlačí zvenku, a vodorovná izolace zastaví tu, která stoupá zdivem. Co udělat dřív, závisí na přístupu ke zdem a na výšce terénu, proto se vyplatí naplánovat to společně.</P>
      <P>Nejste si jistí, odkud voda přichází? Při prohlídce posoudíme zdivo, změříme jeho vlhkost a řekneme vám, zda je potřeba řešit vzlínání, vodu z okolí, nebo obojí. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
