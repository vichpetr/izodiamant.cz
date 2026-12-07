ALTER TABLE jobs ADD COLUMN review_token TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_review_token ON jobs(review_token);
