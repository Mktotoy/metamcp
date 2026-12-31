-- Servers set aside: an administrator stops using a server and keeps its whole
-- configuration (a subscription not renewed, say). While the date is set, the
-- gateway never connects to the server and serves none of its tools.
--
-- NULL, the default, means in service, so a deploy changes nothing for any
-- server. An image that predates this migration ignores the column and serves
-- the server again; rolling the application back needs no schema change.
--
-- Idempotent per fork convention. Journal "when" exceeds 0053's.
ALTER TABLE "mcp_servers" ADD COLUMN IF NOT EXISTS "set_aside_at" timestamp with time zone;
