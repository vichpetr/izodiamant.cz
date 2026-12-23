-- Schéma pro skrytou admin sekci /sprava (Cloudflare D1).
-- Aplikace: `wrangler d1 execute <DB> --file=db/schema.sql` (prod i lokálně, viz deployment.MD).

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  project TEXT,               -- popis zakázky / poznámka
  job_size TEXT,              -- velikost / hodnota zakázky (Kč nebo bm)
  source TEXT NOT NULL DEFAULT 'manual',  -- 'manual' | 'kontakt' | 'kalkulacka'
  realized_at TEXT,           -- datum realizace (volitelné, ISO)
  created_at TEXT NOT NULL,   -- ISO čas vzniku záznamu
  created_by TEXT,            -- e-mail admina, nebo 'system' u automatických poptávek
  -- Model zakázky (crm/model-zakazky). U existující DB je přidává db/migrations/2026-12-06-crm-model.sql.
  last_contact_at TEXT,       -- poslední další poptávka téhož člověka (insertLead ho nezakládá znovu)
  organization_id INTEGER REFERENCES organizations(id) ON DELETE SET NULL,
  email_norm TEXT,            -- lower(trim(email)); doplní backfill (crm/backfill-zakazek)
  phone_norm TEXT,            -- posledních 9 číslic telefonu (src/lib/quotes/contact.ts phoneKey)
  merged_into_id INTEGER REFERENCES customers(id) ON DELETE SET NULL, -- sloučený duplikát → hlavní záznam
  salutation TEXT,            -- oslovení v 5. pádě („Dobrý den, pane Nováku,“); db/migrations/2026-12-07-osloveni.sql
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at DESC);

CREATE TABLE IF NOT EXISTS customer_distinct_pairs (
  a_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  b_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  created_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (a_id, b_id),
  CHECK (a_id < b_id)
);

CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id),
  kind TEXT,                 -- typ e-mailu; db/migrations/2026-12-09-email-log-kind.sql
  job_id INTEGER,            -- zakázka; db/migrations/2026-12-09-email-log-kind.sql
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,       -- 'sent' | 'error'
  resend_id TEXT,             -- Message-ID odeslané zprávy (název z dob Resendu)
  error TEXT,
  sent_by TEXT NOT NULL,      -- e-mail admina | 'system' | 'web'
  sent_at TEXT NOT NULL       -- ISO čas odeslání
);

CREATE INDEX IF NOT EXISTS idx_email_log_sent_at ON email_log(sent_at DESC);

-- ─── Model zakázky (crm/model-zakazky) ─────────────────────────────────────
-- Fáze „expand“: tabulky existují, kód do nich zatím nepíše (crm/zapis-zakazek),
-- historii přenese crm/backfill-zakazek. Návrh: https://claude.ai/artifact/QRWq8Q8sisskboopqGAwAg

-- Firma / SVJ / obec, ke které patří víc kontaktů. Soukromá osoba firmu nemá.
CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  ico TEXT,
  domain TEXT,                            -- e-mailová doména firmy (ne freemail), pro přiřazení kolegů
  kind TEXT NOT NULL DEFAULT 'firma',     -- firma | svj | obec | jine
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_organizations_domain ON organizations(domain);

-- Další e-maily a telefony téhož kontaktu (manžel, firemní adresa…).
CREATE TABLE IF NOT EXISTS contact_identities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                     -- email | phone
  value_norm TEXT NOT NULL,               -- normalizovaná hodnota (contact.ts)
  source TEXT,                            -- odkud: web, email, manual, merge
  created_at TEXT NOT NULL,
  UNIQUE (kind, value_norm)
);

CREATE INDEX IF NOT EXISTS idx_contact_identities_customer ON contact_identities(customer_id);

