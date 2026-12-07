# Služební stránky bez kliků – analýza a změny

Zdroj dat: Search Console API, `sc-domain:izodiamant.cz`, 2026-09-08 – 2026-12-05 (89 dní), 10 395 zobrazení, 235 prokliků. Čísla v tabulkách jsou `zobrazení / prokliky / průměrná pozice`.

## Zjištění

- `/sluzby/diamantove-lano`, `/sluzby/retezova-pila` a `/sluzby/chemicka-injektaz` jsou indexované (URL Inspection, crawl 28. 11. – 3. 12.), ale mezi 54 stránkami, které za 90 dní měly aspoň jedno zobrazení, **nejsou ani jednou**. Dotazy, které k nim tematicky patří, tedy Google obsluhuje jinými stránkami.
- `/sluzby` přesměrovává na `/`, takže služby nemají vlastní rozcestník.
- Export obsahuje dotazy a stránky zvlášť, **ne dvojice dotaz × stránka**. Sloupec „Kdo dotaz dnes obsluhuje“ je proto odvozený: služební stránka to není (nemá žádné zobrazení) a kandidáty určuje téma a souhrnná data stránek. Ověřit to jde jen exportem s dimenzemi `query` + `page` (viz doporučení).

Souhrnná data kandidátských stránek:

| Stránka | Zobr. | Prokl. | Poz. |
|---|---|---|---|
| `/` | 3 727 | 141 | 9,5 |
| `/clanky/kolik-stoji-podrezani-zdiva` | 2 999 | 34 | 8,0 |
| `/clanky/jak-probiha-podrezani-domu` | 713 | 6 | 18,3 |
| `/clanky/podrezani-kamenneho-zdiva` | 558 | 18 | 3,5 |
| `/clanky/podrezani-nebo-injektaz` | 513 | 2 | 30,4 |
| `/clanky/cena-sanace-vlhkeho-zdiva` | 291 | 1 | 25,4 |
| `/clanky/podrezani-betonu` | 205 | 1 | 17,7 |
| `/clanky/lano-vs-retezova-pila` | 59 | 0 | 14,7 |

## 1. Podřezání diamantovým lanem (`/sluzby/diamantove-lano`)

Cílová skupina dotazů:

| Dotaz | Zobr. / prokl. / poz. | Kdo ho dnes obsluhuje (odvozeno) |
|---|---|---|
| podřezání kamenného zdiva | 334 / 3 / 14,9 | `/clanky/podrezani-kamenneho-zdiva` |
| izolace vlhkého zdiva diamantovým lanem | 178 / 0 / 33,2 | pravděpodobně homepage nebo články (export nemá dimenzi dotaz × stránka) |
| podřezání betonu | 147 / 0 / 6,4 | `/clanky/podrezani-betonu` |
| podřezání smíšeného zdiva | 84 / 0 / 7,9 | `/clanky/podrezani-kamenneho-zdiva` |
| podřezání zdiva diamantovým lanem | 61 / 0 / 8,7 | homepage nebo články |
| podřezání diamantovým lanem | 24 / 0 / 7,8 | homepage nebo články |
| sanace kamenného zdiva | 9 / 0 / 15,0 | `/clanky/podrezani-kamenneho-zdiva` |
| diamantové lano | 8 / 0 / 8,2 | homepage |

Hlavní dotaz služby: **podřezání (izolace) zdiva diamantovým lanem**. Materiálové dotazy (kámen, beton) drží články a mají je dál držet. Služba z nich má dostávat odkazy.

| | Před | Po |
|---|---|---|
| Title | `Podřezání diamantovým lanem od 4 500 Kč/m² \| IZODIAMANT` | `Podřezání zdiva diamantovým lanem: kámen, beton \| IZODIAMANT` (60 znaků) |
| H1 | `Podřezávání diamantovým lanem` | `Podřezání zdiva diamantovým lanem` |
| Description | `Podřezání kamene, betonu i smíšeného zdiva od 4 500 Kč/m² řezné plochy. Výpočet: délka × tloušťka zdi. Spočítejte si orientační cenu.` | `Podřezání a izolace vlhkého zdiva diamantovým lanem – kámen, beton i smíšené zdivo bez limitu tloušťky. Od 4 500 Kč/m² řezné plochy (délka × tloušťka zdi).` (155) |

Cena se pořád bere z `calculator.json` přes `minPriceLabel()`. Z titulku vypadla, protože s celou frází „podřezání zdiva diamantovým lanem“ by titulek přesáhl 60 znaků. V popisu cena zůstává.

