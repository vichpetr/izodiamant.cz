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
      intro={<>Zeď u země je vlhká a první rada zní: udělejte drenáž. Někdy je to správná rada, jindy vykopete kolem domu rýhu a zdi zůstanou mokré. <strong className="text-neutral-dark">Drenáž kolem domu</strong> totiž řeší jen jeden druh vody. Vysvětlíme, kdy pomůže, kdy nestačí a proč je u starých domů potřeba kopat opatrně.</>}
    >
      <H2>Co drenáž umí</H2>
      <P>Drenáž je děrované potrubí uložené ve štěrku podél základů. Sbírá vodu, která se u domu hromadí v zemi, a odvádí ji pryč. Zemina kolem základů pak není tak nasáklá a voda na zeď méně tlačí. Hydroizolaci ale drenáž nenahradí.</P>
      <P>Smysl má hlavně tehdy, když:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>dům stojí ve svahu a voda k němu stéká,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>zemina je jílovitá a po dešti dlouho drží vodu,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>do sklepa po deštích nebo tání prosakuje voda,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>okolní terén se zvedl, u stěn se drží voda a samotná úprava terénu nestačí.</span></li>
      </ul>

      <H2>Co drenáž neumí</H2>
      <P>Drenáž nezastaví vzlínání. Zdivo nasává vodu kapilárami i z běžně vlhké zeminy, nemusí u něj stát žádná voda. Půda pod základy může zůstat vlhká i s drenáží a zdí bez vodorovné izolace pak voda stoupá dál.</P>
      <P>Na vzlínání upozorní pás vlhkosti, který se drží u podlahy celý rok bez ohledu na déšť, často s výkvěty solí. Než se pustíte do zásahu, nechte příčinu ověřit. Pokud se vzlínání potvrdí, zastaví se přímo ve zdi: <Link href="/clanky/jak-probiha-podrezani-domu" className="text-primary-ink font-bold hover:underline">podřezáním</Link> s vložením hydroizolace, nebo <Link href="/clanky/podrezani-nebo-injektaz" className="text-primary-ink font-bold hover:underline">injektáží</Link> tam, kde řezat nejde.</P>
      <P>Drenáž nepomůže ani proti kondenzaci. Když se ve sklepě v létě rosí stěny, kapky na nich vznikají z vlhkosti ve vzduchu. Zdivo přitom může být zároveň vlhké i od země.</P>

      <H2>Nejdřív prověřte, co se dá opravit levněji</H2>
      <P>Než objednáte výkop, projděte věci, které se dají opravit rychleji:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>ucpané nebo děravé okapy a svody,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>svod, který ústí hned u zdi,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>terén nebo dlažbu spádovanou k domu,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>prasklou dešťovou kanalizaci,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>záhon nebo navezenou zeminu nad úrovní původní izolace.</span></li>
      </ul>
      <P>Voda ze střechy, která končí u základů, dokáže zeď namočit víc než spodní voda. Pokud se vlhkost po opravě svodů během několika měsíců sníží, možná drenáž nebude potřeba.</P>

      <H2>Na co dát pozor u starého domu</H2>
      <P>Staré domy bývají založené mělce, někdy jen na kamenech uložených v hlíně. Nevhodný výkop může zeminu u základů uvolnit a dům začne sedat. Proto platí několik zásad:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zjistěte, kudy vedou podzemní rozvody a přípojky.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Hloubku a stav základů nechte ověřit sondou a postup výkopu proberte se statikem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Drenáž ukládejte nad úroveň základové spáry a tak, aby se základ nepodkopal. Hlouběji jen po posouzení statikem.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Kopejte po úsecích podle navrženého postupu, ne celý obvod najednou. Ani mělčí výkop nemusí být u starého zdiva bezpečný.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Výkop zajistěte proti sesutí a pádu, do nezajištěného nevstupujte.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nenechávejte ho dlouho otevřený a chraňte ho před deštěm.</span></li>
      </ul>

      <H2>Jak má drenáž vypadat</H2>
      <P>Potrubí leží ve štěrkovém loži v rovnoměrném spádu a je obsypané štěrkem. Celý obsyp obaluje geotextilie, aby se do něj nevyplavovala hlína a trubka se nezanesla. U základů se používají spíš tuhé tyčové trubky, protože u ohebné trubky z role se spád hůř hlídá. Do děrované drenáže nesvádějte vodu z okapů, ta by při dešti základy podmáčela. Svody potřebují vlastní plné potrubí.</P>
      <P>Do rohů patří kontrolní šachty, aby se dalo potrubí propláchnout. A hlavně musí být kam vodu odvést: do vsaku v dostatečné vzdálenosti, do potoka nebo do dešťové kanalizace. Drenáž bez odtoku vodu u domu jen shromažďuje. Souhlas správce a podmínky na úřadě si ověřte předem. Projektant má posoudit i to, zda se voda při přívalovém dešti nemůže vracet k domu.</P>
      <P>Průchodnost drenáže kontrolujte aspoň jednou ročně a podle potřeby ji nechte propláchnout.</P>
      <P>Když už jsou základy odkryté, je to vhodná chvíle opravit zdivo a doplnit svislou izolaci, kterou staré domy většinou nemají. Štěrk přímo u neizolované zdi by k ní mohl vodu i přivádět. Podruhé už zahradu rozkopávat nechcete.</P>

      <H2>Drenáž a izolace zdí dohromady</H2>
      <P>U domu ve svahu se často kombinují tři opatření. Svislá izolace chrání stěnu před vodou z okolní zeminy, vodorovná izolace zastaví vodu stoupající zdivem a drenáž odvádí přebytečnou vodu od domu. Co udělat dřív, závisí na přístupu ke zdem a na výšce terénu, proto se vyplatí naplánovat vše dohromady.</P>
      <P>My se věnujeme zdivu: vodorovnou izolaci doplníme podřezáním nebo injektáží. Drenáž ani svislou izolaci neděláme, výkopové práce svěřte firmě, která se na ně zaměřuje. Rádi s ní sladíme pořadí prací.</P>
      <P>Nejste si jistí, odkud voda přichází? Při prohlídce posoudíme zdivo, změříme jeho vlhkost a řekneme vám, zda je potřeba přerušit vzlínání. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
