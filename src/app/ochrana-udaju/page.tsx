import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  path: '/ochrana-udaju',
  title: "Ochrana osobních údajů",
  description: "Zásady zpracování a ochrany osobních údajů na webu izodiamant.cz v souladu s GDPR. Informace o tom, jak chráníme vaše data při poptávce sanace zdiva.",
});

export default function PrivacyPolicy() {
  return (
    <main className="min-h-screen bg-neutral-light text-foreground">
      <Header />
      <section className="pt-32 pb-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 bg-white p-8 md:p-16 rounded-3xl shadow-sm border border-neutral-dark/5">
          <h1 className="text-4xl font-black text-neutral-dark uppercase tracking-tighter italic mb-10">Ochrana osobních údajů</h1>
          
          <div className="prose prose-neutral max-w-none space-y-8 text-neutral-dark/80 font-medium leading-relaxed">
            <p>
              Ochrana vašich osobních údajů je pro nás v IZODIAMANT naprostou prioritou. Jako specialisté na sanaci vlhkého zdiva a podřezávání domů si zakládáme na důvěře, kterou do nás naši zákazníci vkládají. Tento dokument slouží k tomu, aby vám poskytl transparentní a srozumitelný přehled o tom, jaké osobní údaje zpracováváme, za jakým konkrétním účelem, na jakém právním základě a jaká jsou vaše práva v souvislosti s nařízením GDPR (Obecné nařízení o ochraně osobních údajů).
            </p>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">1. Totožnost a kontaktní údaje správce</h2>
              <p>
                Správcem osobních údajů podle čl. 4 bod 7 nařízení Evropského parlamentu a Rady (EU) 2016/679 (GDPR) je fyzická osoba podnikající: <strong>Václav Ropek, IČO: 74650726</strong>, se sídlem na adrese Mokrá Lhota 26, 539 44 Nové Hrady (dále jen: „správce“).
              </p>
              <p>
                Jsme plně k dispozici pro jakékoliv dotazy nebo požadavky týkající se ochrany soukromí. Můžete nás kontaktovat přímo na e-mailové adrese: info@izodiamant.cz nebo telefonicky na čísle +420 737 017 012. Vaše požadavky budeme řešit bez zbytečného odkladu v zákonných lhůtách.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">2. Rozsah a účel zpracování údajů</h2>
              <p>Zpracováváme pouze ty osobní údaje, které jsou nezbytně nutné pro profesionální poskytování našich služeb sanace a izolace staveb:</p>
              <ul className="list-disc pl-6 space-y-4">
                <li>
                  Kontaktní formulář: Při odeslání poptávky zpracováváme vaše jméno, příjmení, e-mailovou adresu, telefonní číslo a doplňující technické parametry stavby (např. tloušťka zdiva, materiál, lokalita). Tyto údaje jsou klíčové pro přípravu přesné a nezávazné cenové nabídky na podřezání zdiva nebo chemickou injektáž. Právním základem je provedení opatření před uzavřením smlouvy na vaši žádost (čl. 6 odst. 1 písm. b) GDPR). Odeslaná poptávka se předává e-mailem a ukládá se v naší evidenci poptávek. K poptávce uložíme také, odkud jste na web přišli: označení kampaně z odkazu (UTM), identifikátor kliknutí z reklamy Google Ads a vstupní stránku. Slouží nám k vyhodnocení, které kampaně přinášejí poptávky; právním základem je náš oprávněný zájem (čl. 6 odst. 1 písm. f) GDPR). Mezi stránkami webu si tyto údaje v prohlížeči pamatujeme jen s vaším souhlasem z cookie lišty.
                </li>
                <li>
                  Realizace zakázky: V případě uzavření dohody o provedení práce zpracováváme také fakturační údaje (adresa bydliště, IČO) a adresu místa realizace sanace. Tyto údaje uchováváme pro účely řádného plnění smluvních závazků a následné fakturace dle platných zákonů ČR. Právním základem je plnění smlouvy (čl. 6 odst. 1 písm. b) GDPR) a plnění zákonných povinností, zejména účetních a daňových (čl. 6 odst. 1 písm. c) GDPR).
                </li>
                <li>
                  Příležitostná zdvořilostní sdělení: Zákazníkům, tedy lidem, kterým jsme na jejich poptávku poslali nabídku nebo se kterými jsme řešili realizaci, můžeme nejvýše několikrát ročně poslat e-mailem poděkování za spolupráci nebo sváteční přání (např. vánoční přání a PF). Používáme k tomu jen jméno, oslovení a e-mailovou adresu, které od vás už máme. Právním základem je náš oprávněný zájem udržovat vztah se zákazníky (čl. 6 odst. 1 písm. f) GDPR) a § 7 odst. 3 zákona č. 480/2004 Sb. Každý takový e-mail obsahuje odkaz, kterým jeho zasílání jedním kliknutím odmítnete. Odmítnutí si poznamenáme a další přání vám neposíleme; pokud nám později pošlete novou poptávku, bereme ji jako obnovení kontaktu.
                </li>
                <li>
                  Analýza návštěvnosti: Na našem webu využíváme nástroje pro analýzu chování uživatelů (např. Google Analytics). Měření se spustí až poté, co v cookie liště udělíte souhlas; bez souhlasu se Google Analytics vůbec nenačte a do Googlu se neodesílají žádné údaje. Statistiky pomáhají nám lépe pochopit, o které technologie sanace je největší zájem, abychom mohli obsah webu neustále vylepšovat. Se stejným souhlasem měříme také účinnost reklamních kampaní (Google Ads); Google k tomu může použít reklamní cookies a identifikátory. Právním základem je váš dobrovolný souhlas (čl. 6 odst. 1 písm. a) GDPR), který můžete kdykoliv odvolat.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">3. Doba uchovávání osobních údajů</h2>
              <p>
                Vaše soukromí respektujeme a údaje neuchováváme déle, než je nezbytně nutné:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Údaje z poptávkových formulářů uchováváme po dobu vyřizování nabídky, nejdéle však 2 roky, pokud nedojde k následné realizaci zakázky.</li>
                <li>Pro zasílání přání používáme kontakty ze stejné evidence a ve stejných lhůtách. Pokud zasílání odmítnete, uchováme si jen vaši e-mailovou adresu s poznámkou o odmítnutí, abychom vám přání znovu omylem neposlali.</li>
                <li>V případě realizované sanace uchováváme údaje po dobu 10 let z důvodu zákonných povinností (účetnictví, daně).</li>
                <li>Vzhledem k tomu, že na naše hydroizolační práce poskytujeme záruku, uchováváme nezbytné technické detaily realizace po dobu jejího trvání, abychom mohli v budoucnu řádně dostát svým závazkům.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">4. Zabezpečení a příjemci údajů</h2>
              <p>
                Vaše data jsou u nás v maximálním bezpečí. Neprodáváme je, nepronajímáme ani nepředáváme žádným třetím stranám pro účely marketingu. Přístup k údajům mají pouze prověřené subjekty, které nám pomáhají s provozem:
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>Poskytovatelé technického řešení webu a cloudového hostingu (Cloudflare, GitHub). Cloudflare zajišťuje také ochranu formuláře před roboty (Turnstile) a zabezpečení webu proti zneužití.</li>
                <li>Poskytovatel odesílání e-mailů z kontaktního formuláře (Resend) a poskytovatel e-mailové schránky, kam poptávky doručujeme.</li>
                <li>Poskytovatelé nástrojů pro zpracování poptávek: AI asistent pro třídění došlé pošty a přípravu cenových nabídek (OpenCode Zen, Cloudflare Workers AI) a nástroj pro kontrolu a ladění kvality jeho výstupů (Langfuse, data uložená v EU; e-mailové adresy a telefonní čísla se před předáním skrývají). AI asistenta používáme jen interně v administraci, na veřejném webu s ním nekomunikujete. Nabídku vždy kontroluje a schvaluje člověk.</li>
                <li>Poskytovatelé analytických a měřicích služeb (Google LLC), a to jen pokud udělíte souhlas s analytickými cookies.</li>
                <li>Externí účetní kancelář (pouze v případě smluvního vztahu).</li>
              </ul>
              <p className="mt-4">
                Někteří z uvedených poskytovatelů (Cloudflare, GitHub, Resend, Google) sídlí ve Spojených státech amerických nebo tam údaje zpracovávají. Předání údajů do USA probíhá na základě rozhodnutí Evropské komise o odpovídající úrovni ochrany (EU-US Data Privacy Framework), případně na základě standardních smluvních doložek Evropské komise (čl. 45 a 46 GDPR). Kopii záruk vám na požádání poskytneme.
              </p>
              <p className="mt-4">
                Web izodiamant.cz je plně šifrován pomocí bezpečnostního certifikátu SSL (HTTPS), což zajišťuje, že veškerá data přenášená mezi vaším prohlížečem a naším serverem jsou chráněna proti odposlechu.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">5. Vaše práva dle nařízení GDPR</h2>
              <p>Jako subjekt údajů máte v souvislosti s ochranou osobních údajů široká práva:</p>
              <ul className="list-disc pl-6 space-y-4">
                <li>Právo na přístup: Máte právo vědět, jaké konkrétní údaje o vás zpracováváme a proč.</li>
                <li>Právo na opravu: Pokud zjistíte, že jsou vaše údaje neaktuální nebo nesprávné, na vaši žádost je okamžitě opravíme.</li>
                <li>Právo na výmaz: Pokud již neexistuje zákonný důvod pro zpracování, na vaši žádost údaje vymažeme.</li>
                <li>Právo na omezení zpracování: V určitých situacích můžete požádat o pozastavení nakládání s vašimi daty.</li>
                <li>Právo na přenositelnost: Můžete od nás získat své údaje ve strukturovaném, běžně používaném formátu.</li>
                <li>Právo vznést námitku: Máte právo kdykoliv namítat proti zpracování založeném na oprávněném zájmu.</li>
                <li><strong>Právo odmítnout přání a obchodní sdělení:</strong> Proti zasílání přání a jiných obchodních sdělení můžete kdykoli vznést námitku (čl. 21 odst. 2 GDPR), a to bezplatně odkazem v patičce každého takového e-mailu nebo odpovědí na info@izodiamant.cz. Poté vám je už nebudeme posílat.</li>
                <li>Právo odvolat souhlas: Souhlas s analytickými cookies můžete kdykoliv odvolat tlačítkem „Nastavení cookies“ v patičce webu volbou „Odmítnout“. Měření se zastaví a měřicí cookies smažeme. Vaši volbu si prohlížeč pamatuje 6 měsíců. Odvolání nemá vliv na zákonnost zpracování před jeho odvoláním.</li>
                <li>Právo podat stížnost: Máte právo podat stížnost u dozorového úřadu, kterým je Úřad pro ochranu osobních údajů, Pplk. Sochora 27, 170 00 Praha 7, <a href="https://www.uoou.gov.cz" className="underline" rel="noopener noreferrer">www.uoou.gov.cz</a>.</li>
                <li>Poskytnutí údajů ve formuláři je dobrovolné, bez jména a kontaktu však nemůžeme poptávku vyřídit.</li>
                <li>Nedochází k automatizovanému rozhodování ani k profilování ve smyslu čl. 22 GDPR.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">6. Mimosoudní řešení spotřebitelských sporů</h2>
              <p>
                Pokud se nám nepodaří spor se spotřebitelem vyřešit přímo, může spotřebitel podat návrh na mimosoudní řešení sporu. Věcně příslušným subjektem je Česká obchodní inspekce, Štěpánská 567/15, 120 00 Praha 2, internetová adresa: <a href="https://www.coi.gov.cz" className="underline" rel="noopener noreferrer">www.coi.gov.cz</a>. Řešení sporu je bezplatné.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-black uppercase tracking-tight text-neutral-dark mb-4">7. Závěrečná ustanovení</h2>
              <p>
                Odesláním poptávkového formuláře potvrzujete, že jste se seznámili s těmito podmínkami ochrany osobních údajů a že je v celém rozsahu přijímáte. Tyto zásady jsou pravidelně revidovány tak, aby odpovídaly aktuální legislativě a technickému vývoji našeho webu.
              </p>
            </section>

            <div className="pt-10 border-t border-neutral-light text-sm italic text-neutral-dark/50">
              Tyto zásady ochrany osobních údajů jsou platné a účinné od 23. prosince 2026. Vyhrazujeme si právo na jejich úpravu v případě změny právních předpisů nebo změn v procesech firmy IZODIAMANT.
            </div>
          </div>
        </div>
      </section>
      <Footer />
    </main>
  );
}