## 2. Podřezání řetězovou pilou (`/sluzby/retezova-pila`)

| Dotaz | Zobr. / prokl. / poz. | Kdo ho dnes obsluhuje (odvozeno) |
|---|---|---|
| pila na podřezání zdiva | 36 / 0 / 11,4 | homepage nebo `/clanky/lano-vs-retezova-pila` |
| podřezání zdiva řetězovou pilou | 33 / 0 / 8,8 | homepage nebo `/clanky/lano-vs-retezova-pila` |
| pila na podrezani domu | 13 / 0 / 10,8 | homepage nebo `/clanky/jak-probiha-podrezani-domu` |

Obecné dotazy bez metody, které připadají v úvahu pro pilu i lano: „podřezání zdiva“ 283 / 1 / 22,4, „podřezání vlhkého zdiva“ 138 / 1 / 20,3, „izolace vlhkého zdiva podřezáním“ 125 / 0 / 26,9, „podřezávání zdiva“ 62 / 0 / 10,5. Ty dnes obsluhuje homepage a `/clanky/jak-probiha-podrezani-domu` a služební stránka je sama nezíská. Cílem jsou dotazy s metodou v názvu.

| | Před | Po |
|---|---|---|
| Title | `Podřezání zdiva pilou od 2 500 Kč/m² \| IZODIAMANT` | `Podřezání zdiva řetězovou pilou od 2 500 Kč/m² \| IZODIAMANT` (59) |
| H1 | `Podřezávání řetězovou pilou` | `Podřezání zdiva řetězovou pilou` |
| Description | `Podřezání cihelného zdiva pilou od 2 500 Kč/m² řezné plochy. Výpočet: délka × tloušťka zdi. Spočítejte si orientační cenu.` | `Podřezání cihelného zdiva řetězovou pilou a vložení hydroizolační fólie proti vzlínající vlhkosti. Od 2 500 Kč/m² řezné plochy (délka × tloušťka zdi).` (150) |

## 3. Chemická injektáž (`/sluzby/chemicka-injektaz`)

| Dotaz | Zobr. / prokl. / poz. | Kdo ho dnes obsluhuje (odvozeno) |
|---|---|---|
| injektáž zdiva cena | 94 / 0 / 31,0 | `/clanky/podrezani-nebo-injektaz` (poz. 30,4) nebo cenové články |
| chemická injektáž zdiva | 19 / 0 / 4,1 | homepage nebo `/clanky/podrezani-nebo-injektaz` |
| chemická injektáž zdiva cena | 19 / 0 / 9,1 | `/clanky/kolik-stoji-podrezani-zdiva` nebo `/clanky/cena-sanace-vlhkeho-zdiva` |
| injektáž zdiva cena za m2 | 9 / 0 / 8,0 | cenové články |
| chemická injektáž cena | 5 / 0 / 4,0 | cenové články |
| injektáž zdiva | 5 / 0 / 5,6 | homepage nebo `/clanky/podrezani-nebo-injektaz` |
| injektáž domu cena | 5 / 0 / 9,4 | cenové články |
| injektáž zdiva ceník | 4 / 0 / 11,2 | cenové články |

Hlavní dotaz: **chemická injektáž zdiva + cena**. Všech 19 dotazů s „injektáž“ dohromady: 183 zobrazení, 0 prokliků.

| | Před | Po |
|---|---|---|
| Title | `Chemická injektáž zdiva: cena a postup \| IZODIAMANT` | `Chemická injektáž zdiva: cena od 2 500 Kč/m² \| IZODIAMANT` (57) |
| H1 | `Chemická injektáž zdiva` | beze změny |
| Description | `Chemická injektáž zdiva proti vzlínající vlhkosti od 2 500 Kč/m² řezné plochy. Nejsme plátci DPH. Šetrná metoda tam, kde nelze řezat.` | `Chemická injektáž zdiva proti vzlínající vlhkosti – cena od 2 500 Kč/m² řezné plochy. Nejsme plátci DPH. Šetrná metoda tam, kde zdivo nelze podřezat.` (149) |

## Vnitřní odkazy na služby

Před změnou odkazovaly články na služby hlavně dlaždicemi „Naše metody“ na konci článku (kotvy „Diamantové lano“, „Řetězová pila“, „Chemická injektáž“). Odkazy z textu měl jen `podrezani-nebo-injektaz`, a to na lano (kotva „mechanické podřezání“, 2×) a injektáž (3×), na pilu ne.

