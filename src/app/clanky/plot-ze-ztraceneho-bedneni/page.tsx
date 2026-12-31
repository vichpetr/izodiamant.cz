import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "plot-ze-ztraceneho-bedneni";
const TITLE = "Plot ze ztraceného bednění: základ, výztuž a postup";
const META_TITLE = "Plot ze ztraceného bednění";
const DESC = "Plot ze ztraceného bednění krok za krokem: hloubka základu, výztuž, betonáž, hlavice a kdy je potřeba povolení. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["plot ze ztraceného bednění", "sloupky ze ztraceného bednění", "základ pod plot", "betonový plot", "stavba plotu"],
};

const SERVICES = [
  { href: "/sluzby/zednicke-a-obkladacske-prace", label: "Zednické a obkladačské práce", note: "Do cca 50 km od Nových Hradů." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-03-14"
      service="zednicke"
      related={["ztracene-bedneni", "betonaz-zakladu", "pokladka-obkladu"]}
      intro={<>Plot snáší počasí celý rok, opírá se do něj vítr a v zimě pod ním promrzá zem. <strong className="text-neutral-dark">Plot ze ztraceného bednění</strong> to zvládne, když má pořádný základ a výztuž. Projdeme postup od výkopu po hlavice a ukážeme i plot, který jsme takto stavěli.</>}
    >
      <H2>Celá zeď, nebo jen sloupky</H2>
      <P>Ze ztraceného bednění se dá postavit souvislá zeď, nebo jen sloupky s výplní z kovu či dřeva. Zeď lépe odcloní ulici, ale potřebuje základ po celé délce a víc betonu. Také vítr se do ní opře celou plochou. Sloupky s podezdívkou jsou lehčí a řídkou výplní vítr částečně projde, plná výplň se ale chová podobně jako zeď.</P>
      <P>V <Link href="/reference/dolni-bezdekov-plot" className="text-primary-ink font-bold hover:underline">Dolním Bezděkově</Link> jsme zvolili sloupky. Vyzdili jsme je z tvárnic, vyztužili, zalili betonem a osadili hlavicemi. Mezi ně přišly betonové podezdívky a kovové dílce s bránou a brankou. Práce zabrala 3 až 4 pracovní dny.</P>

      <H2>Základ rozhoduje</H2>
      <P>Základ musí sahat do nezámrzné hloubky. V běžných podmínkách se počítá s hloubkou zhruba 80 cm, ve vyšších polohách a v jílovité půdě s větší. Mělký základ může promrzající zem nadzvednout a plot pak popraská nebo se nakloní.</P>
      <P>Pod souvislou zeď i pod zděnou podezdívku patří základový pás po celé délce. Samostatné patky stačí pod sloupky, mezi kterými není zděná podezdívka. Z betonu základu musí vyčnívat svislá výztuž, na kterou se tvárnice nasadí. Propojuje plot se základem a brání jeho převrácení. Dodatečně se dá doplnit jen vlepením do vrtaných otvorů podle návrhu statika. Na zásady betonáže se podívejte v článku o <Link href="/clanky/betonaz-zakladu" className="text-primary-ink font-bold hover:underline">betonáži základů</Link>.</P>

      <H2>Postup krok za krokem</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vytyčit hranici pozemku, výšky a polohu brány. Ověřit, kudy vedou sítě.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vykopat základ, začistit dno, případně nasypat a zhutnit štěrkový podsyp, a uložit výztuž.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zabetonovat základ s vyčnívajícími pruty a nechat ho vyzrát.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Na základ provést vodorovnou izolaci podle projektu, hlavně pokud se bude plot omítat.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>První řadu tvárnic uložit do malty a pečlivě vyrovnat, aby na ni další správně dosedly.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>U zdi skládat další řady na vazbu, u sloupků podle návodu výrobce. Výztuž vkládat podle projektu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Před betonáží osadit kotvy pro výplň, bránu a branku, které se mají zabetonovat, i chráničky pro kabely.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zalévat vždy jen několik řad, obvykle nejvýše 3 až 4 podle návodu výrobce, a beton zhutnit, aby v dutinách nezůstal vzduch.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Zakončit korunu hlavicemi nebo stříškou.</span></li>
      </ul>
      <P>Průměr a počet prutů určuje projekt nebo statik podle rozměrů plotu, rozestupu sloupků, výplně a zatížení větrem. U sloupků pro bránu počítá i s její hmotností. U vyšší plné zdi a u zdi, která zároveň drží zeminu, je statický návrh nutný. Opěrná zeď není plot a počítá se jinak.</P>

      <H2>Dilatace a voda</H2>
      <P>Dlouhá betonová zeď se s teplotou roztahuje a smršťuje. Rozdělte ji proto dilatačními spárami na úseky, jinak si spáru udělá sama v podobě trhliny. Rozteč určí projekt podle délky a tloušťky.</P>
      <P>Plotu škodí i voda shora. Koruna musí být zakrytá a voda z ní má odkapávat mimo líc zdi. Při obnově staršího zděného plotu (<Link href="/reference/bily-kun-plot" className="text-primary-ink font-bold hover:underline">Bílý Kůň</Link>) jsme korunu oplechovali a stěny opatřili stěrkou s perlinkou a fasádní omítkou. Pokud chcete tvárnice omítnout, počítejte s penetrací a výztužnou síťovinou.</P>

      <H2>Kdy je potřeba povolení</H2>
      <P>Podle přílohy č. 1 stavebního zákona patří mezi drobné stavby oplocení do výšky 2 m mezi pozemky, které se nacházejí v zastavitelném území. Drobná stavba povolení stavebního úřadu nevyžaduje. Vyšší plot nebo plot mimo zastavitelné území už do této výjimky nespadá.</P>
      <P>Plot k ulici nebo jinému veřejnému prostranství musí navíc vhodně navazovat na oplocení v místě obvyklé a nesmí zhoršit průchodnost ani kvalitu tohoto prostranství. Pravidla může zpřísnit územní plán obce, památková ochrana nebo ochranné pásmo silnice. Před stavbou se proto zeptejte na stavebním úřadě, zvlášť u plotu na hranici s ulicí.</P>

      <H2>Časté chyby</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Mělký základ bez výztuže vytažené do zdi.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Tvárnice vyplněné místo betonu zeminou nebo sutí.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nerovná první řada, na kterou další tvárnice špatně dosedají.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Nezakrytá koruna, do které zatéká.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Brána zavěšená na sloupku, který na její váhu nebyl navržený.</span></li>
      </ul>
      <P>Zednické práce včetně plotů děláme do cca 50 km od Nových Hradů v Pardubickém kraji. Napište nám délku plotu, požadovanou výšku a přiložte pár fotek místa. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše služby</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
