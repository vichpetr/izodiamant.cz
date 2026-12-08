ALTER TABLE quote_versions ADD COLUMN note TEXT;
ALTER TABLE quote_versions ADD COLUMN source_message_id INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS idx_quote_versions_source_message ON quote_versions(quote_id, source_message_id) WHERE source_message_id IS NOT NULL;