| Stránka | Před (kromě dlaždic) | Po (přidané odkazy v textu, kotva) |
|---|---|---|
| `/clanky/podrezani-kamenneho-zdiva` | žádný | lano: „podřezání kamenného zdiva diamantovým lanem“ (úvod) |
| `/clanky/podrezani-betonu` | žádný | lano: „diamantové lano“ (úvod) |
| `/clanky/podrezani-nebo-injektaz` | lano 2×, injektáž 3× | + injektáž: „Chemická injektáž zdiva“, pila: „podřezání zdiva řetězovou pilou“, lano: „podřezání diamantovým lanem“ (odstavec o cenách) |
| `/clanky/kolik-stoji-podrezani-zdiva` | žádný (ceník byl jen text) | názvy v ceníku jsou odkazy: „Podřezání řetězovou pilou“, „Chemická injektáž zdiva“, „Podřezání diamantovým lanem“ |
| `/clanky/jak-probiha-podrezani-domu` | žádný | injektáž: „chemická injektáž zdiva“ (krok 1); pila: „podřezání řetězovou pilou“, lano: „podřezání diamantovým lanem“ (krok 3) |
| `/clanky/cena-sanace-vlhkeho-zdiva` | žádný | „Řetězovou pilou“, „diamantovým lanem“, „chemická injektáž zdiva“ (odstavec se sazbami) |
| Homepage, sekce technologií (`Technology.tsx`) | „Více o diamantovém lanu“, „Více o řetězové pile“, „Více o chemické injektáži“ | „Podřezání zdiva diamantovým lanem“, „Podřezání zdiva řetězovou pilou“, „Chemická injektáž zdiva“ |

Titulky, H1 a popisy článků se nezměnily. Patička a kalkulačka už na služby odkazují a zůstaly beze změny.

Testy v `tests/seo.spec.ts` hlídají, že H1 každé služby obsahuje název metody a že každý z šesti článků odkazuje na svou službu aspoň dvakrát (dlaždice + text) a nikdy obecnou kotvou.

`public/llms.txt` neuvádí titulky ani popisy služebních stránek, jen názvy služeb a ceny, a ty se nezměnily. Synchronizace proto není potřeba.

## Doporučení mimo rozsah (bez změn v kódu)

1. **Export dotaz × stránka.** Stáhnout ze Search Console dotazy s dimenzemi `query` + `page` pro skupiny výše. Až potom je jisté, kterou stránkou Google dotazy obsluhuje. Za 4–6 týdnů po nasazení porovnat, jestli se služební stránky objeví mezi stránkami se zobrazeními.
2. **Po nasazení požádat o indexaci** tří služebních stránek v Search Console (URL Inspection → Request indexing), aby Google rychleji přečetl nové titulky.
3. **`/clanky/podrezani-kamenneho-zdiva`** (titulek „Podřezání kamenného zdiva“) přímo soupeří s lanem o dotaz „podřezání kamenného zdiva“. Článek ale drží pozici 3,5 a 18 prokliků, proto ho neměnit. Služba má být cílem prokliku z článku, ne jeho náhradou.
4. **`/clanky/podrezani-nebo-injektaz`** má 513 zobrazení na pozici 30,4. Pravděpodobně se ukazuje na „injektáž zdiva cena“ (poz. 31), kde by měla být služba. Pokud export dotaz × stránka potvrdí, že článek tento dotaz bere službě, zvážit zúžení jeho popisu na srovnání metod (bez slova „cena“). Titulek článku neměnit.
5. **`/sluzby` přesměrovává na `/`.** Vlastní rozcestník služeb by dal dotazům typu „podřezání zdiva“ (283 zobr., poz. 22,4) stránku, která mezi metodami rozhoduje. Je to ale nová stránka, mimo rozsah tohoto úkolu.
6. **www i bez www v indexu:** `https://www.izodiamant.cz/` má 1 zobrazení. Ověřit 301 na verzi bez www a canonical.
7. **Překlep v URL:** v datech je i `/clanky/jak-vysusit-vhlky-sklep` (1 zobrazení). Ověřit, jestli vrací 301 na `/clanky/jak-vysusit-vlhky-sklep`.
8. **Firmy.cz a profil Google:** pokud nabídky v profilech odkazují na homepage, nasměrovat je přímo na příslušnou službu.
