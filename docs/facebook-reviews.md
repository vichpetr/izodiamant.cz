# Facebook doporučení ve workeru recenzí

Worker čte doporučení stránky `100094338553106` přes Graph API v24.0.
`FACEBOOK_PAGE_ID` je ve `worker/wrangler.toml`. Bez secretu
`FACEBOOK_PAGE_TOKEN` se Facebook přeskočí bez síťového požadavku.

## Získání dlouhodobého Page access tokenu

1. V [Meta for Developers](https://developers.facebook.com/apps/) vytvořte
   aplikaci pro správu firemní stránky a přidejte příslušný případ použití
   a Facebook Login. Účet, kterým udělujete přístup, musí mít ke stránce
   oprávnění umožňující číst její obsah.
2. Pro svou aplikaci získejte User access token přes Facebook Login nebo
   Graph API Explorer. Vyžádejte `pages_read_user_content` pro čtení doporučení,
   `pages_show_list` pro výpis spravovaných stránek a případná další oprávnění
   požadovaná Metou pro daný případ použití (např. `pages_read_engagement`).
   Při souhlasu vyberte stránku IZODIAMANT.
3. Krátkodobý User access token vyměňte na serveru přes
   `GET /v24.0/oauth/access_token` s `grant_type=fb_exchange_token`, ID aplikace,
   App secretem a původním tokenem za dlouhodobý User access token.
   App secret ani tokeny nepatří do repozitáře, shellové historie nebo logů.
4. S dlouhodobým User access tokenem zavolejte
   `GET /v24.0/me/accounts?fields=id,name,access_token`. Vyberte Page access token
   u ID `100094338553106`; do workeru patří tento **Page token**, nikoli User token.
   V Meta Access Token Debuggeru zkontrolujte aplikaci, stránku, oprávnění
   a platnost. Page token odvozený z dlouhodobého User tokenu může mít dlouhou
   platnost, ale odebrání přístupu či změny účtu jej mohou zneplatnit.
5. Testování v development režimu omezte na účty s rolí v aplikaci a jejich
   povolené stránky. Pro přístup mimo role může Meta vyžadovat Live režim,
   Advanced Access, App Review pro `pages_read_user_content` a ověření firmy.
   Řiďte se požadavky zobrazenými v dashboardu konkrétní aplikace.

## Uložení secretu

V adresáři workeru spusťte a token vložte až do interaktivní výzvy:

```sh
cd worker
npx wrangler secret put FACEBOOK_PAGE_TOKEN
```

Secret zůstává uložený v Cloudflare i po dalších nasazeních. Token nezapisujte
do `[vars]`, zdrojového kódu ani dokumentace. Při zneplatnění jej nahraďte
stejným příkazem.

## Výstup API a chybové stavy

- `reviews[]` obsahuje `source: "facebook"`, `rating: null` a
  `recommendation: "positive" | "negative"`. Datum je `YYYY-MM-DD` v UTC,
  chybějící autor je „Uživatel Facebooku“. Starší hvězdičkové záznamy bez
  `recommendation_type` a záznamy bez platného data se přeskočí.
- `sources.facebook` vrací `{ positive, negative, error }`. Worker projde
  stránkování doporučení; celý Facebook požadavek má časový limit 10 sekund.
- Doporučení nemění společné `rating` ani `count`, které patří jen Firmy.cz
  a Google. Web Facebook položky zatím nezobrazuje a nevytváří z nich JSON-LD.
- Bez konfigurace je výsledek `{ positive: 0, negative: 0, error: null }`.
  Chyba vrací prázdná doporučení a bezpečnou zprávu v `sources.facebook.error`;
  ostatní zdroje pokračují. Zpráva obsahuje pouze HTTP stav a číselný kód API,
  nikoli text chyby od Mety ani token. Kód `190` obvykle znamená problém
  s tokenem, chyby oprávnění ověřte v dashboardu aplikace a debuggeru tokenu.
