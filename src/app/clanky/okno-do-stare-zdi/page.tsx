import type { Metadata } from "next";
import Link from "next/link";
import { Icons } from "@/components/Icons";
import ArticleLayout, { H2, P, ServiceLinks } from "@/components/ArticleLayout";
import { pageMetadata } from "@/lib/seo";
import { isSlugPublished } from "@/lib/articles";

const SLUG = "okno-do-stare-zdi";
const TITLE = "Nové okno do staré zdi: řez místo bourání";
const META_TITLE = "Nové okno do staré zdi";
const DESC = "Nové okno do staré zdi: proč otvor raději vyříznout než vybourat, kdy je nutný statik a jak práce postupují. Vracíme zdraví vaší stavbě.";

export const metadata: Metadata = {
  ...pageMetadata({ path: "/clanky/" + SLUG, title: META_TITLE, description: DESC }),
  robots: { index: isSlugPublished(SLUG), follow: true },
  keywords: ["nové okno do staré zdi", "vyříznutí otvoru do zdi", "okenní otvor v nosné zdi", "řezání otvoru do zdiva", "zvětšení okna"],
};

const SERVICES = [
  { href: "/sluzby/diamantove-lano", label: "Diamantové lano", note: "Kámen, beton i silné zdivo bez limitu tloušťky." },
  { href: "/sluzby/retezova-pila", label: "Řetězová pila", note: "Cihelné zdivo s pravidelnou ložnou spárou." },
];

export default function Page() {
  return (
    <ArticleLayout
      slug={SLUG}
      title={TITLE}
      description={DESC}
      published="2027-05-09"
      related={["rezani-betonu-diamantovym-lanem", "rekonstrukce-stareho-domu-vlhkost", "podrezani-kamenneho-zdiva"]}
      intro={<>Tmavá místnost ve starém domě by si zasloužila okno. Jenže zeď je půl metru silná, poskládaná z různých materiálů a po prvních úderech kladiva se z ní sypou celé kameny. <strong className="text-neutral-dark">Nové okno do staré zdi</strong> se dá udělat i šetrněji: po posouzení a zajištění zdi se hrany otvoru vyříznou a zdivo mezi nimi se postupně vybere.</>}
    >
      <H2>Jaká rizika má bourání staré zdi</H2>
      <P>Staré zdivo drží pohromadě malta, která bývá po desetiletích měkká. Rázy kladiva se šíří daleko za hranu otvoru. Mohou se uvolnit cihly, které měly zůstat, a popraskat omítky v místnosti i na fasádě. Otvor pak bývá větší, než jste chtěli.</P>
      <P>Nerovné ostění se pak musí dozdívat a vyrovnávat, než do něj okno vůbec půjde osadit.</P>

      <H2>Co se změní, když se řeže</H2>
      <P>Diamantové lano projde celou tloušťkou zdi najednou a poradí si s cihlou, kamenem i betonem. Pracuje s vodou, bez rázů a téměř bez prachu. Hrany jsou rovné a riziko, že se okolní zdivo uvolní, je menší než při práci s kladivem.</P>
      <P>V <Link href="/reference/kutna-hora-okna" className="text-primary-ink font-bold hover:underline">Kutné Hoře</Link> jsme takto řezali obvodovou zeď staršího domu vyzděnou z různých materiálů. Na omítce jsme vyznačili linie, postavili lešení s vodicí kolejnicí a přesně podle nich vedli svislé řezy. Práce trvala 1 pracovní den a rovné hrany usnadnily osazení rámů.</P>

      <H2>Nejdřív statik, potom pila</H2>
      <P>Zeď nad budoucím otvorem může nést strop, další podlaží i střechu. Když pod ní materiál odeberete, musí zatížení převzít překlad nebo jiné řešení, které navrhne statik. Před řezem proto statik určí:</P>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>zda je zeď nosná a kolik toho nese,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>jaký překlad použít a jak dlouhé uložení na zdivu po stranách potřebuje,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>jak zeď během prací podepřít,</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>jak daleko má být otvor od rohu a od sousedních oken.</span></li>
      </ul>
      <P>Překlad se zpravidla osazuje dřív, než se otvor pod ním vybere. U silné zdi se často osazuje nadvakrát, nejdřív z jedné strany a potom z druhé.</P>

      <H2>Obvyklý postup</H2>
      <ul className="space-y-2 text-neutral-dark/80">
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Návrh statika a rozměry okna od výrobce.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Vyznačení otvoru s rezervou na montáž rámu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Dočasné zajištění zdi a podle potřeby i stropu podle návrhu statika.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Osazení překladu a ověření, že může převzít zatížení.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Svislé řezy po stranách, případně vodorovný řez v parapetu.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Odebrání zdiva mezi řezy po menších kusech.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Začištění ostění a osazení okna.</span></li>
        <li className="flex gap-3"><Icons.CheckCircle2 className="w-5 h-5 text-primary shrink-0 mt-0.5" /><span>Napojení omítek uvnitř i venku.</span></li>
      </ul>
      <P>Statik navrhne překlad a podepření, stavební firma je podle návrhu osadí a my provedeme řezy. Kdo co zajistí, je dobré si říct dřív, než se začne.</P>

      <H2>Jak je to s povolením</H2>
      <P>Nový otvor v obvodové zdi zpravidla mění vzhled domu a často zasahuje do nosné konstrukce. Stavební zákon přitom osvobozuje od povolení jen stavební úpravy, které neovlivní mechanickou odolnost a stabilitu stavby, významně nezmění její vzhled ani účel užívání a nemohou negativně ovlivnit požární bezpečnost.</P>
      <P>U nového okna tedy počítejte s tím, že povolení budete pravděpodobně potřebovat. Zeptejte se na stavebním úřadě ještě před objednáním okna. Okno směrem k sousedovi se navíc posuzuje kvůli odstupům a u památkově chráněného domu má slovo památkář.</P>

      <H2>Co prověřit ve zdi</H2>
      <P>Než se začne vrtat a řezat, nechte ověřit, kudy vedou elektřina, plyn, voda, odpady a topení. Dotčené rozvody je potřeba předem odborně odpojit nebo zajistit. U starých domů bývají ve zdech i zazděné komíny a původní otvory. Nad zazděným oknem se někdy zachoval překlad nebo klenba. Zda se dají využít, posoudí statik.</P>
      <P>Prohlédněte také patu zdi. Pokud je vlhká, naplánujte sanaci společně s oknem, ať omítku neotloukáte dvakrát. Pořadí obou zásahů určí statik. Jak práce poskládat za sebe, popisuje článek o <Link href="/clanky/rekonstrukce-stareho-domu-vlhkost" className="text-primary-ink font-bold hover:underline">rekonstrukci starého domu</Link>.</P>

      <H2>Co nám poslat</H2>
      <P>Stačí fotky zdi zevnitř i zvenku, její tloušťka a rozměr budoucího otvoru. Pokud už máte návrh statika, přiložte ho. Nabídku počítáme podle plochy řezu, tedy součinu délky řezů a tloušťky zdi, a podle přístupu. Cenu, dopravu i prohlídku domluvíme individuálně předem.</P>

      <H2>Naše metody</H2>
      <ServiceLinks items={SERVICES} />
    </ArticleLayout>
  );
}
