-- Inventaire des outils : annotations MCP (lecture seule, destructif...) et
-- date de dernière apparition dans un listing amont.
--
-- Additif et inerte : colonnes nullables, aucune réécriture, aucune lecture
-- existante ne change. Les anciennes lignes restent NULL jusqu'au prochain
-- refresh, qui les remplit.
ALTER TABLE "tools" ADD COLUMN IF NOT EXISTS "annotations" jsonb;
--> statement-breakpoint
ALTER TABLE "tools" ADD COLUMN IF NOT EXISTS "last_seen_at" timestamp with time zone;
