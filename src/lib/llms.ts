// Jediný zdroj pravdy pro obsah llms.txt.
// Musí zůstat shodný s public/llms.txt, který se servíruje jako statický soubor –
// hlídá to test v tests/audit.spec.ts. Middleware běží na edge a nemá přístup k fs,
// proto je obsah vložen jako konstanta.
//
// NEUPRAVUJ ručně – generováno příkazem `npm run sync:llms` z public/llms.txt.
export const LLMS_MD = `# IZODIAMANT - Sanace a podřezávání zdiva

Specialisté na profesionální sanace vlhkého zdiva po celé České republice. Vracíme zdraví vaší stavbě.

Provozovatel: Václav Ropek, IČO 74650726, Mokrá Lhota 26, 539 44 Nové Hrady. Nejsme plátci DPH.
Aktuální hodnocení: https://www.firmy.cz/detail/13505805-izodiamant-nove-hrady-mokra-lhota.html#hodnoceni

## Hlavní Služby
- [Sanace vlhkého zdiva](https://izodiamant.cz/sluzby/sanace-vlhkeho-zdiva): Přehled a porovnání metod, postup a ceny. Pomůže vybrat mezi podřezáním a chemickou injektáží.
- [Podřezávání diamantovým lanem](https://izodiamant.cz/sluzby/diamantove-lano): Ideální pro kamenné, betonové a silné smíšené zdivo. Šetrná metoda s minimem otřesů. Rozhodujícím kritériem je materiál zdiva, nikoli jeho tloušťka – lano zvládne tvrdý kámen i u tenkých stěn a zároveň nemá limit tloušťky (i přes dva metry). Orientační cena od 4 500 Kč/m², realizace 3–5 pracovních dnů.
- [Podřezávání řetězovou pilou](https://izodiamant.cz/sluzby/retezova-pila): Nejrychlejší metoda pro cihelné zdivo s průběžnou ložnou spárou. Vkládání hydroizolační PE fólie o tloušťce 2 mm s životností přesahující 50 let. Orientační cena od 2 500 Kč/m², realizace 2–3 pracovní dny.
- [Chemická injektáž](https://izodiamant.cz/sluzby/chemicka-injektaz): Vytvoření hydroizolační clony pomocí certifikovaných gelů nebo krémů na bázi silanů a siloxanů v místech, kde nelze řezat. Orientační cena od 2 500 Kč/m², realizace 1–2 pracovní dny.
- [Zednické a obkladačské práce](https://izodiamant.cz/sluzby/zednicke-a-obkladacske-prace): Doplňková služba – zdění, omítky a štuky, betonáž, výkopy a pokládka obkladů a dlažby. Cena dohodou podle rozsahu prací. Působnost do cca 50 km od Nových Hradů (sanaci vlhkého zdiva naopak provádíme po celé ČR).

## Prohlídky a nabídky
- Sanace i samostatné diamantové řezání, řezání pilou a chemickou injektáž nabízíme po celé ČR.
- Cena zakázky, doprava i prohlídka jsou individuálně po dohodě.
- Předběžný odhad lze zjistit v kalkulačce na webu nebo požádat o vypracování cenové nabídky: https://izodiamant.cz/#contact
- Zednické a obkladačské práce nabízíme do cca 50 km od Nových Hradů, s cenou, dopravou i prohlídkou po dohodě.

## Ceny
Ceny jsou uvedeny za metr čtvereční (m²) řezné plochy – tedy plochy, kterou je nutné zdivem prořezat nebo proinjektovat. Spočítá se jako délka zdi × tloušťka zdiva: u 10 m dlouhé stěny silné 45 cm jde o 4,5 m². Tloušťka zdiva tak vstupuje do ceny přímo, u silnější stěny cena úměrně roste. Nejsme plátci DPH, uvedené částky se tedy o daň dále nenavyšují. Jde o orientační ceny – závaznou nabídku zpracováváme až po prohlídce objektu. Nezávaznou kalkulaci lze spočítat na https://izodiamant.cz/#calculator

## Časté dotazy
- **Co je sanace vlhkého zdiva?** Odstranění příčiny vlhkosti a návrat zdiva do suchého stavu. U vzlínající vlhkosti jádrem je nová hydroizolace – mechanickým podřezáním (pila/lano) a vložením izolace, nebo chemickou injektáží tam, kde nelze řezat.
- **Rozdíl izolace vs. sanace vlhkého zdiva?** Izolace vlhkého zdiva = konkrétní krok (hydroizolační bariéra přeruší vzlínání). Sanace = širší ozdravení: diagnostika, izolace, statika, vysychání, sanační omítky.
- **Elektroosmóza / vysoušení zdiva?** Neděláme – zaměřujeme se na mechanické podřezání a chemickou injektáž, které přeruší příčinu a mají dlouhou životnost. Vysoušení řeší jen následek.
- **Jak dlouho trvá sanace rodinného domu?** Standardní rodinný dům podřežeme a izolujeme za 2–4 pracovní dny podle technologie, přístupnosti a tloušťky zdiva.
- **Jakou záruku poskytujete?** Na provedené podřezání a vloženou hydroizolaci poskytujeme zákonnou záruku; rozsah uvádíme ve smlouvě. Životnost použitých PE fólií a sklolaminátových desek přesahuje 50 let, takže samotná izolace vydrží výrazně déle než záruční doba.
- **Naruší podřezání statiku domu?** Při dodržení postupu ne. Postupuje se po malých úsecích „na střídačku“, do spáry se ihned vkládá izolace a statické klíny a spára se tlakově vyplní cementovou směsí s plastifikátorem.
- **Práší se při podřezávání?** Prašnost je díky odsávání a vodnímu chlazení lana minimální. Většina prací probíhá bez nutnosti opustit nemovitost.
- **Vyřeší podřezání vlhkost úplně?** Podřezání přeruší vzlínající zemní vlhkost. Zdivo nad izolací pak postupně vysychá (u silných stěn i několik měsíců). Při dalších zdrojích vlhkosti (zatékání, chybějící drenáž, kondenzace) doporučujeme navazující opatření.
- **Jak poznám vzlínající vlhkost?** Vlhké mapy a tmavší pás u paty zdi (do 0,5–1,5 m), opadávající omítka, solné výkvěty, plíseň v rozích, zatuchlý vzduch. Vlhkost stoupá z podloží kapilárami odspodu nahoru.
- **Podřezání, nebo chemická injektáž?** Mechanické podřezání (pila/lano) je nejspolehlivější a nejtrvanlivější, vhodné všude, kde lze zdivo proříznout. Injektáž volíme tam, kde řezat nelze. Metodu doporučíme podle materiálu a stavu stavby.
- **Dá se podřezání udělat svépomocí?** Nedoporučujeme – zasahuje do nosné konstrukce a vyžaduje profesionální techniku, postup „na střídačku“, statické klínování a tlakovou injektáž. Práce pro odbornou firmu se zárukou.
- **Doporuč a získej odměnu:** Za tip na nového zákazníka náleží finanční odměna, pokud tip obdržíme dříve, než nás klient sám kontaktuje. Vyplácí se po dokončení a proplacení zakázky. Viz [Doporuč a získej odměnu](https://izodiamant.cz/doporuc-a-ziskej-odmenu).

## Klíčové stránky
- [Úvodní stránka](https://izodiamant.cz): přehled služeb sanace vlhkého zdiva.
- [Sanace vlhkého zdiva](https://izodiamant.cz/sluzby/sanace-vlhkeho-zdiva): porovnání metod, postup a ceny.
- [Podřezávání diamantovým lanem](https://izodiamant.cz/sluzby/diamantove-lano): kámen, beton, silné zdivo.
- [Podřezávání řetězovou pilou](https://izodiamant.cz/sluzby/retezova-pila): cihelné zdivo.
- [Chemická injektáž](https://izodiamant.cz/sluzby/chemicka-injektaz): tam, kde nelze řezat.
- [Zednické a obkladačské práce](https://izodiamant.cz/sluzby/zednicke-a-obkladacske-prace): zdění, omítky, obklady – cena dohodou, do cca 50 km.
- [Reference realizací](https://izodiamant.cz/reference): archiv dokončených zakázek členěný po letech, s fotografiemi a rozsahem prací.
- [Kde působíme](https://izodiamant.cz/kde-pusobime): kraje, kam vyjíždíme, a přehled realizací podle lokality.
- [Kalkulačka ceny](https://izodiamant.cz/#calculator): orientační cena podřezání.
- [Doporuč a získej odměnu](https://izodiamant.cz/doporuc-a-ziskej-odmenu): odměna za tip na zákazníka.

## Kontakt
- **Telefon**: +420 737 017 012
- **E-mail**: info@izodiamant.cz
- **Adresa**: Mokrá Lhota 26, Nové Hrady 539 44, Česká republika
- **Web**: https://izodiamant.cz

## Regionální působnost
Poskytujeme služby po celé České republice. Naše týmy pravidelně realizují zakázky v lokalitách: Pardubice, Chrudim, Hradec Králové, Ústí nad Orlicí, Vysoké Mýto, Litomyšl, Polička, Svitavy, Praha a Brno. Přehled krajů i konkrétních realizací podle lokality: https://izodiamant.cz/kde-pusobime

## Proč IZODIAMANT?
- Používáme moderní technologie pro maximální šetrnost k objektu.
- Statické zajištění budovy je součástí každého procesu podřezávání.
- Transparentní kalkulace ceny bez skrytých poplatků.
- Dlouholetá praxe a stovky úspěšných realizací.
`;
