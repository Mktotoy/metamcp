-- Favorites of a lean endpoint: tools listed directly beside the four meta
-- tools. pinned_tools are chosen by the administrator, favorite_count adds that
-- many of the most used tools (counted from tool_call_audit).
--
-- The defaults list none, so a deploy changes nothing for any endpoint. An
-- image that predates this migration ignores both columns, so rolling the
-- application back needs no schema change.
--
-- Idempotent per fork convention. Journal "when" exceeds 0052's.
ALTER TABLE "endpoint_presentation" ADD COLUMN IF NOT EXISTS "favorite_count" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "endpoint_presentation" ADD COLUMN IF NOT EXISTS "pinned_tools" text[] DEFAULT '{}'::text[] NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'endpoint_presentation_favorites_check'
      AND conrelid = '"endpoint_presentation"'::regclass
  ) THEN
    ALTER TABLE "endpoint_presentation"
      ADD CONSTRAINT "endpoint_presentation_favorites_check"
      CHECK ("favorite_count" BETWEEN 0 AND 10 AND cardinality("pinned_tools") <= 10);
  END IF;
END $$;