-- Zakázka: objekt + konverzace + nabídky + realizace + hodnocení. Kontakt jich může mít víc.
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  organization_id INTEGER REFERENCES organizations(id) ON DELETE SET NULL,
  title TEXT,
  site_address TEXT,
  city TEXT,
  region TEXT,
  stage TEXT NOT NULL DEFAULT 'poptavka', -- kódy, popisky a povolené přechody: src/lib/quotes/pipeline.ts
  value_czk INTEGER,
  realized_at TEXT,
  review_status TEXT,                     -- nevyzadano | vyzadano | kliknuto | napsano | odmitl | reklamace
  owner TEXT,
  lost_reason TEXT,
  next_step TEXT,
  next_step_at TEXT,
  handled_at TEXT,                        -- „Vyřízeno, odpověď není potřeba“; db/migrations/2026-12-23-crm-provazanost.sql
  maybe_job_id INTEGER,                   -- zakázka, ke které e-mail možná patří (nejistý případ); tamtéž
  source TEXT NOT NULL DEFAULT 'manual',  -- manual | kontakt | kalkulacka | zednictvi | email
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  gclid TEXT,
  landing_page TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_customer ON jobs(customer_id);
CREATE INDEX IF NOT EXISTS idx_jobs_stage ON jobs(stage, updated_at DESC);

