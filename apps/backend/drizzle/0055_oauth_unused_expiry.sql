-- Automatic approval of local OAuth clients: when an automatically approved
-- client that nobody has consented to yet is deleted by the cleanup. The first
-- consent sets it back to NULL.
--
-- NULL, the default, means kept, so a deploy changes nothing for any existing
-- client. An image that predates this migration ignores the column and keeps
-- every approved client; rolling the application back needs no schema change.
--
-- Idempotent per fork convention. Journal "when" exceeds 0054's.
ALTER TABLE "oauth_clients" ADD COLUMN IF NOT EXISTS "unused_expires_at" timestamp with time zone;
