-- Model zakázky (crm/model-zakazky), fáze „expand“: jen nové nullable sloupce, nic se
-- nemaže ani nepřejmenovává. Nové tabulky (organizations, contact_identities, jobs,
-- threads, messages, job_events) zakládá db/schema.sql, které CI pouští před tímto souborem.
-- CI spouští každý řádek ALTER TABLE zvlášť; „duplicate column name“ = už proběhlo.
ALTER TABLE customers ADD COLUMN last_contact_at TEXT;
ALTER TABLE customers ADD COLUMN organization_id INTEGER REFERENCES organizations(id) ON DELETE SET NULL;
ALTER TABLE customers ADD COLUMN email_norm TEXT;
ALTER TABLE customers ADD COLUMN phone_norm TEXT;
ALTER TABLE customers ADD COLUMN merged_into_id INTEGER REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE customers ADD COLUMN updated_at TEXT;
ALTER TABLE quotes ADD COLUMN job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL;
ALTER TABLE quote_files ADD COLUMN job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL;
ALTER TABLE quote_files ADD COLUMN message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL;
ALTER TABLE inbox_messages ADD COLUMN msg_id INTEGER REFERENCES messages(id) ON DELETE SET NULL;