CREATE TABLE IF NOT EXISTS review_links (
  token TEXT PRIMARY KEY,
  job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

-- Vlákno konverzace. job_id NULL = zpráva čeká ve frontě „K zařazení“.
CREATE TABLE IF NOT EXISTS threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  root_message_id TEXT,                   -- RFC 5322 Message-ID první zprávy
  subject_norm TEXT,                      -- předmět bez Re:/Odp:/Fwd:
  last_message_at TEXT,
  last_direction TEXT,                    -- in | out („čeká na naši odpověď“ = in)
  status TEXT NOT NULL DEFAULT 'open',    -- open | closed
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_threads_job ON threads(job_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_threads_root ON threads(root_message_id);

-- Jedna osa zpráv: nahradí quote_messages, email_log a obsah inbox_messages (crm/contract-stare-tabulky).
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER REFERENCES threads(id) ON DELETE SET NULL,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  customer_id INTEGER,                    -- jen zpráva bez zakázky; db/migrations/2026-12-23-crm-provazanost.sql
  direction TEXT NOT NULL,                -- in | out | internal
  kind TEXT NOT NULL,                     -- poptavka | odpoved | nabidka | podekovani | pripominka | koncept | zprava | interni | hovor
  message_id TEXT UNIQUE,                 -- RFC 5322 Message-ID (NULL u interních poznámek)
  in_reply_to TEXT,
  references_ids TEXT,                    -- hlavička References (mezerou oddělená ID)
  from_email TEXT,
  from_name TEXT,
  to_email TEXT,
  subject TEXT,
  body_text TEXT,
  ai_label TEXT,                          -- doplneni | dotaz | souhlas | odmitnuti | termin | reklamace | jine (src/lib/quotes/replies.ts)
  match_rule TEXT,                        -- které pravidlo zprávu přiřadilo (hlavicky | cislo_nabidky | odesilatel | ai | rucne)
  match_confidence REAL,
  status TEXT NOT NULL DEFAULT 'ok',      -- ok | error
  error TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_job ON messages(job_id, created_at DESC);

-- Historie zakázky: změny stavu, verze PDF, sloučení kontaktů. Zdroj pro konverzní metriky.
CREATE TABLE IF NOT EXISTS job_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                     -- stage | quote_version | merge | review | review_click | note
  payload TEXT,                           -- JSON
  actor TEXT,                             -- e-mail admina nebo 'system'
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_job_events_job ON job_events(job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_events_type ON job_events(type, created_at DESC);

-- Rozhodnutí člověka o recenzi z workeru recenzí (src/lib/quotes/reviewMatch.ts). Zamítnutá
-- recenze tu zůstává, aby se znovu nenabízela.
CREATE TABLE IF NOT EXISTS review_matches (
  review_id TEXT PRIMARY KEY,             -- id z workeru (`google-…` / `firmy-…`)
  source TEXT NOT NULL,                   -- google | firmy
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  status TEXT NOT NULL,                   -- potvrzeno | zamitnuto
  author TEXT,
  rating INTEGER,
  reviewed_at TEXT,
  decided_by TEXT,
  decided_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_review_matches_job ON review_matches(job_id);

-- ─── Cenové nabídky (/sprava/nabidky + quotes-worker) ───────────────────────
-- Klient je ve snapshotu (client_*), aby nabídka zůstala čitelná i po úpravě nebo
-- smazání zákazníka v CRM (customer_id pak jen zneplatní).

CREATE TABLE IF NOT EXISTS quotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT UNIQUE,                     -- NAB-YYYYMMDD-XXX, přidělí se při prvním PDF
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  client_email TEXT,
  client_phone TEXT,
  site_name TEXT,                         -- objekt, např. „Bytový dům č.p. 575“
  site_address TEXT,                      -- ulice / obec
  city TEXT,                              -- obec (přípona čísla nabídky)
  material TEXT,                          -- cihla | kamen | beton | jine
  thickness_cm REAL,
  length_m REAL,
  mode TEXT NOT NULL DEFAULT 'kombinace', -- 'kombinace' (položky se sčítají) | 'varianty' (každá zvlášť)
  transport_price INTEGER NOT NULL DEFAULT 0, -- u automatické dopravy jen uložený výsledek (přehled)
  region TEXT,                            -- kraj zakázky (pricing.ts REGIONS), NULL = výchozí nastavení
  distance_km REAL,                       -- vzdálenost z Mokré Lhoty (jedna cesta) pro výpočet dopravy
  transport_calc TEXT,                    -- JSON sazeb dopravy v době výpočtu; NULL = doprava zadaná ručně
  intro TEXT,                             -- úvodní odstavec do PDF (volitelný, jinak výchozí text)
  conditions TEXT,                        -- JSON pole textů „Technické podmínky“
  note TEXT,                              -- interní poznámka (do PDF nejde)
  status TEXT NOT NULL DEFAULT 'koncept', -- koncept | ceka_na_udaje | pripraveno | vygenerovano | odeslano | prijato | odmitnuto
  missing TEXT,                           -- JSON pole chybějících údajů (u nabídek z e-mailu)
  source TEXT NOT NULL DEFAULT 'manual',  -- manual | email | kalkulacka | zakazka
  inbox_message_id INTEGER,               -- zdrojový e-mail (inbox_messages.id)
  pdf_key TEXT,                           -- klíč v R2
  pdf_generated_at TEXT,
  email_subject TEXT,
  email_body TEXT,
  email_version INTEGER,                  -- verze PDF k odeslání (NULL = poslední)
  field_sources TEXT,                     -- JSON {pole: "odkud"} – původ údajů z AI (e-mail, plánek…)
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL, -- zakázka (model zakázky, zatím se nevyplňuje)
  created_at TEXT NOT NULL,
  created_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quotes_created_at ON quotes(created_at DESC);

CREATE TABLE IF NOT EXISTS quote_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  technology TEXT NOT NULL,               -- retezova-pila | diamantove-lano | chemicka-injektaz
  length_m REAL,                          -- délka úseku zdi (m)
  thickness_cm REAL,                      -- tloušťka zdi (cm)
  area_m2 REAL NOT NULL,                  -- řezná plocha = délka × tloušťka (ručně jen když rozměry chybí)
  price_per_m2 INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quote_items_quote ON quote_items(quote_id, position);

CREATE TABLE IF NOT EXISTS quote_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'plan',      -- plan | priloha
  analysis TEXT,                          -- JSON návrh z AI (délka, tloušťka, m², zdůvodnění)
  relevance TEXT,                         -- vysoka | stredni | nizka | zadna (hodnocení AI)
  relevance_override TEXT,                -- totéž, ale nastavené člověkem (má přednost)
  relevance_reason TEXT,                  -- proč (např. „půdorys 1.PP s kótami“)
  doc_kind TEXT,                          -- pudorys | rez | pohled | situace | foto | vykaz | logo | jine
  include_in_email INTEGER NOT NULL DEFAULT 0, -- vyplněný výkaz přiložit k e-mailu
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,          -- podklad zakázky (model zakázky)
  message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,  -- zpráva, se kterou přišel
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_quote_files_quote ON quote_files(quote_id);

-- Přijaté přílohy e-mailů se stálou identitou (Message-ID + pořadí), ať retry nezdvojí
-- soubor ani podklad. Do quote_files se převezmou, až je známá nabídka (i později –
-- odpověď ve frontě „K zařazení“ nebo u zakázky bez nabídky). file_id záměrně bez FK:
-- podklad smazané nabídky tu zůstane jako stopa a soubor se znovu nepřevezme.
CREATE TABLE IF NOT EXISTS mail_attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mail_key TEXT NOT NULL,                 -- RFC 5322 Message-ID zprávy
  idx INTEGER NOT NULL,                   -- pořadí přijaté přílohy ve zprávě
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  file_id INTEGER,                        -- quote_files.id posledního převzetí
  created_at TEXT NOT NULL,
  UNIQUE (mail_key, idx)
);

CREATE INDEX IF NOT EXISTS idx_mail_attachments_message ON mail_attachments(message_id);

-- Zprávy k nabídce: koncepty uložené do schránky, odeslané e-maily, odpovědi klienta.
CREATE TABLE IF NOT EXISTS quote_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  direction TEXT NOT NULL,                -- out | in
  kind TEXT NOT NULL,                     -- draft | sent | reply | pripominka
  subject TEXT,
  counterpart TEXT,                       -- adresa klienta
  message_id TEXT,                        -- RFC 5322 Message-ID
  status TEXT NOT NULL,                   -- ok | error
  error TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_quote_messages_quote ON quote_messages(quote_id, created_at DESC);

-- Každý e-mail ze schránky, který quotes-worker viděl (i nepoptávky), ať se
-- nezpracuje dvakrát. Klíčem je Message-ID.
CREATE TABLE IF NOT EXISTS inbox_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mailbox TEXT NOT NULL,
  message_id TEXT NOT NULL,
  from_email TEXT,
  from_name TEXT,
  subject TEXT,
  received_at TEXT,
  status TEXT NOT NULL,                   -- nabidka | dotaz | odpoved | ignorovano | chyba
  body_text TEXT,                         -- text zprávy (u HTML převedený), ať jde přečíst v adminu
  extracted TEXT,                         -- JSON výstup AI
  quote_id INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
  error TEXT,
  processed_at TEXT NOT NULL,
  msg_id INTEGER REFERENCES messages(id) ON DELETE SET NULL, -- zpráva v modelu zakázky
  UNIQUE (mailbox, message_id)
);

CREATE INDEX IF NOT EXISTS idx_inbox_processed ON inbox_messages(processed_at DESC);

-- Verze nabídky: každé vygenerování PDF po změně vstupů = nová verze.
CREATE TABLE IF NOT EXISTS quote_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  pdf_key TEXT NOT NULL,
  vykaz_key TEXT,                         -- vyplněný výkaz výměr k této verzi (R2) – první z vykaz_files
  vykaz_files TEXT,                       -- JSON [{key, technology}] – u variant výkaz za každou technologii
  input_hash TEXT NOT NULL,               -- otisk vstupů – bez změny nevzniká nová verze
  note TEXT,
  source_message_id INTEGER,
  total_label TEXT,                       -- „67 500 Kč“ / „2 varianty“ pro přehled
  sent_at TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT,
  UNIQUE (quote_id, version),
  UNIQUE (quote_id, source_message_id)
);

CREATE INDEX IF NOT EXISTS idx_quote_versions_quote ON quote_versions(quote_id, version DESC);

-- Každé volání modelu (kvůli nákladům u komerčních modelů).
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task TEXT NOT NULL,                     -- triage | attachment | extract | text
  provider TEXT NOT NULL,                 -- zen | anthropic | or | cf
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  ms INTEGER,
  ok INTEGER NOT NULL,
  error TEXT,
  quote_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at DESC);

