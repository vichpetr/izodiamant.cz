-- Provázanost správy: vyřízená zakázka bez odpovědi, nejisté přiřazení e-mailu a zpráva jen
-- u zákazníka. Nové nullable sloupce; tabulky crm_undo a admin_visits zakládá db/schema.sql.
ALTER TABLE jobs ADD COLUMN handled_at TEXT;
ALTER TABLE jobs ADD COLUMN maybe_job_id INTEGER;
ALTER TABLE messages ADD COLUMN customer_id INTEGER;
