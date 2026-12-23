-- Tool inventory: what a server says about each of its tools, and when it last
-- listed it.
--
--   annotations   the MCP annotations the server itself sent (readOnlyHint,
--                 destructiveHint, ...), never a namespace's overrides.
--   last_seen_at  the last complete listing of the server, among those written
--                 here, that had the tool. A tool older than its server's
--                 newest value is no longer listed by it.
--
-- ADDITIVE. Both columns are nullable with no default, so no row is rewritten.
-- They fill in at the first listing after the deploy. An image that predates
-- this migration ignores them.
ALTER TABLE "tools" ADD COLUMN IF NOT EXISTS "annotations" jsonb;
--> statement-breakpoint
ALTER TABLE "tools" ADD COLUMN IF NOT EXISTS "last_seen_at" timestamp with time zone;