-- Nastavení z adminu (klíč 'pricing' = ceník služeb po krajích a doprava, JSON –
-- viz src/lib/quotes/pricing.ts). Bez záznamu platí src/data/pricing.json.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

-- Upravené AI prompty z /sprava/prompty. Bez řádku platí výchozí text z kódu (src/lib/quotes/prompts.ts).
CREATE TABLE IF NOT EXISTS ai_prompts (
  key TEXT PRIMARY KEY,                   -- triage | attachment | plan | vykaz | email
  content TEXT NOT NULL,                  -- přepsané pokyny (schéma JSON zůstává v kódu)
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

-- ─── Hromadné e-maily (PF, přání) a odhlášení ───────────────────────────────
-- Odhlášení z hromadných e-mailů. Platí i pro připomínky nabídek a prosby
-- o hodnocení. Klíčem je e-mail, ne kontakt: přežije smazání i sloučení kontaktu. Vyžádaných nabídek a odpovědí se netýká (src/lib/quotes/optout.ts).
CREATE TABLE IF NOT EXISTS email_optouts (
  email_norm TEXT PRIMARY KEY,           -- lower(trim(email))
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  source TEXT NOT NULL,                  -- odkaz | hlavicka | rucne
  created_at TEXT NOT NULL,
  removed_at TEXT,                       -- NULL = odhlášen; jinak se znovu ozval nebo zrušeno ručně
  removed_reason TEXT                    -- poptavka-web | poptavka-email | rucne
);

-- Rozesílka: text a příloha jednou, příjemci zvlášť (stav každého, žádné dvojí odeslání).
CREATE TABLE IF NOT EXISTS mail_campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,                    -- odstavce oddělené prázdným řádkem, bez oslovení
  attachment_name TEXT,
  attachment_b64 TEXT,                   -- PDF v base64 (max ~3 MB)
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS mail_campaign_recipients (
  campaign_id INTEGER NOT NULL REFERENCES mail_campaigns(id) ON DELETE CASCADE,
  email_norm TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  name TEXT,
  salutation TEXT,
  status TEXT NOT NULL DEFAULT 'ceka',   -- ceka | odeslano | chyba | odhlasen
  message_id TEXT,
  error TEXT,
  sent_at TEXT,
  PRIMARY KEY (campaign_id, email_norm)
);

-- Vratné úpravy správy (sloučení, přesun zprávy): payload drží původní hodnoty řádků (src/lib/quotes/undo.ts).
CREATE TABLE IF NOT EXISTS crm_undo (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                     -- merge_jobs | merge_customers | move_message | attach_messages
  label TEXT NOT NULL,
  customer_id INTEGER,
  job_id INTEGER,
  payload TEXT NOT NULL,                  -- JSON
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL,
  undone_at TEXT,
  undone_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_crm_undo_job ON crm_undo(job_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_undo_customer ON crm_undo(customer_id, created_at DESC);

-- Návštěvy správy (src/lib/adminActivity.ts): jen kdo, kdy a jak dlouho, žádný obsah.
CREATE TABLE IF NOT EXISTS admin_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  device TEXT NOT NULL,                   -- pocitac | mobil
  started_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  active_seconds INTEGER NOT NULL DEFAULT 0,
  edits INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_admin_visits_email ON admin_visits(email, last_seen_at DESC);

-- Drobný stav workeru (zámek pollingu, čas posledního běhu).
CREATE TABLE IF NOT EXISTS app_state (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT NOT NULL
);

-- Migrace existujících databází (CREATE TABLE IF NOT EXISTS výše sloupce nedoplní).
-- Spustit ručně jednou; podruhé skončí hláškou „duplicate column name“, což nevadí:
--   npx wrangler d1 execute izodiamant-db --remote --command \
--     "ALTER TABLE inbox_messages ADD COLUMN body_text TEXT"
